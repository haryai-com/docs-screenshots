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
  // No DevTools port: Claude refuses to start with one.
  spawn("open", ["-a", "Claude"], { detached: true, stdio: "ignore" }).unref();
  await find(/^(Open|打开)$/, { wait: 30000, last: true }).then((b) => click(button(b)), () => {});
}
await sleep(5000);
keep("first");
// A download opened in place: "Move to Applications folder?" Not now.
await find(/^(Not now|以后)$/, { wait: 15000, last: true }).then((b) => click(button(b)), () => {});
for (const t of [5, 15, 30, 60]) {
  await sleep(t === 5 ? 5000 : 10000);
  keep(`at-${t}s`);
}
// LOOK=settings (2026-12-18): does gateway mode (Claude-3p) have the
// Connectors page, where a remote MCP server is added by URL? Only looks.
if (process.env.LOOK === "settings") {
  const { execFileSync } = await import("node:child_process");
  execFileSync("osascript", ["-e", 'tell application "Claude" to activate', "-e", 'tell application "System Events" to keystroke "," using command down']);
  await sleep(4000);
  keep("settings");
  // OCR reads an icon in front of a label as a character ("及 Developer"), so
  // the labels are matched at the end of the line. Customize holds Connectors on claude.ai.
  for (const want of [/(^|\s)(Customize|自定义)$/, /(^|\s)(Connectors|连接器)$/, /(^|\s)(Developer|开发者)$/]) {
    const b = await find(want, { wait: 5000 }).catch(() => null);
    if (!b) { console.log("== not found:", want); continue; }
    click(button(b));
    await sleep(3000);
    keep(`settings-${String(want).replace(/[^A-Za-z]/g, "").slice(0, 12).toLowerCase()}`);
    // In gateway mode Connectors has no "+ Add", only an "Add your first
    // connectors" card: what does it open?
    if (/Customize/.test(String(want))) {
      const card = await find(/Add your first connectors/, { wait: 5000 }).catch(() => null);
      if (card) {
        click(button(card));
        await sleep(3000);
        keep("connectors-add");
        for (const w of [/Add custom connector/, /Custom|Browse|URL/]) {
          const b = await find(w, { wait: 4000 }).catch(() => null);
          if (!b) continue;
          click(button(b));
          await sleep(3000);
          keep(`connectors-${String(w).replace(/[^A-Za-z]/g, "").slice(0, 14).toLowerCase()}`);
          break;
        }
        execFileSync("osascript", ["-e", 'tell application "System Events" to key code 53']);
        await sleep(1500);
      }
    }
  }
}
process.exit(0);
