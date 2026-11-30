// What Claude Desktop shows on Windows once CC Switch routes it to HaryAI:
// the screen and its text over the first minute. Nothing is sent.
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { read, screenSize, sleep } from "./screen.mjs";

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
