// What Claude Desktop shows on a fresh Mac once CC Switch routes it to
// HaryAI: the screen and its text over the first minute, and the page's
// text through the DevTools port if the app opens one. Nothing is sent.
import { spawn } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { button, click, find, read, sleep } from "./screen.mjs";

const OUT = "out/claude-probe";
mkdirSync(OUT, { recursive: true });
let n = 0;
function keep(name) {
  const { file, lines } = read();
  const f = `${OUT}/${String(++n).padStart(2, "0")}-${name}`;
  copyFileSync(file, `${f}.png`);
  writeFileSync(`${f}.txt`, lines.map((l) => l.text).join("\n"));
  console.log(`== ${name}:`, lines.map((l) => l.text).join(" / ").slice(0, 1200));
}
// The workflow may have started the app already (--attached).
if (!process.argv.includes("--attached")) {
  spawn("open", ["-a", "Claude", "--args", "--remote-debugging-port=9334"], { detached: true, stdio: "ignore" }).unref();
  await find(/^(Open|打开)$/, { wait: 30000, last: true }).then((b) => click(button(b)), () => {});
}
for (const t of [5, 15, 30, 60]) {
  await sleep(t === 5 ? 5000 : 10000);
  keep(`at-${t}s`);
}
const version = await fetch("http://127.0.0.1:9334/json/list").then((r) => r.json()).catch((e) => String(e));
console.log("== devtools", JSON.stringify(version).slice(0, 1500));
if (Array.isArray(version)) {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.connectOverCDP("http://127.0.0.1:9334", { timeout: 15000 });
  for (const p of browser.contexts().flatMap((c) => c.pages())) {
    console.log("== page", p.url(), (await p.evaluate(() => document.body?.innerText ?? "").catch(() => "")).replace(/\s+/g, " ").slice(0, 800));
  }
  await browser.close().catch(() => {});
}
process.exit(0);
