// Does an app's traffic to HaryAI go through Clash? For /zh/docs/network:
// Clash Verge Rev's own core (mihomo) runs with the guide's rule, one way of
// catching traffic is switched on, the app sends a message, and the core's
// log says which process reached api.haryai.com through it.
//
//   node scripts/proxy-check.mjs up <none|sys|env|tun> <core>   start the core
//   node scripts/proxy-check.mjs cli                            Claude Code and Codex CLIs, one message each
//   node scripts/proxy-check.mjs tools                          the HaryAI plugin's script, curl and Python, one request each
//   node scripts/proxy-check.mjs report <name>                  what the core saw
//   node scripts/proxy-check.mjs down
//
// Modes: none (Clash runs, nothing points at it), sys (the system proxy, set
// as Clash Verge sets it), env (HTTPS_PROXY in ~/.claude/settings.json and in
// ~/.codex/.env), tun (Clash's virtual network card). The key has no balance:
// a request that arrives is refused before any model runs, so it is free.
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const [cmd, a1, a2] = process.argv.slice(2);
const WIN = process.platform === "win32";
const HOST = "api.haryai.com";
const PORT = 7897;
const PROXY = `http://127.0.0.1:${PORT}`;
const OUT = "out/proxy";
const DIR = resolve("clash-core");
const LOG = join(DIR, "core.log");
const STATE = join(DIR, "mode");
const CLAUDE = join(homedir(), ".claude", "settings.json");
const CODEX = join(homedir(), ".codex");
mkdirSync(OUT, { recursive: true });
mkdirSync(DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const run = (c, args, o = {}) => execFileSync(c, args, { stdio: ["ignore", "pipe", "pipe"], ...o }).toString();
const mask = (t) => t.replace(/sk-[A-Za-z0-9_-]+/g, "sk-…");

const config = (tun) => `
mixed-port: ${PORT}
mode: rule
log-level: info
ipv6: false
find-process-mode: always
dns: { enable: true, listen: 127.0.0.1:1053, enhanced-mode: fake-ip, fake-ip-range: 198.18.0.1/16, nameserver: [8.8.8.8, 1.1.1.1] }
${tun ? `tun: { enable: true, stack: gvisor, auto-route: true, strict-route: false, auto-detect-interface: true, dns-hijack: ["any:53"] }` : ""}
proxies:
  - { name: "HK-01", type: direct }
proxy-groups:
  - { name: HaryAI, type: select, proxies: ["HK-01"] }
rules:
  - DOMAIN-SUFFIX,haryai.com,HaryAI
  - MATCH,DIRECT
`;

function systemProxy(on) {
  if (WIN) {
    const key = "HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings";
    run("powershell", ["-NoProfile", "-Command", on
      ? `Set-ItemProperty '${key}' ProxyServer '127.0.0.1:${PORT}'; Set-ItemProperty '${key}' ProxyOverride 'localhost;127.*;192.168.*;10.*;<local>'; Set-ItemProperty '${key}' ProxyEnable 1`
      : `Set-ItemProperty '${key}' ProxyEnable 0`]);
    // Tell running programs, as Clash Verge does.
    run("powershell", ["-NoProfile", "-Command", "$t = Add-Type -PassThru -Name N -Namespace W -MemberDefinition '[DllImport(\"wininet.dll\")] public static extern bool InternetSetOption(System.IntPtr h, int o, System.IntPtr b, int l);'; [void]$t::InternetSetOption(0,39,0,0); [void]$t::InternetSetOption(0,37,0,0)"]);
    return;
  }
  const services = run("networksetup", ["-listallnetworkservices"]).split("\n").slice(1).filter((s) => s && !s.startsWith("*"));
  for (const s of services) for (const kind of ["web", "secureweb", "socksfirewall"]) {
    if (on) run("sudo", ["networksetup", `-set${kind}proxy`, s, "127.0.0.1", String(PORT)]);
    run("sudo", ["networksetup", `-set${kind}proxystate`, s, on ? "on" : "off"]);
  }
}
/** macOS with the virtual network card: Clash Verge Rev also points the
 *  system's DNS at public servers (its set_dns.sh), or a resolver on the local
 *  network answers outside the card and the domain rules never match. */
function publicDns(on) {
  if (WIN) return;
  for (const s of run("networksetup", ["-listallnetworkservices"]).split("\n").slice(1).filter((s) => s && !s.startsWith("*"))) {
    run("sudo", ["networksetup", "-setdnsservers", s, ...(on ? ["114.114.114.114", "223.5.5.5", "1.1.1.1"] : ["Empty"])]);
  }
  run("sudo", ["dscacheutil", "-flushcache"]);
  try { run("sudo", ["killall", "-HUP", "mDNSResponder"]); } catch { /* restarts itself */ }
}
function envProxy(on) {
  const s = existsSync(CLAUDE) ? JSON.parse(readFileSync(CLAUDE, "utf8")) : {};
  s.env ??= {};
  if (on) s.env.HTTPS_PROXY = PROXY; else delete s.env.HTTPS_PROXY;
  mkdirSync(join(homedir(), ".claude"), { recursive: true });
  writeFileSync(CLAUDE, JSON.stringify(s, null, 2));
  mkdirSync(CODEX, { recursive: true });
  if (on) writeFileSync(join(CODEX, ".env"), `HTTPS_PROXY=${PROXY}\n`); else rmSync(join(CODEX, ".env"), { force: true });
}
const seen = () => readFileSync(LOG, "utf8").split("\n").filter((l) => l.includes(`${HOST}:443`));
/** A request of our own, so a run where the switch itself failed says so. */
const probe = (args = []) => spawnSync("curl", ["-sS", "-m", "20", "-o", WIN ? "NUL" : "/dev/null", "-w", "%{http_code}", ...args, `https://${HOST}/v1/models`]).stdout?.toString();

async function up(mode, core) {
  writeFileSync(join(DIR, "config.yaml"), config(mode === "tun"));
  writeFileSync(STATE, mode);
  const fd = openSync(LOG, "w");
  const args = ["-d", DIR, "-f", join(DIR, "config.yaml")];
  const [c, a] = !WIN && mode === "tun" ? ["sudo", [resolve(core), ...args]] : [resolve(core), args];
  spawn(c, a, { detached: true, stdio: ["ignore", fd, fd] }).unref();
  closeSync(fd);
  await sleep(mode === "tun" ? 12000 : 5000);
  if (mode === "sys") systemProxy(true);
  if (mode === "env") envProxy(true);
  if (mode === "tun") publicDns(true);
  await sleep(2000);
  const code = mode === "tun" ? probe() : probe(["-x", PROXY]);
  await sleep(1000);
  if (!seen().length) throw new Error(`the core caught nothing in mode ${mode} (curl ${code}):\n${readFileSync(LOG, "utf8").slice(-3000)}`);
  console.log(`up: ${mode}, curl ${code}`);
}
async function down() {
  const mode = existsSync(STATE) ? readFileSync(STATE, "utf8") : "";
  if (mode === "sys") systemProxy(false);
  if (mode === "env") envProxy(false);
  if (mode === "tun") publicDns(false);
  try { WIN ? run("taskkill", ["/F", "/IM", "verge-mihomo.exe"]) : run("sudo", ["pkill", "-f", "verge-mihomo"]); } catch { /* not running */ }
  await sleep(4000);
}
/** The processes the core carried to HaryAI, curl (our probe) left out. */
function report(name) {
  const by = {};
  for (const l of seen()) {
    const m = l.match(/\[TCP\] \S+?(?:\(([^)]*)\))? --> \S+ match (\S+) using ([^\s"]+)/);
    const who = m?.[1] || "?";
    if (/^curl/i.test(who)) continue;
    by[who] = (by[who] ?? 0) + 1;
  }
  const mode = readFileSync(STATE, "utf8");
  const line = `RESULT ${process.platform} ${name} ${mode}: ${Object.keys(by).length ? Object.entries(by).map(([k, v]) => `${k} x${v}`).join(", ") : "nothing through Clash"}`;
  console.log(line);
  appendFileSync(join(OUT, "results.txt"), line + "\n");
  writeFileSync(join(OUT, `core-${name}-${mode}.log`), readFileSync(LOG, "utf8"));
}

function cli() {
  const key = process.env.HARYAI_FORMAT_KEY;
  if (!key) throw new Error("HARYAI_FORMAT_KEY missing");
  const mode = readFileSync(STATE, "utf8");
  // The settings the account page gives, written once.
  const s = existsSync(CLAUDE) ? JSON.parse(readFileSync(CLAUDE, "utf8")) : {};
  s.env = { ...s.env, ANTHROPIC_BASE_URL: `https://${HOST}`, ANTHROPIC_AUTH_TOKEN: key, ANTHROPIC_MODEL: "deepseek-flash[1m]", ANTHROPIC_DEFAULT_HAIKU_MODEL: "deepseek-flash" };
  mkdirSync(join(homedir(), ".claude"), { recursive: true });
  writeFileSync(CLAUDE, JSON.stringify(s, null, 2));
  mkdirSync(CODEX, { recursive: true });
  writeFileSync(join(CODEX, "config.toml"), `model = "deepseek-flash"\nmodel_provider = "haryai"\nforced_login_method = "api"\n\n[model_providers.haryai]\nname = "HaryAI"\nbase_url = "https://${HOST}/v1"\nwire_api = "responses"\nexperimental_bearer_token = "${key}"\nmodel_catalog_url = "https://${HOST}/v1/models"\n`);
  for (const [name, c] of [["claude", `claude -p "Reply with OK"`], ["codex", `codex exec --skip-git-repo-check "Reply with OK"`]]) {
    const r = spawnSync(c, { shell: true, timeout: 75000, stdio: ["ignore", "pipe", "pipe"] });
    const said = mask(`${r.stdout}\n${r.stderr}`).trim();
    console.log(`--- ${name} (${mode}) exit ${r.status}\n${said.slice(-900)}`);
    // Refused on balance: the request reached HaryAI, whichever way it went.
    const line = `ARRIVED ${process.platform} ${name} ${mode}: ${/balance|402/i.test(said) ? "yes" : "no"}`;
    console.log(line);
    appendFileSync(join(OUT, "results.txt"), line + "\n");
  }
}

/** What an agent on its own account runs to reach HaryAI: our plugin's Node
 *  script (./plugins), curl, Python's usual libraries. HTTPS_PROXY comes from
 *  Claude Code's settings, which hands its env to the commands it runs. */
async function tools() {
  const key = process.env.HARYAI_FORMAT_KEY;
  if (!key) throw new Error("HARYAI_FORMAT_KEY missing");
  const mode = readFileSync(STATE, "utf8");
  const env = { ...process.env, HARYAI_KEY: key, PYTHONIOENCODING: "utf-8", ...(mode === "env" ? { HTTPS_PROXY: PROXY } : {}) };
  const url = `https://${HOST}/v1/chat/completions`;
  const body = JSON.stringify({ model: "deepseek-flash", messages: [{ role: "user", content: "hi" }] });
  writeFileSync(join(DIR, "body.json"), body);
  const py = (code) => { const f = join(DIR, "t.py"); writeFileSync(f, `import os, json\nurl = ${JSON.stringify(url)}\nh = {"Authorization": "Bearer " + os.environ["HARYAI_KEY"], "Content-Type": "application/json", "User-Agent": "proxy-check"}\nbody = ${JSON.stringify(body)}\n${code}\n`); return [WIN ? "python" : "python3", [f]]; };
  const image = JSON.parse(run("curl", ["-sS", "-m", "30", "https://haryai.com/models.json"])).models.find((m) => m.kind === "image").id;
  const cases = {
    plugin: () => ["node", ["plugins/skills/haryai-media/scripts/haryai.mjs", "image", "--model", image, "--prompt", "a red cup", "--out", join(DIR, "x.png")]],
    curl: () => ["curl", ["-sS", "-m", "30", url, "-H", `Authorization: Bearer ${key}`, "-H", "Content-Type: application/json", "-d", `@${join(DIR, "body.json")}`]],
    "python urllib": () => py("import urllib.request, urllib.error\ntry: print(urllib.request.urlopen(urllib.request.Request(url, body.encode(), h)).read())\nexcept urllib.error.HTTPError as e: print(e.code, e.read())"),
    "python requests": () => py("import requests\nprint(requests.post(url, data=body, headers=h).text)"),
    "python httpx": () => py("import httpx\nprint(httpx.post(url, content=body, headers=h, timeout=30).text)"),
    "python aiohttp": () => py("import aiohttp, asyncio\nasync def m():\n  async with aiohttp.ClientSession() as s:\n    async with s.post(url, data=body, headers=h) as r: print(await r.text())\nasyncio.run(m())"),
  };
  for (const [name, make] of Object.entries(cases)) {
    const before = seen().length;
    const [c, args] = make();
    const r = spawnSync(c, args, { env, timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
    await sleep(800);
    const said = mask(`${r.stdout}\n${r.stderr}`).trim();
    const line = `RESULT ${process.platform} ${name} ${mode}: ${seen().length > before ? "through Clash" : "direct"}${/balance|402/i.test(said) ? "" : ` (no answer from HaryAI: ${said.slice(-300)})`}`;
    console.log(line);
    appendFileSync(join(OUT, "results.txt"), line + "\n");
  }
}

if (cmd === "up") await up(a1, a2);
else if (cmd === "tools") await tools();
else if (cmd === "cli") cli();
else if (cmd === "report") report(a1);
else if (cmd === "down") await down();
else throw new Error("up | cli | tools | report | down");
process.exit(0);
