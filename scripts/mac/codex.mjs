// Codex in the ChatGPT desktop app on macOS, on the HaryAI config CC Switch
// imported (run scripts/mac/ccswitch.mjs first): the app opened the way a
// download is, its welcome screens skipped, one short message sent, and the
// answer shot with the model marked (out/codex-mac/<lang>/NN-name.png).
//
//   node scripts/mac/codex.mjs <en|zh>
//
// The message is one real request on the demo key (about $0.003). No sign-in:
// Codex runs on the config's API key. The app is Electron, so its page is
// driven through the DevTools port; marks go on a screen capture.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { button, click, find, shot, sleep, windowOf } from "./screen.mjs";

const lang = process.argv[2] ?? "en";
const zh = lang === "zh";
const OUT = `out/codex-mac/${lang}`;
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const MESSAGE = zh ? "你好，用一句话回复我" : "Hi, reply in one sentence";

// CC Switch stays running but out of the way.
execFileSync("osascript", ["-e", 'tell application "System Events" to set visible of process "cc-switch" to false']);
// open waits for Gatekeeper's question: run it in the background.
spawn("open", ["-a", "ChatGPT", "--args", "--remote-debugging-port=9333"], { detached: true, stdio: "ignore" }).unref();
click(button(await find(/^(Open|打开)$/, { wait: 60000, last: true })));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
log("opened");

let browser;
for (let i = 0; i < 60 && !browser; i++) {
  await sleep(1000);
  browser = await chromium.connectOverCDP("http://127.0.0.1:9333", { timeout: 10000 }).catch((e) => (i % 10 === 0 && log("cdp", String(e).slice(0, 120)), undefined));
}
if (!browser) throw new Error("ChatGPT's DevTools port never opened");
log("connected");
const page = async () => {
  for (let i = 0; i < 120; i++) {
    const pages = browser.contexts().flatMap((c) => c.pages());
    const p = pages.find((p) => p.url().startsWith("app://"));
    if (p) return p;
    if (i % 20 === 0) log("pages", pages.map((p) => p.url()).join(" "));
    await sleep(500);
  }
  throw new Error("no app page");
};
const app = await page();
const visible = (loc) => loc.first().isVisible().catch(() => false);

// The welcome screens: skipped (or answered, when only Continue moves on)
// until Codex's composer shows.
app.setDefaultTimeout(3000);
const composer = app.locator('[contenteditable="true"]').last();
const tryText = async (re) => {
  const loc = app.getByText(re);
  const c = await loc.count().catch(() => 0);
  for (let i = c - 1; i >= 0; i--) {
    if (await loc.nth(i).isVisible().catch(() => false)) { await loc.nth(i).click().catch(() => {}); return true; }
  }
  return false;
};
for (let i = 0; i < 25 && !(await visible(composer)); i++) {
  await sleep(1500);
  log("buttons", JSON.stringify(await app.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.offsetParent).map((b) => b.innerText.trim()).filter(Boolean).slice(0, 20))));
  if (await tryText(/^(Go to ChatGPT|前往 ?ChatGPT|进入 ?ChatGPT|去 ?ChatGPT)$/)) continue;
  if (await tryText(/^(Skip|跳过)$/)) continue;
  await tryText(/^(Engineering|工程)$/);
  await sleep(500);
  await tryText(/^(Continue|继续)$/);
}
if (!(await visible(composer))) throw new Error("Codex's composer never showed");
await sleep(2000);

log("composer");
// One short message; wait for the answer.
await composer.click();
await app.keyboard.type(MESSAGE);
await app.keyboard.press("Enter");
// The answer: the last block of text after the message in the thread, found
// by its words (the thread's markup has no stable roles).
await sleep(5000);
let reply = "";
for (let i = 0; i < 40; i++) {
  await sleep(3000);
  const busy = await app.getByText(/^(Thinking|思考中|正在思考)/).first().isVisible().catch(() => false);
  const text = await app.evaluate(() => document.querySelector("main")?.innerText ?? "");
  const after = text.split(MESSAGE).pop();
  log("thread", busy, JSON.stringify(after.slice(0, 200)));
  if (!busy && i > 1) break;
}
const dump = await app.evaluate(() => {
  const out = [];
  const walk = (e, d) => {
    if (d > 14) return;
    const attrs = [...e.attributes].filter((a) => /^(data-|role|aria-label)/.test(a.name)).map((a) => `${a.name}=${a.value.slice(0, 40)}`).join(" ");
    const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(" ").slice(0, 80);
    if (attrs || own) out.push(`${"  ".repeat(d)}${e.tagName.toLowerCase()} ${attrs} ${own ? JSON.stringify(own) : ""}`);
    for (const c of e.children) walk(c, d + 1);
  };
  walk(document.querySelector("main") ?? document.body, 0);
  return out.join("\n");
});
writeFileSync(`${OUT}/thread-dom.txt`, dump);
console.log(dump.slice(-5000));
const answer = app.locator("main").last();
reply = "x";
// Marks: the model under the composer and the answer, page boxes moved to
// the screen by the window's position (the page fills the window).
const w = windowOf("ChatGPT");
const onScreen = async (loc) => {
  const b = await loc.boundingBox();
  return { x: w.x + b.x, y: w.y + b.y, width: b.width, height: b.height };
};
const model = app.getByText(/^deepseek-/).last();
shot(file("codex-answer"), [await onScreen(model), await onScreen(answer)], w);

await browser.close().catch(() => {});
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
