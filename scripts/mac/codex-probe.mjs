// What the ChatGPT desktop app (Codex inside) shows on a fresh Mac once CC
// Switch has written HaryAI into ~/.codex/config.toml: the welcome questions
// clicked through, each screen kept with its text, then the model menu.
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { click, find, read, sleep } from "./screen.mjs";

const OUT = "out/codex-probe";
mkdirSync(OUT, { recursive: true });
let n = 0;
function keep(name) {
  const { file, lines } = read();
  const f = `${OUT}/${String(++n).padStart(2, "0")}-${name}`;
  copyFileSync(file, `${f}.png`);
  writeFileSync(`${f}.txt`, lines.map((l) => l.text).join("\n"));
  console.log(`== ${name}:`, lines.filter((l) => l.x > 250).map((l) => l.text).join(" / ").slice(0, 1200));
}
const tryClick = (want, wait = 3000) => find(want, { wait, last: true }).then((b) => (click(b), true), () => false);

// CC Switch stays running but out of the way.
execFileSync("osascript", ["-e", 'tell application "System Events" to set visible of process "cc-switch" to false']);
// open waits for Gatekeeper's question: run it in the background.
spawn("open", ["-a", "ChatGPT", "--args", "--remote-debugging-port=9333"], { detached: true, stdio: "ignore" }).unref();
await tryClick(/^(Open|打开)$/, 30000);
await sleep(8000);
keep("first");
await tryClick(/^Engineering$/);
// The welcome questions and offers, skipped until Codex's start screen.
for (let i = 0; i < 12; i++) {
  await sleep(1500);
  if (await find(/What should we build/, { wait: 1000 }).then(() => true, () => false)) break;
  keep(`step${i}`);
  if (await tryClick(/^Go to ChatGPT$/, 1000)) continue;
  if (await tryClick(/^(Skip|Not now|Maybe later)$/i, 1000)) continue;
  await tryClick(/^Continue$/i, 2000);
}
await sleep(2000);
keep("landed");
// Time for the model catalog to arrive.
await sleep(30000);
keep("after-30s");
// The model menu, at the composer's right end.
if (await tryClick(/^Custom/, 5000)) { await sleep(2000); keep("model-menu"); }
// Under the effort slider: the model, opening the model list.
if (await tryClick(/^Custom/, 3000)) { await sleep(2000); keep("model-list"); }
await sleep(5000);
keep("model-list-later");

// Inside the app (Electron's DevTools port): the model menu as the page has
// it, and the page's errors.
const { chromium } = await import("playwright-core");
const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
const page = browser.contexts()[0].pages().find((p) => p.url().startsWith("app://")) ?? browser.contexts()[0].pages()[0];
page.on("console", (m) => m.type() !== "debug" && console.log("console", m.type(), m.text().slice(0, 400)));
await page.keyboard.press("Escape");
await sleep(800);
const menuText = () => page.evaluate(() => [...document.querySelectorAll("[role=menu],[role=listbox]")].filter((e) => e.offsetParent).map((e) => e.innerText).join("\n---\n"));
await page.getByText("Custom", { exact: true }).last().click();
await sleep(1500);
console.log("== menu 1:", await menuText());
// "Select model" switches the menu to its model list.
await page.locator('[aria-label="Select model"]').last().click();
await sleep(2500);
console.log("== menu 2:", await menuText());
const items = await page.evaluate(() => [...document.querySelectorAll("[role=menu] [role=menuitem],[role=menu] [role=option],[role=menu] input,[role=menu] [aria-label]")].map((e) => `${e.tagName} role=${e.getAttribute("role")} label=${e.getAttribute("aria-label")} disabled=${e.getAttribute("aria-disabled")} text=${(e.innerText || e.value || "").replace(/\s+/g, " ").slice(0, 120)}`));
console.log("== items\n" + items.join("\n"));
const html = await page.evaluate(() => [...document.querySelectorAll("[role=menu]")].map((e) => e.outerHTML.replace(/<svg.*?<\/svg>/gs, "<svg/>").replace(/ class="[^"]*"/g, "")).join("\n=====\n"));
writeFileSync("out/codex-probe/menu.html", html);
console.log("== html", html.length);
await page.screenshot({ path: "out/codex-probe/devtools-menu.png" });
// The model list itself: hovered and clicked, then every open popover's text
// and every model-looking line on the page.
const pick = page.locator('[aria-label="Select model"]').last();
await pick.hover().catch(() => {});
await sleep(2000);
await pick.click().catch(() => {});
await sleep(2500);
console.log("== popovers:", await page.evaluate(() => [...document.querySelectorAll("[popover]")].filter((e) => e.matches(":popover-open")).map((e) => e.innerText.replace(/\s+/g, " ").slice(0, 600)).join("\n---\n")));
console.log("== model-looking text:", await page.evaluate(() => (document.body.innerText.match(/(deepseek|MiniMax|claude|gpt)-[\w.-]+/gi) ?? []).join(" ")));
await page.screenshot({ path: "out/codex-probe/devtools-model-list.png" });
if (process.env.MESSAGE === "0") { await browser.close().catch(() => {}); process.exit(0); }

// One short message (the user agreed to this one paid request): does it reach
// HaryAI, and does an answer come back?
await page.keyboard.press("Escape");
await sleep(800);
const box = page.locator('[contenteditable="true"], textarea').last();
await box.click();
await page.keyboard.type("hi, reply with one short sentence");
await sleep(500);
await page.keyboard.press("Enter");
const t0 = Date.now();
for (; Date.now() - t0 < 120000; ) {
  await sleep(5000);
  const text = await page.evaluate(() => document.querySelector("main")?.innerText ?? document.body.innerText);
  if (/reply with one short sentence/.test(text) && text.split("reply with one short sentence")[1].trim().length > 20) break;
}
await sleep(3000);
console.log("== conversation:", (await page.evaluate(() => document.querySelector("main")?.innerText ?? document.body.innerText)).slice(0, 2500));
keep("after-message");
await page.screenshot({ path: "out/codex-probe/devtools-after-message.png" });
await browser.close().catch(() => {});
process.exit(0);
