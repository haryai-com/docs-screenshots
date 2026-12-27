// Claude Code's VS Code extension (Anthropic's) on Windows, on the HaryAI
// settings CC Switch wrote (scripts/ccswitch.mjs FLOW=vscode runs first): the
// extension's page with Install marked, then its panel answering one short
// message (out/vscode/<lang>/NN-name.png). VS Code is Electron: DevTools on 9333.
//
//   MESSAGE_ON=1|0 node scripts/vscode.mjs <vscode folder> <en|zh>
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { shot, view } from "./mark.mjs";

const [dir, lang = "en"] = process.argv.slice(2);
const zh = lang === "zh";
const OUT = `out/vscode/${lang}`;
const EXT = "anthropic.claude-code";
const MESSAGE = zh ? "你好，用一句话回复我" : "Hi, reply in one sentence";
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

// An empty project outside this repo, without the start page and update
// notes. Workspace trust stays on, as a buyer has it: with it switched off in
// the settings the extension (2.1.355) never left "Starting Claude Code".
const project = join(process.env.USERPROFILE, "my-project");
mkdirSync(project, { recursive: true });
const user = join(process.env.APPDATA, "Code/User");
mkdirSync(user, { recursive: true });
writeFileSync(join(user, "settings.json"), JSON.stringify({
  "workbench.startupEditor": "none",
  // Questions drawn in the window, not as Windows dialogs DevTools can't see.
  "window.dialogStyle": "custom", "update.mode": "none",
  "telemetry.telemetryLevel": "off", "extensions.ignoreRecommendations": true, "chat.disableAIFeatures": true,
}));

let browser, page;
async function start() {
  spawn(resolve(dir, "Code.exe"), ["--remote-debugging-port=9333", `--locale=${zh ? "zh-cn" : "en"}`, project], { detached: true, stdio: "ignore" }).unref();
  browser = page = undefined;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(1000);
    browser ??= await chromium.connectOverCDP("http://127.0.0.1:9333", { timeout: 10000 }).catch(() => undefined);
    page = browser?.contexts().flatMap((c) => c.pages()).find((p) => p.url().includes("workbench"));
  }
  if (!page) throw new Error("VS Code's window never showed");
  await page.locator(".monaco-workbench").waitFor({ timeout: 60000 });
  page.setDefaultTimeout(20000);
  await sleep(3000);
  await view(page);
  log("VS Code is up");
}
/** A folder opens in Restricted Mode (a banner, no question, VS Code of
 *  2026-12), where the extension doesn't load: Manage, then Trust. */
async function trust() {
  const manage = page.locator(".part.banner a, .part.banner [role=button]").filter({ hasText: /^(Manage|管理)$/ }).first();
  await manage.waitFor();
  await shot(page, file("restricted"), [manage], { crop: { x: 0, y: 0, width: 900, height: 260 } });
  await manage.click();
  const yes = page.locator(".workspace-trust-editor .monaco-button").filter({ hasText: /^(Trust|信任)$/ }).first();
  await yes.waitFor();
  await sleep(1000);
  await shot(page, file("trust"), [yes]);
  await yes.click();
  await sleep(5000);
  await page.keyboard.press("Control+F4");
  await sleep(1000);
  log("folder trusted");
}
async function stop() {
  await browser.close().catch(() => {});
  try { execFileSync("taskkill", ["/F", "/T", "/IM", "Code.exe"], { stdio: "ignore" }); } catch { /* already gone */ }
  await sleep(4000);
}
/** What is on screen, for the log, when a step doesn't find its element. */
async function look(name) {
  await page.screenshot({ path: `${OUT}/debug-${name}.png` }).catch(() => {});
  for (const f of page.frames()) {
    const t = await f.evaluate(() => document.body?.innerText?.slice(0, 1200)).catch(() => "");
    if (t?.trim()) log(`[${name}]`, f.url().slice(0, 60), JSON.stringify(t));
  }
}
/** Runs a command from the command palette by its id's title. */
async function command(title) {
  await page.keyboard.press("F1");
  await page.locator(".quick-input-widget input").first().waitFor();
  await page.keyboard.type(title, { delay: 20 });
  await sleep(1500);
  await page.keyboard.press("Enter");
  await sleep(2500);
}

/** Why the panel hangs: the extension's own logs, the processes, and its
 *  bundled Claude Code run by itself on the same settings. */
function diagnose() {
  const mask = (t) => t.replace(/sk-[A-Za-z0-9_-]+/g, "sk-…");
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  for (const f of walk(join(process.env.APPDATA, "Code/logs")).filter((f) => /claude|exthost\.log/i.test(f) && statSync(f).size)) {
    console.log(`=== ${f}\n${mask(readFileSync(f, "utf8")).slice(0, /Claude VSCode/.test(f) ? 40000 : 0)}`);
  }
  const sh = (cmd, args, opts = {}) => {
    try { return execFileSync(cmd, args, { timeout: 60000, stdio: ["ignore", "pipe", "pipe"], ...opts }).toString(); }
    catch (e) { return `failed: ${e.code ?? e.status} ${e.stdout ?? ""} ${e.stderr ?? ""}`; }
  };
  console.log("=== processes\n" + mask(sh("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'claude|bash|git' } | Select-Object ProcessId,ParentProcessId,Name,CommandLine | Format-List"])).slice(0, 5000));
  const ext = join(process.env.USERPROFILE, ".vscode/extensions");
  const bin = walk(join(ext, readdirSync(ext).find((d) => d.startsWith(EXT)))).find((f) => f.endsWith("claude.exe"));
  console.log("=== bundled", bin, "\n" + mask(sh(bin, ["-p", "Reply with OK", "--debug"], { cwd: project })).slice(-6000));
}

try {
  // The Extensions view with the extension found, Anthropic's marked.
  await start();
  // The language pack takes over from the second start.
  if (zh) { await stop(); await start(); }
  await page.keyboard.press("Control+Shift+X");
  await sleep(2500);
  await page.keyboard.type("Claude Code", { delay: 40 });
  const row = page.locator(".extensions-list .monaco-list-row, .extension-list-item").filter({ hasText: "Anthropic" }).first();
  await row.waitFor({ timeout: 60000 });
  await sleep(2500);
  const install = row.locator("a.action-label.install, .action-label").filter({ hasText: /^(Install|安装)$/ }).first();
  await shot(page, file("extension"), [install], { crop: { x: 0, y: 0, width: 900, height: 460 } });
  await stop();

  // Installed from the command line (the same extension the button installs).
  log(execFileSync("cmd", ["/c", resolve(dir, "bin/code.cmd"), "--install-extension", EXT]).toString().trim());
  await start();
  await trust();
  await look("installed");
  await command("Claude Code: Open in New Tab");
  await sleep(5000);
  // Claude Code asks for its own yes to the folder, once.
  const ask = page.locator(".monaco-dialog-box").last();
  if (await ask.waitFor({ timeout: 10000 }).then(() => true, () => false)) {
    log("dialog", JSON.stringify(await ask.innerText()));
    const yes = ask.locator(".monaco-button").filter({ hasText: /trust|信任|yes|是/i }).filter({ hasNotText: /don.t|not|不/i }).first();
    await shot(page, file("claude-trust"), [yes], { crop: ask });
    await yes.click();
    await sleep(4000);
  } else log("no dialog from Claude Code");
  await look("panel");

  // The panel is a webview: its message box is in one of the page's frames.
  let input, frame;
  for (let i = 0; i < 20 && !input; i++) {
    for (const f of page.frames()) {
      const loc = f.locator('[contenteditable="true"], [contenteditable="plaintext-only"], textarea').filter({ visible: true }).last();
      if (f.url().startsWith("vscode-webview") && (await loc.count().catch(() => 0))) { input = loc; frame = f; break; }
    }
    if (!input) await sleep(1500);
  }
  if (!input) throw new Error("Claude Code's message box never showed (its sign-in page?)");
  await shot(page, file("panel"), [input]);

  if (process.env.MESSAGE_ON !== "0") {
    // The panel can redraw while it starts and drop what was typed: type
    // again until the box holds the message, then send.
    const box = () => input.evaluate((el) => el.value ?? el.innerText).catch((e) => `unreadable: ${e.message.slice(0, 80)}`);
    for (let i = 0; i < 5; i++) {
      await input.click();
      await input.pressSequentially(MESSAGE, { delay: 20 });
      await sleep(800);
      const now = await box();
      log("box", JSON.stringify(now));
      if (now.includes(MESSAGE)) break;
      await page.keyboard.press("Control+A");
      await page.keyboard.press("Delete");
      await sleep(1500);
    }
    await input.press("Enter");
    await sleep(1500);
    // Still in the box: Enter didn't send, so the arrow button.
    if ((await box()).includes(MESSAGE)) {
      log("Enter left it in the box; buttons", JSON.stringify(await frame.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.title || b.ariaLabel || b.innerText.trim() || b.type))));
      await frame.locator('button[type="submit"], button[aria-label*="Send" i], button[title*="Send" i]').filter({ visible: true }).last().click();
    }
    await look("sent");
    let last = "", same = 0;
    const busy = (t) => !t || /Starting Claude Code/.test(t);
    for (let i = 0; i < 40 && same < 3; i++) {
      await sleep(2000);
      const body = await frame.evaluate(() => document.body.innerText);
      const text = body.includes(MESSAGE) ? body.split(MESSAGE).pop().trim() : "";
      same = !busy(text) && text === last ? same + 1 : 0;
      last = text;
    }
    log("answer", JSON.stringify(last.slice(0, 500)));
    if (same < 3) { diagnose(); throw new Error("Claude Code never answered"); }
    await shot(page, file("answer"));
  }
} catch (e) {
  await look("error");
  throw e;
}
await stop();
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
