// Claude Desktop on macOS answering on HaryAI through CC Switch's local route
// (scripts/mac/ccswitch.mjs has routed it): opened the way a download is,
// one short message sent, the answer shot with the model marked
// (out/claude-mac/<lang>/NN-name.png). No sign-in: CC Switch puts Claude
// Desktop in its gateway mode. Claude refuses a DevTools port, so this reads
// the screen like the CC Switch script. One real request (about $0.003).
//
//   node scripts/mac/claude.mjs <en|zh>
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { around, button, click, find, grow, read, shot, sleep, windowOf } from "./screen.mjs";

const lang = process.argv[2] ?? "en";
const zh = lang === "zh";
const OUT = `out/claude-mac/${lang}`;
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
// The routed model's name under the composer: any of the models the import
// routed (HaryAI's link fills Claude Desktop's slots with several), or MODEL
// when the workflow pins one.
const MODEL_RE = process.env.MODEL && process.env.MODEL !== "any"
  ? new RegExp(`^${process.env.MODEL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i")
  : /^(deepseek-|MiniMax-|claude-|(Claude )?(Opus|Sonnet|Haiku|Fable) \d)/i;
const MESSAGE = zh ? "你好，用一句话回复我" : "Hi, reply in one sentence";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

execFileSync("osascript", ["-e", 'tell application "System Events" to set visible of process "cc-switch" to false']);
spawn("open", ["-a", "Claude"], { detached: true, stdio: "ignore" }).unref();
// Gatekeeper's question (late, at times), then "Move to Applications?" (not
// now), until the composer shows the routed model's name under it.
let label;
for (let i = 0; i < 45 && !label; i++) {
  await sleep(2000);
  const { lines } = read();
  label = lines.filter((l) => MODEL_RE.test(l.text)).pop();
  const ask = lines.filter((l) => /^(Open|打开|Not now|以后|暂不)$/.test(l.text)).pop();
  if (!label && ask) click(button(ask));
}
if (!label) { console.log("screen:", read().lines.map((l) => l.text).join(" / ").slice(0, 1500)); execFileSync("screencapture", ["-x", `${OUT}/debug.png`]); throw new Error("Claude's composer never showed"); }
log("ready", label.text);
await sleep(2000);

// The message: typed through the clipboard (any language), sent with Return.
execFileSync("pbcopy", { input: MESSAGE, env: { ...process.env, LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" } });
click(label, 0, -50);
await sleep(500);
execFileSync("cliclick", ["kd:cmd", "t:v", "ku:cmd"]);
await sleep(500);
// Send: the round button at the composer's right end (Return can be taken
// by a Chinese input source).
click({ x: label.x + label.width + 35, y: label.y, width: 0, height: label.height });
log("sent");

// The answer: the lines between the message and the composer, once they
// stop changing.
const w = windowOf("Claude");
let prev = "", answer = [];
for (let i = 0; i < 40; i++) {
  await sleep(3000);
  const { lines } = read();
  const mine = lines.filter((l) => l.text.includes(MESSAGE.slice(0, 6)) && l.x > w.x + 300).pop();
  const model = lines.filter((l) => MODEL_RE.test(l.text)).pop();
  if (!mine || !model) { log("waiting", mine ? "" : "message not read", model ? "" : "model not read", lines.filter((l) => l.x > w.x + 300).map((l) => l.text).join(" / ").slice(0, 300)); continue; }
  // (the copy button under the answer reads as a stray character or two)
  answer = lines.filter((l) => l.y > mine.y + mine.height + 4 && l.y < model.y - 60 && l.x > w.x + 300 && !l.text.includes(MESSAGE.slice(0, 6)) && l.text.trim().length > 2);
  const now = answer.map((l) => l.text).join(" ");
  log("answer?", now.slice(0, 160));
  if (now && now === prev) break;
  prev = now;
}
if (!answer.length) { execFileSync("screencapture", ["-x", `${OUT}/debug.png`]); throw new Error("no answer"); }
const model = await find(MODEL_RE, { last: true });
shot(file("claude-answer"), [grow(around(...answer), 4), model], { x: w.x, y: w.y, width: w.width, height: w.height });

// The model menu: every model the import routed (one per slot), each under
// its own name. Opened from the model's name under the composer.
click(model);
await sleep(1500);
const menu = read().lines.filter((l) => l.y < model.y && l.x > w.x + 300);
log("menu", menu.map((l) => l.text).join(" / ").slice(0, 300));
execFileSync("screencapture", ["-x", file("claude-model-menu")]);

// Aggregation (FLOW stack): pick a Claude model from the menu (its line
// reads "HaryAI Claude / claude-opus-…") and send again, to show it answers
// next to the routed ones.
if (process.env.FLOW === "stack") {
  const pick = read().lines.filter((l) => /claude-opus-\d/.test(l.text) && /\//.test(l.text)).pop();
  if (!pick) throw new Error("no Claude model in the menu");
  click(pick);
  await sleep(1500);
  const opus = await find(/claude-opus-\d/, { last: true });
  const before = read().lines.length;
  execFileSync("pbcopy", { input: MESSAGE, env: { ...process.env, LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" } });
  click(opus, 0, -50);
  await sleep(500);
  execFileSync("cliclick", ["kd:cmd", "t:v", "ku:cmd"]);
  await sleep(500);
  click({ x: opus.x + opus.width + 35, y: opus.y, width: 0, height: opus.height });
  log("sent to", opus.text);
  // The second answer: wait until the screen has two copies of the message
  // and stops changing.
  let last = "";
  for (let i = 0; i < 30; i++) {
    await sleep(3000);
    const { lines } = read();
    const now = lines.filter((l) => l.x > w.x + 300).map((l) => l.text).join(" / ");
    const mine = lines.filter((l) => l.text.includes(MESSAGE.slice(0, 6)) && l.x > w.x + 300);
    log("opus?", now.slice(0, 200));
    if (mine.length >= 2 && now === last) break;
    last = now;
  }
  const model = await find(/claude-opus-\d/, { last: true });
  shot(file("claude-answer-opus"), [model], { x: w.x, y: w.y, width: w.width, height: w.height });
} else {
  execFileSync("cliclick", ["kp:esc"]);
}

console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
