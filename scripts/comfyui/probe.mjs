// Spike: a fresh ComfyUI (with --enable-manager) in Chrome. Searches the
// Nodes Manager for the HaryAI pack, installs it, restarts, then looks at
// the templates and the node search (out/comfyui-probe/). Nothing is run.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const OUT = "out/comfyui-probe";
const BASE = "http://127.0.0.1:8188";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
page.setDefaultTimeout(15000);
let n = 0;
async function look(name) {
  const f = `${OUT}/${String(++n).padStart(2, "0")}-${name}`;
  await page.screenshot({ path: `${f}.png` }).catch((e) => console.log("shot", e.message));
  const info = await page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const t = (e) => (e.innerText || e.getAttribute("aria-label") || e.title || "").trim().replace(/\s+/g, " ").slice(0, 100);
    return {
      buttons: [...document.querySelectorAll("button,[role=button],[role=menuitem],[role=tab],[role=option]")].filter(vis).map((e) => `${e.tagName.toLowerCase()}.${(e.className || "").toString().split(" ").slice(0, 3).join(".")} | ${t(e)}`),
      dialogs: [...document.querySelectorAll("[role=dialog],.p-dialog,.p-toast-message")].filter(vis).map((e) => t(e).slice(0, 600)),
      inputs: [...document.querySelectorAll("input,textarea")].filter(vis).map((e) => `${e.type} ${e.placeholder || ""} ${e.getAttribute("aria-label") || ""}`),
    };
  });
  writeFileSync(`${f}.json`, JSON.stringify(info, null, 1));
  console.log(`== ${name}: dialogs: ${info.dialogs.map((d) => d.slice(0, 160)).join(" / ")}`);
}
const tryDo = async (what, fn) => { try { const r = await fn(); console.log("ok:", what, r ?? ""); } catch (e) { console.log("FAIL:", what, e.message.split("\n")[0]); } };
const up = async () => { for (let i = 0; i < 120; i++) { if (await fetch(BASE).then((r) => r.ok).catch(() => false)) return; await new Promise((r) => setTimeout(r, 2000)); } throw new Error("ComfyUI never came back"); };

await page.goto(BASE);
await page.waitForTimeout(8000);
await page.keyboard.press("Escape");
await page.waitForTimeout(1500);
await tryDo("open manager", () => page.getByRole("button", { name: /Extensions/i }).first().click());
await page.waitForTimeout(3000);
const search = page.getByPlaceholder("Search").last();
for (const q of ["Seedance", "HaryAI", "seedance-comfyui"]) {
  await tryDo(`search ${q}`, async () => { await search.fill(q); await page.waitForTimeout(5000); });
  await look(`search-${q}`);
}
await tryDo("search HaryAI again", async () => { await search.fill("HaryAI"); await page.waitForTimeout(5000); });
// Our card: the one with HaryAI in its title; its Install button.
await tryDo("install", async () => {
  const card = page.locator("div", { has: page.getByText(/HaryAI/) }).filter({ has: page.getByRole("button", { name: /Install/ }) }).last();
  await card.getByRole("button", { name: /Install/ }).first().click();
  await page.waitForTimeout(3000);
});
await look("after-install-click");
for (let i = 0; i < 12; i++) { await page.waitForTimeout(10000); }
await look("after-install-wait");
await tryDo("restart button", async () => {
  const b = page.getByRole("button", { name: /Restart/i }).first();
  await b.click();
});
await page.waitForTimeout(5000);
await look("restarting");
await tryDo("up again", up);
await page.waitForTimeout(5000);
await page.reload();
await page.waitForTimeout(8000);
await look("reloaded");
await tryDo("custom nodes", async () => (await fetch(`${BASE}/object_info`).then((r) => r.json()).then((o) => Object.keys(o).filter((k) => /HaryAI/.test(k)))).join(","));
await tryDo("pack version", async () => JSON.stringify(await fetch(`${BASE}/v2/customnode/installed`).then((r) => r.json()).catch(() => null)).slice(0, 400));
// Templates: is there a HaryAI / custom-node section?
await tryDo("templates", async () => { await page.keyboard.press("Escape"); await page.getByRole("button", { name: /Templates/i }).first().click(); await page.waitForTimeout(4000); });
await look("templates");
await tryDo("templates search", async () => { await page.getByPlaceholder(/Search/).last().fill("Seedance"); await page.waitForTimeout(3000); });
await look("templates-search");
await page.keyboard.press("Escape");
await page.waitForTimeout(1000);
// Node search: double-click the canvas.
await tryDo("node search", async () => { await page.mouse.dblclick(640, 450); await page.waitForTimeout(1500); await page.keyboard.type("Seedance"); await page.waitForTimeout(2000); });
await look("node-search");
await tryDo("pick node", async () => { await page.keyboard.press("Enter"); await page.waitForTimeout(2000); });
await look("node-added");
await browser.close();
