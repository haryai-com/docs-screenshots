// Spike: a fresh ComfyUI (with --enable-manager) in Chrome; screenshot the
// start, the Manager, a search for the HaryAI pack, and dump the buttons and
// dialogs seen at each step (out/comfyui-probe/).
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const OUT = "out/comfyui-probe";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 });
page.setDefaultTimeout(15000);
page.on("console", (m) => { if (m.type() === "error") console.log("console:", m.text().slice(0, 200)); });
let n = 0;
async function look(name) {
  const f = `${OUT}/${String(++n).padStart(2, "0")}-${name}`;
  await page.screenshot({ path: `${f}.png` }).catch((e) => console.log("shot", e.message));
  const info = await page.evaluate(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const t = (e) => (e.innerText || e.getAttribute("aria-label") || e.title || "").trim().replace(/\s+/g, " ").slice(0, 80);
    return {
      buttons: [...document.querySelectorAll("button,[role=button],a,[role=menuitem],[role=tab]")].filter(vis).map((e) => `${e.tagName.toLowerCase()}.${(e.className || "").toString().split(" ").slice(0, 3).join(".")} | ${t(e)}`),
      dialogs: [...document.querySelectorAll("[role=dialog],.p-dialog")].filter(vis).map((e) => t(e).slice(0, 400)),
      inputs: [...document.querySelectorAll("input,textarea")].filter(vis).map((e) => `${e.type} ${e.placeholder || ""} ${e.getAttribute("aria-label") || ""}`),
    };
  });
  writeFileSync(`${f}.json`, JSON.stringify(info, null, 1));
  console.log(`== ${name}: ${info.buttons.length} buttons, dialogs: ${info.dialogs.map((d) => d.slice(0, 60)).join(" / ")}`);
}
const tryDo = async (what, fn) => { try { await fn(); console.log("ok:", what); } catch (e) { console.log("FAIL:", what, e.message.split("\n")[0]); } };

await page.goto("http://127.0.0.1:8188/");
await page.waitForTimeout(8000);
await look("start");
// Close any first-run dialog (templates browser etc.).
await tryDo("escape", async () => { await page.keyboard.press("Escape"); await page.waitForTimeout(1500); });
await look("after-escape");
// The Manager: a top-bar button or the menu.
for (const label of [/^Manager$/i, /Manager/i, /Extensions/i, /Node Manager/i, /Custom Nodes/i]) {
  const b = page.getByRole("button", { name: label }).first();
  if (await b.count()) { await tryDo(`click button ${label}`, () => b.click()); break; }
}
await page.waitForTimeout(3000);
await look("manager");
await tryDo("search seedance", async () => {
  const box = page.locator("input[type=text],input:not([type]),input[type=search]").filter({ visible: true }).first();
  await box.fill("seedance");
  await page.waitForTimeout(4000);
});
await look("search");
await tryDo("search HaryAI", async () => {
  const box = page.locator("input[type=text],input:not([type]),input[type=search]").filter({ visible: true }).first();
  await box.fill("HaryAI");
  await page.waitForTimeout(4000);
});
await look("search-haryai");
// Anything that says git URL.
await tryDo("git url text", async () => console.log("git url:", await page.getByText(/git url/i).count()));
writeFileSync(`${OUT}/settings.json`, JSON.stringify(await page.evaluate(() => fetch("/api/settings").then((r) => r.json())).catch(() => null), null, 1));
await browser.close();
