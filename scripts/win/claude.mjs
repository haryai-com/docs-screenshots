// Claude Desktop on Windows answering on HaryAI through CC Switch's local
// route (scripts/ccswitch.mjs has routed it): one short message sent, the
// answer shot with the model marked (out/claude/<lang>/NN-name.png). No
// sign-in. Claude refuses a DevTools port, so this reads the screen with
// Windows' OCR (scripts/win/screen.mjs). One real request (about $0.003).
//
//   node scripts/win/claude.mjs <en|zh>
import { mkdirSync } from "node:fs";
import { around, click, find, grow, key, paste, read, setOcrLang, shot, sleep, windowOf } from "./screen.mjs";

const lang = process.argv[2] ?? "en";
const zh = lang === "zh";
if (zh) setOcrLang("zh-Hans-CN");
const OUT = `out/claude/${lang}`;
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const MESSAGE = zh ? "你好，用一句话回复我" : "Hi, reply in one sentence";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
// The model's name under the composer: the routed models (deepseek-…) by
// default, Claude's own labels (Sonnet 5.5…) on the direct card (FLOW direct).
const MODEL_RE = process.env.FLOW === "direct" ? /^(Claude )?(Opus|Sonnet|Haiku|Fable) \d/ : /^deepseek-/;

// First-start questions (2026-12-27: "What kind of work do you do?", a role
// to pick, then Continue), answered until the composer shows.
for (let i = 0; i < 25; i++) {
  const { lines } = read();
  if (lines.some((l) => MODEL_RE.test(l.text))) break;
  const on = (re) => lines.filter((l) => re.test(l.text)).pop();
  const role = on(/^Select your role/);
  const next = on(/^(Continue|Skip|Next|Get started|Not now|Done|继续|跳过)$/);
  log("first start", lines.map((l) => l.text).join(" / ").slice(0, 260));
  if (role) { click(role); await sleep(1200); key("{DOWN}{ENTER}"); await sleep(1200); }
  if (next) click(next);
  await sleep(2500);
}

// The workflow has opened Claude; the composer shows the routed model's name.
const label = await find(MODEL_RE, { wait: 90000, last: true });
log("ready", label.text);
await sleep(2000);
click(label, 0, -50);
await sleep(500);
paste(MESSAGE);
await sleep(800);
// Send with Enter (the runner types in English): the first-run screen puts
// the model's name under the composer, away from the send button.
key("{ENTER}");
log("sent");

const w = windowOf("claude");
log("window", JSON.stringify(w));
// The message's line, found by a word OCR doesn't drop.
const isMine = (t) => (zh ? /句话/ : /reply in one/).test(t);
let prev = "", answer = [];
for (let i = 0; i < 40; i++) {
  await sleep(3000);
  const { lines } = read();
  const mine = lines.filter((l) => isMine(l.text) && l.x > w.x + 300).pop();
  const model = lines.filter((l) => MODEL_RE.test(l.text)).pop();
  if (!mine || !model) { log("waiting", lines.filter((l) => l.x > w.x + 300).map((l) => l.text).join(" / ").slice(0, 300)); continue; }
  // (the copy button under the answer reads as a stray character or two)
  // The answer is left-aligned, left of the message's bubble (a side panel
  // can open on the right).
  const column = lines.filter((l) => l.y > mine.y + mine.height + 4 && l.y < model.y - 60 && l.x > w.x + 300 && l.x < mine.x && !isMine(l.text));
  // OCR can split a short word off a line ("Hi!"): keep what shares a row
  // with a real line, drop the rest (the copy button reads as a stray mark).
  const rows = column.filter((l) => l.text.trim().length > 2);
  answer = column.filter((l) => rows.some((r) => Math.abs(r.y + r.height / 2 - (l.y + l.height / 2)) < r.height / 2));
  const now = answer.map((l) => l.text).join(" ");
  log("answer?", now.slice(0, 160));
  if (now && now === prev) break;
  prev = now;
}
if (!answer.length) { shot(`${OUT}/debug.png`); throw new Error("no answer"); }
const model = await find(MODEL_RE, { last: true });
// The window's frame has an invisible border on the sides and bottom.
const frame = { x: w.x + 8, y: w.y, width: w.width - 16, height: w.height - 8 };
shot(file("claude-answer"), [grow(around(...answer), 4), model], frame);
// The model menu, opened from the model's name (every model the import put
// there: the aggregation's Claude models under the routed ones).
if (process.env.FLOW === "direct" || /stack|reimport/.test(process.env.FLOW ?? "")) {
  click(model);
  await sleep(1500);
  log("menu", read().lines.filter((l) => l.x > w.x + 300).map((l) => l.text).join(" / ").slice(0, 400));
  shot(file("claude-model-menu"), [], frame);
}
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
