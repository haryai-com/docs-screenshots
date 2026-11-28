// CC Switch on Windows taking HaryAI from the account page's import links,
// one marked screenshot per step (out/ccswitch/<lang>/NN-name.png). Nothing is
// generated, so a run costs nothing.
//
//   node scripts/ccswitch.mjs <cc-switch.exe> <en|zh>
//
// CCSWITCH_LINKS: the three import links (codex, claude, claude-desktop) the
// account page makes, for the demo key (a repo secret). A ccswitch:// link
// reaches the running app as a second start with the link as its argument,
// which is what Windows does when the browser opens one.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { shot } from "./mark.mjs";

const [exe, lang = "en"] = process.argv.slice(2);
const links = JSON.parse(process.env.CCSWITCH_LINKS ?? "{}");
if (!exe || !links.codex) throw new Error("usage: CCSWITCH_LINKS=… node scripts/ccswitch.mjs <cc-switch.exe> <en|zh>");
const OUT = `out/ccswitch/${lang}`;
/** What a provider card says when it is the one in use. */
const IN_USE = lang === "zh" ? "使用中" : "In use";
mkdirSync(OUT, { recursive: true });

spawn(exe, [], { detached: true, stdio: "ignore" }).unref();
let version;
for (let i = 0; i < 90 && !version; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  version = await fetch("http://127.0.0.1:9222/json/version").then((r) => r.json()).catch(() => undefined);
}
if (!version) throw new Error("CC Switch's DevTools port never opened");
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const page = browser.contexts()[0].pages()[0];
const wait = (ms = 1000) => page.waitForTimeout(ms);
await wait(4000);
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const dialog = () => page.locator("[role=dialog]").last();

/** The box of the smallest visible element whose text holds every string. */
async function smallest(...parts) {
  const box = await page.evaluate((parts) => {
    let best = null;
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || !parts.every((p) => el.innerText?.includes(p))) continue;
      if (!best || r.width * r.height < best.width * best.height) best = { x: r.x, y: r.y, width: r.width, height: r.height };
    }
    return best;
  }, parts);
  if (!box) throw new Error(`nothing on screen holds ${parts.join(" + ")}`);
  return box;
}

// First start: a welcome note; close it.
if (await dialog().count()) await dialog().getByRole("button").last().click().catch(() => {});
await wait();

// The interface in the guide's language (Settings, Language).
if (lang === "zh") {
  await page.getByRole("button", { name: "Settings" }).first().click();
  await wait(1500);
  await page.getByRole("combobox").first().click();
  await wait(600);
  await page.getByRole("option", { name: /中文/ }).first().click();
  await wait(1500);
  await page.getByRole("button").filter({ hasText: /返回|Back/ }).first().click();
  await wait(1500);
}

/** Opens an import link, sets "switch to it after import", imports. */
async function importLink(link, mark, switchAfter = true) {
  spawn(exe, [link], { detached: true, stdio: "ignore" }).unref();
  await dialog().getByRole("switch").first().waitFor({ timeout: 30000 });
  await wait(800);
  const toggle = dialog().getByRole("switch").first();
  if (((await toggle.getAttribute("aria-checked")) === "true") !== switchAfter) await toggle.click();
  await wait(600);
  const importButton = dialog().getByRole("button").last();
  if (mark) await shot(page, file(mark), [toggle, importButton], { crop: dialog() });
  await importButton.click();
  await wait(3000);
  if (await dialog().isVisible().catch(() => false)) {
    await page.screenshot({ path: `${OUT}/debug-import-${n}.png` });
    const toasts = await page.evaluate(() => [...document.querySelectorAll("[data-sonner-toast],[role=status],[role=alert],li[data-type]")].map((t) => t.innerText).join(" | "));
    throw new Error(`the import dialog stayed open: ${toasts}`);
  }
}

/** The app's page in the sidebar, with HaryAI's card (in use) marked, cut
 *  below the card so the empty page doesn't fill the shot. */
async function appPage(app, name) {
  try {
    await page.getByRole("button", { name: app, exact: true }).first().click({ timeout: 15000 });
    await wait(2000);
    const card = await smallest("HaryAI", "haryai.com", IN_USE);
    await shot(page, file(name), [card], { crop: { x: 0, y: 0, width: 1280, height: Math.min(900, card.y + card.height + 120) } });
  } catch (e) {
    await page.screenshot({ path: `${OUT}/debug-${name}.png` });
    console.log("debug", name, JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("[role=dialog] button, [role=alertdialog] button")].map((b) => b.innerText))), await page.evaluate(() => document.querySelector("[role=dialog],[role=alertdialog]")?.innerText?.slice(0, 600)));
    throw e;
  }
}

// Codex: the import dialog, then the provider in use.
await importLink(links.codex, "codex-import");
await appPage("Codex", "codex-in-use");
// Claude Code and Claude Desktop take theirs the same way.
await importLink(links.claude);
await appPage("Claude Code", "claude-code-in-use");
// Claude Desktop takes HaryAI only through CC Switch's local route (its menu
// wants claude-* names, so CC Switch maps them): switching to it straight
// after import fails silently ("switch Claude Desktop to the routing mode
// first", CC Switch 4.0.44's log). So: import without switching, then the
// Routing tab, Start routing, route to HaryAI.
await importLink(links["claude-desktop"], "claude-desktop-import", false);
await page.getByRole("button", { name: "Claude Desktop", exact: true }).first().click();
await wait(1500);
const routing = page.getByRole("tab", { name: /Routing|路由/ }).or(page.getByRole("button", { name: /^(Routing|路由)$/ })).first();
await routing.click();
await wait(1500);
const start = page.getByRole("button", { name: /开始路由|Start routing/i }).first();
await shot(page, file("claude-desktop-routing"), [routing, start], { crop: { x: 0, y: 0, width: 1280, height: 320 } });
await start.click();
await dialog().waitFor({ timeout: 15000 });
await wait(800);
const routeTo = dialog().getByRole("combobox").first();
await routeTo.click();
await wait(600);
await page.getByRole("option", { name: /HaryAI/ }).first().click();
await wait(600);
const confirmRouting = dialog().getByRole("button").last();
await shot(page, file("claude-desktop-route-to"), [routeTo, confirmRouting], { crop: dialog() });
await confirmRouting.click();
await wait(3000);
await shot(page, file("claude-desktop-routed"), [await smallest("HaryAI", "haryai.com")], { crop: { x: 0, y: 0, width: 1280, height: 400 } });

await browser.close().catch(() => {});
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
