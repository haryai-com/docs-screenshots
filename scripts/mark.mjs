// Screenshots with the step marked: a red box around each element to click or
// read, a red arrow pointing at it and, when a shot has more than one, its
// number in order. Drawn into the page from the elements' own positions, so a
// re-run after the app moves things still lands on them.

import { writeFileSync } from "node:fs";

const RED = "#ef2323";

/** Shots are 1280x900 CSS pixels at 2x. The app's window is smaller on a CI
 *  desktop, and the size is lost when the app reloads, so it is set again
 *  before every shot (no change when it already holds). */
export const VIEW = { width: 1280, height: 900, deviceScaleFactor: 2, mobile: false };
// One DevTools session per page: an app with two windows (WorkBuddy's
// settings) shoots both.
const sessions = new WeakMap();
export async function view(page) {
  if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page));
  const session = sessions.get(page);
  const now = await page.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]);
  if (now[0] === VIEW.width && now[1] === VIEW.height && now[2] === VIEW.deviceScaleFactor) return;
  await session.send("Emulation.setDeviceMetricsOverride", VIEW);
  await page.evaluate(() => dispatchEvent(new Event("resize")));
  await page.waitForTimeout(1500);
}

/** A screenshot at that size (Playwright's own uses the window's), or of
 *  the region `clip` only. */
async function capture(page, file, clip) {
  const { data } = await sessions.get(page).send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  writeFileSync(file, Buffer.from(data, "base64"));
}

/** The box around two elements (a menu from its first row to its last). */
export async function around(a, b) {
  const [p, q] = [await a.boundingBox(), await b.boundingBox()];
  const x = Math.min(p.x, q.x), y = Math.min(p.y, q.y);
  return { x, y, width: Math.max(p.x + p.width, q.x + q.width) - x, height: Math.max(p.y + p.height, q.y + q.height) - y };
}

/** Shoot `file` with `targets` (Locators, ElementHandles or boxes) marked;
 *  with `crop` (a Locator, e.g. a dialog, or a box), only the region around it, so a
 *  small dialog isn't lost in a dimmed window. `sides[i]` ([x, y], each 1 or
 *  -1: right / below or left / above) sets where target i's arrow comes from,
 *  when two arrows would start at the same place. */
export async function shot(page, file, targets = [], { crop, sides = [] } = {}) {
  await view(page);
  let clip;
  if (crop) {
    const c = "width" in crop ? crop : await crop.boundingBox();
    const pad = 56;
    const x = Math.max(0, c.x - pad), y = Math.max(0, c.y - pad);
    clip = { x, y, width: Math.min(VIEW.width, c.x + c.width + pad) - x, height: Math.min(VIEW.height, c.y + c.height + pad) - y };
  }
  const boxes = [];
  for (const t of targets) {
    if ("width" in t) { boxes.push(t); continue; }
    const handle = "elementHandle" in t ? await t.elementHandle() : t;
    const b = handle && (await handle.boundingBox());
    if (!b) throw new Error(`${file}: a target to mark is not on screen`);
    boxes.push(b);
  }
  await page.evaluate(
    ({ boxes, RED, frame, sides }) => {
      // Arrows start inside what the shot shows (the crop, or the window).
      const W = innerWidth, H = innerHeight, pad = 6;
      const [fx, fy, fw, fh] = frame ? [frame.x, frame.y, frame.width, frame.height] : [0, 0, W, H];
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.id = "__marks";
      svg.setAttribute("width", W);
      svg.setAttribute("height", H);
      svg.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none";
      const el = (name, attrs) => {
        const e = document.createElementNS("http://www.w3.org/2000/svg", name);
        for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
        svg.appendChild(e);
        return e;
      };
      const defs = el("defs", {});
      const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
      for (const [k, v] of Object.entries({ id: "__head", markerWidth: 6, markerHeight: 6, refX: 4, refY: 3, orient: "auto" })) marker.setAttribute(k, v);
      const tip = document.createElementNS("http://www.w3.org/2000/svg", "path");
      tip.setAttribute("d", "M0,0 L6,3 L0,6 Z");
      tip.setAttribute("fill", RED);
      marker.appendChild(tip);
      defs.appendChild(marker);
      boxes.forEach((b, i) => {
        const x0 = b.x - pad, y0 = b.y - pad, x1 = b.x + b.width + pad, y1 = b.y + b.height + pad;
        el("rect", { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 10, fill: "none", stroke: RED, "stroke-width": 4 });
        // The arrow comes from the side with more room, at a slant.
        const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        const [sx, sy] = sides[i] ?? [cx < fx + fw / 2 ? 1 : -1, cy < fy + fh / 2 ? 1 : -1];
        const tail = [Math.min(fx + fw - 24, Math.max(fx + 24, (sx > 0 ? x1 : x0) + sx * 120)), Math.min(fy + fh - 24, Math.max(fy + 24, (sy > 0 ? y1 : y0) + sy * 90))];
        const head = [Math.min(Math.max(tail[0], x0), x1), Math.min(Math.max(tail[1], y0), y1)];
        const len = Math.hypot(head[0] - tail[0], head[1] - tail[1]) || 1;
        const end = [head[0] - ((head[0] - tail[0]) / len) * 12, head[1] - ((head[1] - tail[1]) / len) * 12];
        el("line", { x1: tail[0], y1: tail[1], x2: end[0], y2: end[1], stroke: RED, "stroke-width": 5, "marker-end": "url(#__head)" });
        if (boxes.length > 1) {
          el("circle", { cx: tail[0], cy: tail[1], r: 17, fill: RED });
          const t = el("text", { x: tail[0], y: tail[1] + 7, "text-anchor": "middle", fill: "#fff", "font-size": 20, "font-weight": 700, "font-family": "Arial, sans-serif" });
          t.textContent = String(i + 1);
        }
      });
      document.body.appendChild(svg);
    },
    { boxes, RED, frame: clip, sides },
  );
  await capture(page, file, clip);
  await page.evaluate(() => document.getElementById("__marks")?.remove());
}
