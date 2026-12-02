// ComfyUI from a fresh install to HaryAI's video node ready to run, one marked
// screenshot per step (out/comfyui/<lang>/NN-name.png). The pack comes in as
// scripts/comfyui-pack.json says: cloned into custom_nodes by the workflow
// before ComfyUI starts, or through the Nodes Manager here. Nothing is run,
// so a run costs nothing.
//
//   HARYAI_KEY=… node scripts/comfyui.mjs <en|zh> [http://127.0.0.1:8188]
//
// The key is shown masked: the shot only shows where it goes.
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { shot, VIEW } from "./mark.mjs";

// The pack the guide installs: scripts/comfyui-pack.json, the one place.
const PACK = JSON.parse(readFileSync(new URL("./comfyui-pack.json", import.meta.url), "utf8"));

const [lang = "en", BASE = "http://127.0.0.1:8188"] = process.argv.slice(2);
const KEY = process.env.HARYAI_KEY;
if (!KEY) throw new Error("HARYAI_KEY is not set");
const OUT = `out/comfyui/${lang}`;
mkdirSync(OUT, { recursive: true });
const UI = lang === "zh"
  ? { extensions: /扩展|Extensions/, search: /搜索|Search/, install: /安装|Install/, apply: /应用更改|Apply Changes/, templates: /模板|Templates/, library: /节点库|Node Library/, run: /^\s*(运行|Run)\s*$/ }
  : { extensions: /Extensions/, search: /Search/, install: /Install/, apply: /Apply Changes/, templates: /Templates/, library: /Node Library/, run: /^\s*Run\s*$/ };

const up = async () => {
  for (let i = 0; i < 150; i++) {
    if (await fetch(BASE).then((r) => r.ok).catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("ComfyUI is not up");
};
await up();
// The interface language, as the buyer sets it in Settings.
await fetch(`${BASE}/api/settings/Comfy.Locale`, { method: "POST", body: JSON.stringify(lang) });

const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const page = await browser.newPage({ viewport: { width: VIEW.width, height: VIEW.height }, deviceScaleFactor: 2 });
page.setDefaultTimeout(20000);
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const wait = (ms = 1000) => page.waitForTimeout(ms);
const button = (name) => page.getByRole("button", { name }).first();

try {
  await page.goto(BASE);
  await wait(8000);
  // A fresh install opens on the templates; close them.
  await page.keyboard.press("Escape");
  await wait(1500);

  if (PACK.install === "manager") {
    // Extensions (the Nodes Manager).
    const extensions = button(UI.extensions);
    await shot(page, file("extensions"), [extensions]);
    // The Manager loads after the page: click until its dialog opens.
    const dialog = page.getByRole("dialog").filter({ has: page.getByPlaceholder(UI.search) }).last();
    for (let i = 0; i < 10 && !(await dialog.isVisible()); i++) {
      await extensions.click();
      await wait(3000);
    }

    // Search for the pack, Install.
    const search = dialog.getByPlaceholder(UI.search).first();
    await search.fill(PACK.search);
    await wait(5000);
    await dialog.locator("h1,h2,h3,[class*=title]").first().click().catch(() => {}); // close the suggestions
    await wait(800);
    const card = dialog.locator("div", { has: page.getByText(new RegExp(PACK.card)) }).filter({ has: page.getByRole("button", { name: UI.install }) }).last();
    const install = card.getByRole("button", { name: UI.install }).first();
    await shot(page, file("install"), [search, install]);
    await install.click();

    // Installed: restart with Apply Changes.
    const apply = button(UI.apply);
    await apply.waitFor({ timeout: 300000 });
    await wait(1500);
    await shot(page, file("restart"), [apply]);
    await apply.click();
    await wait(8000);
    await up();
    await wait(5000);
    await page.reload();
    await wait(8000);
    await page.keyboard.press("Escape");
    await wait(1500);
  }
  const loaded = await page.evaluate(() => fetch("/object_info").then((r) => r.json()).then((o) => Object.keys(o)));
  if (!loaded.includes(PACK.nodeType)) throw new Error(`${PACK.nodeType} is not loaded`);

  // The pack's nodes in the Node Library: it is installed.
  const library = button(UI.library);
  await library.click();
  await wait(1500);
  const libSearch = page.getByPlaceholder(UI.search).last();
  await libSearch.fill(PACK.library);
  await wait(2000);
  await shot(page, file("installed"), [library, libSearch]);
  await library.click();
  await wait(1000);

  // Templates: the pack's examples.
  const templates = button(UI.templates);
  await templates.click();
  await wait(3000);
  // The pack's entry in the side list (the heading repeats it once open).
  const section = page.getByText(PACK.folder, { exact: true }).first();
  await section.click();
  await wait(2500);
  const example = page.getByText(PACK.template, { exact: true }).last();
  await shot(page, file("templates"), [section, example]);
  await example.click();
  await wait(5000);

  // The key in api_key, then Run (not clicked).
  const masked = `${KEY.slice(0, 3)}${"•".repeat(20)}`;
  const box = await page.evaluate(({ type, masked }) => {
    const app = window.comfyAPI?.app?.app ?? window.app;
    const node = app.graph.nodes.find((x) => x.type === type);
    const w = node.widgets.find((x) => x.name === "api_key");
    w.value = masked;
    app.graph.setDirtyCanvas(true, true);
    // The widget's row on screen: graph coordinates through the canvas transform.
    const ds = app.canvas.ds, rect = app.canvas.canvas.getBoundingClientRect();
    const y = node.pos[1] + (w.last_y ?? w.y ?? 0);
    const toScreen = (gx, gy) => [(gx + ds.offset[0]) * ds.scale + rect.left, (gy + ds.offset[1]) * ds.scale + rect.top];
    const [x0, y0] = toScreen(node.pos[0], y);
    const [x1, y1] = toScreen(node.pos[0] + node.size[0], y + 20);
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }, { type: PACK.nodeType, masked });
  await wait(1000);
  await shot(page, file("key"), [box, button(UI.run)]);
} catch (error) {
  await page.screenshot({ path: `${OUT}/debug.png` }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
console.log(`${n} screenshots in ${OUT}`);
