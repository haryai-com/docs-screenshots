// What Claude Desktop shows on Windows once CC Switch routes it to HaryAI:
// the screen and its text over the first minute. Nothing is sent.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { button, click, find, key, read, screenSize, sleep } from "./screen.mjs";

const OUT = "out/claude-probe";
mkdirSync(OUT, { recursive: true });
console.log("screen", JSON.stringify(screenSize()));
for (const t of [10, 25, 45, 70]) {
  await sleep(t === 10 ? 10000 : 20000);
  const { file, lines } = read();
  copyFileSync(file, `${OUT}/at-${t}s.png`);
  writeFileSync(`${OUT}/at-${t}s.json`, JSON.stringify(lines, null, 1));
  console.log(`== ${t}s`, lines.map((l) => `${l.text}@${Math.round(l.x)},${Math.round(l.y)}`).join(" / ").slice(0, 1500));
}

// LOOK=settings (2026-12-18): in gateway mode, Settings > Customize >
// Connectors shows an "Add your first connectors" card and no "+ Add" (seen
// on macOS). Does the card let a remote MCP server be added by URL? Only looks.
function keep(name) {
  const { file, lines } = read();
  copyFileSync(file, `${OUT}/${name}.png`);
  writeFileSync(`${OUT}/${name}.json`, JSON.stringify(lines, null, 1));
  console.log(`== ${name}`, lines.map((l) => l.text).join(" / ").slice(0, 1500));
}
const tryClick = async (want, wait = 5000) => {
  const b = await find(want, { wait }).catch(() => null);
  if (!b) { console.log("== not found:", String(want)); return false; }
  click(button(b));
  await sleep(3000);
  return true;
};
if (process.env.LOOK === "settings") {
  key("^,");
  await sleep(4000);
  keep("settings");
  if (await tryClick(/(^|\s)Customize$/)) {
    keep("settings-customize");
    if (await tryClick(/Add your first connectors/)) {
      keep("connectors-add");
      for (const w of [/Add custom connector/, /Custom connector/, /Add connector/, /URL/]) {
        if (await tryClick(w, 3000)) { keep(`connectors-${String(w).replace(/[^A-Za-z]/g, "").toLowerCase()}`); break; }
      }
    }
  }
  key("{ESC}");
  await sleep(1500);
  if (await tryClick(/(^|\s)Developer$/)) keep("settings-developer");
}
