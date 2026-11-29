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

// Inside the app (Electron's DevTools port): what the model menu holds, and
// what the page logged.
const { chromium } = await import("playwright-core");
const version = await fetch("http://127.0.0.1:9333/json/version").then((r) => r.json()).catch((e) => String(e));
console.log("== devtools", JSON.stringify(version).slice(0, 300));
if (typeof version === "object") {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9333");
  for (const ctx of browser.contexts()) for (const page of ctx.pages()) {
    console.log("== page", page.url());
    page.on("console", (m) => console.log("console", m.type(), m.text().slice(0, 300)));
    const menus = await page.evaluate(() => [...document.querySelectorAll("[role=menu],[role=listbox],[role=dialog],[data-radix-popper-content-wrapper]")].map((e) => e.outerHTML.slice(0, 3000)));
    console.log("== menus", JSON.stringify(menus).slice(0, 6000));
  }
  await sleep(3000);
}
