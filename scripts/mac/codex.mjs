// Codex in the ChatGPT desktop app on macOS, on the HaryAI config CC Switch
// imported (run scripts/mac/ccswitch.mjs first): the app opened the way a
// download is, its welcome screens skipped, one short message sent, and the
// answer shot with the model marked (out/codex-mac/<lang>/NN-name.png).
//
//   node scripts/mac/codex.mjs <en|zh>
//
// The message is one real request on the demo key (about $0.003). No sign-in:
// Codex runs on the config's API key. The app is Electron, so its page is
// driven through the DevTools port; marks go on a screen capture.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { codexAnswer, log } from "../codex-app.mjs";
import { button, click, find, shot, sleep, windowOf } from "./screen.mjs";

const lang = process.argv[2] ?? "en";
const zh = lang === "zh";
const OUT = `out/codex-mac/${lang}`;
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const MESSAGE = zh ? "你好，用一句话回复我" : "Hi, reply in one sentence";

// CC Switch stays running but out of the way.
execFileSync("osascript", ["-e", 'tell application "System Events" to set visible of process "cc-switch" to false']);
// open waits for Gatekeeper's question: run it in the background.
spawn("open", ["-a", "ChatGPT", "--args", "--remote-debugging-port=9333"], { detached: true, stdio: "ignore" }).unref();
// Gatekeeper asks on the first open of a download (not always on a runner).
await find(/^(Open|打开)$/, { wait: 30000, last: true }).then((b) => click(button(b)), () => {});
log("opened");

const { browser, answer, model } = await codexAnswer(MESSAGE);
// Marks: the answer and the model under the composer, page boxes moved to
// the screen by the window's position (the page fills the window).
const w = windowOf("ChatGPT");
const onScreen = async (loc) => {
  const b = await loc.boundingBox();
  return { x: w.x + b.x, y: w.y + b.y, width: b.width, height: b.height };
};
shot(file("codex-answer"), [await onScreen(answer), ...(model ? [await onScreen(model)] : [])], w);

await browser.close().catch(() => {});
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
