// Windows: see the screen, find text on it, click, and save marked shots; the
// same calls as scripts/mac/screen.mjs, for apps that can't be driven through
// DevTools (Claude Desktop refuses the port). screen.ps1 does the work;
// marks are drawn by scripts/mac/mark.py.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TMP = mkdtempSync(join(tmpdir(), "screen-"));
const PS1 = new URL("./screen.ps1", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const ps = (...args) => execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", PS1, ...args.map(String)]).toString().trim();
/** OCR language: en-US, or zh-Hans-CN for the Chinese guide (its capability installed by the workflow). */
export let OCR_LANG = "en-US";
export const setOcrLang = (l) => { OCR_LANG = l; };

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
export function snap() {
  const f = join(TMP, `s${++n}.png`);
  ps("snap", f);
  return f;
}
export function read(file = snap()) {
  const out = ps("ocr", file, OCR_LANG);
  const lines = out ? JSON.parse(out) : [];
  // Windows' OCR puts spaces between CJK characters.
  return { file, lines: (Array.isArray(lines) ? lines : [lines]).map((l) => ({ ...l, text: l.text.replace(/(?<=[　-鿿＀-￯])\s+(?=[　-鿿＀-￯])/g, "") })) };
}
export async function find(want, { within, wait = 10000, last = false } = {}) {
  const until = Date.now() + wait;
  for (;;) {
    const { file, lines } = read();
    const hits = lines.filter((l) => (want instanceof RegExp ? want.test(l.text) : l.text.includes(want)) &&
      (!within || (l.x >= within.x && l.y >= within.y && l.x + l.width <= within.x + within.width && l.y + l.height <= within.y + within.height)));
    if (hits.length) return last ? hits[hits.length - 1] : hits[0];
    if (Date.now() > until) {
      mkdirSync("out", { recursive: true });
      copyFileSync(file, "out/not-found.png");
      throw new Error(`not on screen: ${want} (screen in out/not-found.png; read: ${lines.map((l) => l.text).join(" / ")})`);
    }
    await sleep(1000);
  }
}
export function click(box, dx = 0, dy = 0) {
  ps("click", Math.round(box.x + box.width / 2 + dx), Math.round(box.y + box.height / 2 + dy));
}
export function paste(text) {
  const f = join(TMP, "paste.txt");
  writeFileSync(f, text, "utf8");
  ps("paste", f);
}
export const key = (keys) => ps("key", keys);
export const screenSize = () => JSON.parse(ps("size"));
/** A process's main window (its frame, in screen pixels). */
export const windowOf = (proc) => JSON.parse(ps("window", proc));
export function shot(file, boxes = [], crop) {
  const src = snap();
  const b = join(TMP, "boxes.json"), c = join(TMP, "crop.json");
  writeFileSync(b, JSON.stringify(boxes));
  const args = [new URL("../mac/mark.py", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"), src, file, b];
  if (crop) { writeFileSync(c, JSON.stringify(crop)); args.push(c); }
  execFileSync("python", args, { stdio: "inherit" });
}
export const button = (label, dx = 12, dy = 7) => ({ x: label.x - dx, y: label.y - dy, width: label.width + 2 * dx, height: label.height + 2 * dy });
export function around(...bs) {
  const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
  return { x, y, width: Math.max(...bs.map((b) => b.x + b.width)) - x, height: Math.max(...bs.map((b) => b.y + b.height)) - y };
}
export function grow(b, pad, screen = screenSize()) {
  const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  return { x, y, width: Math.min(screen.width, b.x + b.width + pad) - x, height: Math.min(screen.height, b.y + b.height + pad) - y };
}
