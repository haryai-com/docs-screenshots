// Claude Code's VS Code extension (Anthropic's) on Windows, on the HaryAI
// settings CC Switch wrote (scripts/ccswitch.mjs FLOW=vscode runs first): the
// extension's page with Install marked, then its panel answering one short
// message (out/vscode/<lang>/NN-name.png). VS Code is Electron: DevTools on 9333.
//
//   MESSAGE_ON=1|0 node scripts/vscode.mjs <vscode folder> <en|zh>
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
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

// An empty project, trusted, without the start page and update notes.
const project = resolve("my-project");
mkdirSync(project, { recursive: true });
const user = join(process.env.APPDATA, "Code/User");
mkdirSync(user, { recursive: true });
writeFileSync(join(user, "settings.json"), JSON.stringify({
  "security.workspace.trust.enabled": false, "workbench.startupEditor": "none", "update.mode": "none",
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
  await sleep(6000);
  await view(page);
  log("VS Code is up");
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

try {
  // The Extensions view with the extension found, Anthropic's marked.
  await start();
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
  await look("installed");
  await command("Claude Code: Open in New Tab");
  await sleep(8000);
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
    await input.click();
    await page.keyboard.type(MESSAGE, { delay: 20 });
    await page.keyboard.press("Enter");
    let last = "", same = 0;
    for (let i = 0; i < 40 && same < 3; i++) {
      await sleep(3000);
      const text = ((await frame.evaluate(() => document.body.innerText)).split(MESSAGE).pop() ?? "").trim();
      same = text && text === last ? same + 1 : 0;
      last = text;
    }
    log("answer", JSON.stringify(last.slice(0, 500)));
    await look("answer");
    await shot(page, file("answer"));
  }
} catch (e) {
  await look("error");
  throw e;
}
await stop();
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
