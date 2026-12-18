// HaryAI's MCP server in Codex (the ChatGPT desktop app on Windows), end to
// end: the server added and signed in with the Codex CLI (they share
// ~/.codex), the app's MCP servers settings shot, then one image made
// through the server and the thread shot (out/codex-mcp/<lang>/NN-name.png).
// CC Switch has imported HaryAI first (the app's chat model). The sign-in
// uses a HaryAI test account's session (secret HARYAI_TEST_SESSION: the
// site's cookies, made on the Mac for one run, then deleted): Chromium
// opens the authorize link with them and clicks Allow on haryai.com.
// Spend: one Seedream 5.5 1K image (~$0.016) on the test account, plus the
// chat on the demo key.
//
//   node scripts/codex-mcp.mjs <en|zh>
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { codexAnswer, log } from "./codex-app.mjs";

const lang = process.argv[2] ?? "en";
const zh = lang === "zh";
const OUT = `out/codex-mcp/${lang}`;
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MCP = "https://haryai.com/api/mcp";

const LOOK_ONLY = process.env.LOOK === "settings";
// 1. The server, added and signed in from the CLI (skipped with LOOK=settings).
// Every CLI call printed as it runs and cut off after a minute (a first run
// hung silently for 20 minutes on 2026-12-19).
const sh = (cmd) => { log("$", cmd); try { execFileSync("bash", ["-c", `timeout 60 ${cmd} </dev/null 2>&1`], { stdio: ["ignore", "inherit", "inherit"] }); } catch (e) { log("exit", e.status); } };
sh("codex --version");
// `codex mcp add` finds the server's OAuth and starts the sign-in itself: it
// prints the authorize link and listens on 127.0.0.1 for the callback. Its
// stdin stays open: if the callback misses the listener, the callback URL the
// browser reached is written there (what `--no-browser` asks for). Run
// 2026-12-19: `codex mcp login --no-browser` with stdin closed quits at once.
if (!LOOK_ONLY) {
log("$ codex mcp add haryai --url", MCP);
const login = spawn("bash", ["-c", `codex mcp add haryai --url ${MCP} 2>&1`], { stdio: ["pipe", "pipe", "pipe"] });
login.stderr.on("data", (d) => process.stdout.write(d));
let out = "";
login.stdout.on("data", (d) => { out += d; process.stdout.write(d); });
let url = "";
for (let i = 0; i < 60 && !url; i++) {
  await sleep(1000);
  url = (out.match(/https:\/\/\S+oauth\/authorize\S+/) ?? [])[0] ?? "";
}
if (!url) throw new Error(`no authorize link from codex mcp add: ${out.slice(0, 500)}`);
log("authorize link found");

const cookies = JSON.parse(process.env.HARYAI_TEST_SESSION || "[]");
if (!cookies.length) throw new Error("HARYAI_TEST_SESSION is empty");
const chrome = await chromium.launch({ channel: "chrome", headless: true });
const ctx = await chrome.newContext({ viewport: { width: 1100, height: 720 }, locale: zh ? "zh-CN" : "en-US" });
await ctx.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, domain: "haryai.com", path: "/", secure: true, sameSite: "Lax" })));
const page = await ctx.newPage();
await page.goto(url).catch(() => {});
await page.waitForURL(/oauth\/consent/, { timeout: 30000 }).catch(() => {});
await sleep(2000);
log("at", page.url().replace(/authorization_id=[^&]+/, "authorization_id=…"));
await page.evaluate(() => { for (const el of document.querySelectorAll("main header p")) if (el.textContent.includes("@")) el.style.filter = "blur(5px)"; }).catch(() => {});
await page.screenshot({ path: file("consent") });
// Allow sends the browser to the CLI's localhost callback.
let callback = "";
page.on("request", (r) => { if (r.url().startsWith("http://127.0.0.1")) callback = r.url(); });
await page.getByRole("button", { name: zh ? "允许" : "Allow" }).click();
for (let i = 0; i < 20 && !callback; i++) await sleep(500);
log("callback", callback ? callback.replace(/code=[^&]+/, "code=…") : "none");
for (let i = 0; i < 10 && login.exitCode === null; i++) await sleep(1000);
if (login.exitCode === null && callback) { log("writing the callback to the CLI"); login.stdin.write(callback + "\n"); }
for (let i = 0; i < 20 && login.exitCode === null; i++) await sleep(1000);
log("codex mcp add exit", login.exitCode, out.slice(-300));
await chrome.close();
sh("codex mcp list");

}
// 2. The app: its MCP servers settings, then one image.
const ps = (cmd) => execFileSync("powershell", ["-NoProfile", "-Command", cmd]).toString().trim();
const exe = ps("$p = Get-AppxPackage | Where-Object { $_.Name -match 'OpenAI|ChatGPT|Codex' } | Select-Object -First 1; " +
  "$a = @((Get-AppxPackageManifest $p).Package.Applications.Application)[0]; Join-Path $p.InstallLocation $a.Executable");
spawn(exe, ["--remote-debugging-port=9333", `--lang=${zh ? "zh-CN" : "en-US"}`], { detached: true, stdio: "ignore" }).unref();

const MESSAGE = zh
  ? "用 HaryAI 的工具出一张图：平静湖面上的一只红色纸船，日出，柔光。模型用 dola-seedream-5-5-261028，16:9，1K，一张。先报价，低于 0.02 美元就直接生成。"
  : "Use the HaryAI tools to make one image: a red paper boat on a calm lake at sunrise, soft light. Model dola-seedream-5-5-261028, 16:9, 1K, one image. Quote it first, and if it's under $0.02 go ahead.";
const { browser, app } = await codexAnswer(LOOK_ONLY ? (zh ? "你好，用一句话回复我" : "Hi, reply in one sentence") : MESSAGE, { approve: true, waitSeconds: LOOK_ONLY ? 60 : 240 });
const buttons = () => app.evaluate(() => [...document.querySelectorAll("button,a,[role=tab],[role=menuitem]")].filter((b) => b.offsetParent).map((b) => b.innerText.trim()).filter(Boolean).slice(0, 40));
// The image in the thread: wait for it to load, log what each <img> did.
for (let i = 0; i < 20; i++) {
  const imgs = await app.evaluate(() => [...document.querySelectorAll("main img")].map((im) => ({ src: im.currentSrc.slice(0, 80), done: im.complete, w: im.naturalWidth })));
  if (i % 5 === 0 || imgs.some((x) => x.w > 0)) log("images", JSON.stringify(imgs));
  if (imgs.some((x) => x.w > 0)) break;
  await sleep(1500);
}
// Codex shows a linked image as a placeholder (no <img>, 2026-12-19). Open
// "Worked for …" so the shot shows the two tool calls: the quote, then the image.
await app.getByText(/^(Worked for|已工作|工作了)/).filter({ visible: true }).last().click().catch(() => {});
await sleep(1500);
await app.evaluate(() => document.querySelector("main [class*=overflow-y]")?.scrollTo?.(0, 1e6)).catch(() => {});
await sleep(1000);
await app.screenshot({ path: file("thread") });
writeFileSync(`${OUT}/thread.txt`, await app.evaluate(() => document.querySelector("main")?.innerText ?? ""));

// Settings > MCP servers: found by their words, every step logged.
const clickText = async (re) => {
  const loc = app.getByText(re).filter({ visible: true });
  if (!(await loc.count())) return false;
  await loc.last().click().catch(() => {});
  await sleep(2000);
  return true;
};
// The account menu at the bottom left (its label is the profile's name,
// "HaryAI" on CC Switch's config) holds Settings.
await clickText(/^HaryAI$/);
log("account menu", JSON.stringify(await buttons()));
await clickText(/^(Settings|设置)$/);
log("settings", JSON.stringify(await buttons()));
// No "MCP servers" in Settings' menu on 26.12 (2026-12-19): MCP servers sit under Connections.
// Connections is SSH (2026-12-19). Codex files MCP servers as plugins: Plugins, then whatever it lists.
// Settings' own sidebar: the label left of x=260 (General has a "Plugins" toggle too).
const navClick = async (re) => {
  const loc = app.getByText(re).filter({ visible: true });
  for (let i = 0; i < await loc.count(); i++) {
    const b = await loc.nth(i).boundingBox();
    if (b && b.x < 260) { await loc.nth(i).click(); await sleep(2000); return true; }
  }
  return false;
};
await navClick(/^(Plugins|插件)$/);
await sleep(2000);
log("plugins page", JSON.stringify(await app.evaluate(() => document.body.innerText.slice(0, 1500))));
await app.screenshot({ path: file("plugins") });
// Plugins' "Add" menu (Codex 26.1216): what it offers, then its MCP form, left unsaved.
if (LOOK_ONLY) {
  await app.getByRole("button", { name: /^(Add|添加)/ }).filter({ visible: true }).last().click().catch(() => {});
  await sleep(1500);
  log("add menu", JSON.stringify(await buttons()));
  await app.screenshot({ path: file("plugins-add") });
  await clickText(/MCP/);
  await sleep(2000);
  log("mcp form", JSON.stringify(await app.evaluate(() => document.body.innerText.slice(-1500))));
  log("mcp form inputs", JSON.stringify(await app.evaluate(() => [...document.querySelectorAll("input,textarea,select,[role=radio],[role=combobox]")].filter((e) => e.offsetParent).map((e) => ({ tag: e.tagName, ph: e.getAttribute("placeholder"), label: e.getAttribute("aria-label"), value: e.value })))));
  await app.screenshot({ path: file("plugins-add-mcp") });
  await app.keyboard.press("Escape");
}
await app.screenshot({ path: file("plugins-mcp") });
await navClick(/^(Configuration|配置)$/);
log("configuration page", JSON.stringify(await app.evaluate(() => document.body.innerText.slice(0, 1500))));
await app.screenshot({ path: file("configuration") });
await sleep(2000);
log("mcp page", JSON.stringify(await buttons()));
await app.screenshot({ path: file("mcp-servers") });

await sleep(10_000);
await browser.close().catch(() => {});
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
