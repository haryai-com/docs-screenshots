// macOS: see the screen, find text on it, click, and save marked shots.
// The apps' web views can't be driven through DevTools on macOS and don't
// show their contents to the accessibility API, so this reads the screen
// (Vision, ocr.swift), clicks by position (cliclick) and draws marks
// afterwards (mark.py). Screen points are image pixels: the runner's display
// has no HiDPI mode.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TMP = mkdtempSync(join(tmpdir(), "screen-"));
const OCR = join(TMP, "ocr");
execFileSync("swiftc", ["-O", new URL("./ocr.swift", import.meta.url).pathname, "-o", OCR], { stdio: "inherit" });

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
export function snap() {
  const f = join(TMP, `s${++n}.png`);
  execFileSync("screencapture", ["-x", f]);
  return f;
}
export function read(file = snap()) {
  return { file, lines: JSON.parse(execFileSync(OCR, [file]).toString()) };
}
/** The first line of text on screen matching `want` (string: contains;
 *  RegExp: test), optionally inside a region; retried for `wait` ms. */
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
  const x = Math.round(box.x + box.width / 2 + dx), y = Math.round(box.y + box.height / 2 + dy);
  execFileSync("cliclick", [`c:${x},${y}`]);
}
/** The front window of a process, in screen points. */
export function windowOf(proc) {
  const out = execFileSync("osascript", ["-e", `tell application "System Events" to get {position, size} of window 1 of process "${proc}"`]).toString().trim();
  const [x, y, width, height] = out.split(",").map((v) => Number(v.trim()));
  return { x, y, width, height };
}
/** A screen colour at a point, as [r, g, b] (to read a switch's state). */
export function colourAt(file, x, y) {
  return JSON.parse(execFileSync("python3", ["-c", `from PIL import Image;import json;print(json.dumps(Image.open(${JSON.stringify(file)}).convert("RGB").getpixel((${Math.round(x)},${Math.round(y)}))))`]).toString());
}
/** Saves `file` with `boxes` marked, cut to `crop` (default: the whole screen). */
export function shot(file, boxes = [], crop) {
  const src = snap();
  const b = join(TMP, "boxes.json"), c = join(TMP, "crop.json");
  writeFileSync(b, JSON.stringify(boxes));
  const args = [new URL("./mark.py", import.meta.url).pathname, src, file, b];
  if (crop) { writeFileSync(c, JSON.stringify(crop)); args.push(c); }
  execFileSync("python3", args, { stdio: "inherit" });
}
/** A button around its label (the screen reader finds the text only). */
export function button(label, dx = 12, dy = 7) {
  return { x: label.x - dx, y: label.y - dy, width: label.width + 2 * dx, height: label.height + 2 * dy };
}
/** The screen's size, in points. */
export function screenSize() {
  const [w, h] = execFileSync("osascript", ["-e", 'tell application "Finder" to get bounds of window of desktop']).toString().split(",").map((v) => Number(v.trim())).slice(2);
  return { width: w, height: h };
}
/** The panel (dialog, card) a point sits on: the box of the background
 *  colour reached from it, so a shot can be cut at the dialog's edge. */
export function panel(at, file = snap()) {
  const py = `
from PIL import Image, ImageDraw
import json, sys
im = Image.open(sys.argv[1]).convert("RGB")
x, y = int(sys.argv[2]), int(sys.argv[3])
ImageDraw.floodfill(im, (x, y), (255, 0, 255), thresh=10)
mask = Image.eval(im.split()[1], lambda g: 255 if g == 0 else 0)
r, b = im.split()[0], im.split()[2]
from PIL import ImageChops
m = ImageChops.multiply(ImageChops.multiply(mask, Image.eval(r, lambda v: 255 if v == 255 else 0)), Image.eval(b, lambda v: 255 if v == 255 else 0))
x0, y0, x1, y1 = m.getbbox()
print(json.dumps({"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0}))`;
  return JSON.parse(execFileSync("python3", ["-c", py, file, String(Math.round(at.x)), String(Math.round(at.y))]).toString());
}
/** A point just left of a line of text: the background it sits on. */
export const leftOf = (line, dx = 6) => ({ x: line.x - dx, y: line.y + line.height / 2 });
/** A box around several. */
export function around(...bs) {
  const x = Math.min(...bs.map((b) => b.x)), y = Math.min(...bs.map((b) => b.y));
  return { x, y, width: Math.max(...bs.map((b) => b.x + b.width)) - x, height: Math.max(...bs.map((b) => b.y + b.height)) - y };
}
/** A region grown by `pad`, kept on screen. */
export function grow(b, pad, screen = screenSize()) {
  const x = Math.max(0, b.x - pad), y = Math.max(0, b.y - pad);
  return { x, y, width: Math.min(screen.width, b.x + b.width + pad) - x, height: Math.min(screen.height, b.y + b.height + pad) - y };
}
