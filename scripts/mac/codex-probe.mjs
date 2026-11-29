// What the ChatGPT desktop app (Codex inside) shows on a fresh Mac once CC
// Switch has written HaryAI into ~/.codex/config.toml: a screen and its text
// every few seconds after it opens, Gatekeeper's Open answered.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { click, find, read, sleep } from "./screen.mjs";

mkdirSync("out/codex-probe", { recursive: true });
execFileSync("open", ["-a", "ChatGPT"]);
await find(/^(Open|打开)$/, { wait: 20000, last: true }).then(click, () => {});
for (const t of [5, 15, 30, 60]) {
  await sleep(t * 1000 - (t > 5 ? 0 : 0));
  const { file, lines } = read();
  copyFileSync(file, `out/codex-probe/at-${t}s.png`);
  writeFileSync(`out/codex-probe/at-${t}s.txt`, lines.map((l) => l.text).join("\n"));
  console.log(`== ${t}s`, lines.map((l) => l.text).join(" / ").slice(0, 1500));
}
