// What the ChatGPT desktop app (Codex inside) shows on a fresh Mac once CC
// Switch has written HaryAI into ~/.codex/config.toml: the welcome questions
// clicked through, each screen kept with its text, then the model menu.
import { spawn } from "node:child_process";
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

// open waits for Gatekeeper's question: run it in the background.
spawn("open", ["-a", "ChatGPT"], { detached: true, stdio: "ignore" }).unref();
await tryClick(/^(Open|打开)$/, 30000);
await sleep(8000);
keep("first");
await tryClick(/^Engineering$/);
for (let i = 0; i < 8; i++) {
  await sleep(1500);
  keep(`step${i}`);
  if (!(await tryClick(/^(Continue|Skip|Not now|Maybe later|Get started|Next|Done|Start|Let's go)$/i))) break;
}
await sleep(3000);
keep("landed");
// Codex, if it is a section of its own.
if (await tryClick(/^Codex$/, 5000)) { await sleep(3000); keep("codex"); }
// The model menu: the default model's name, wherever it shows.
if (await tryClick(/deepseek|DeepSeek|GPT|gpt-/, 5000)) { await sleep(1500); keep("model-menu"); }
