// CC Switch on Windows taking HaryAI from the account page's import links,
// one marked screenshot per step (out/ccswitch/<lang>/NN-name.png). Nothing is
// generated, so a run costs nothing.
//
//   node scripts/ccswitch.mjs <cc-switch.exe> <en|zh>
//
// CCSWITCH_LINKS: the import links (codex, claude, claude-desktop, and
// claude-desktop-claude: Claude's models, a direct card) the account page
// makes, for the demo key (a repo secret). FLOW: route (the default: Codex,
// Claude Code, then Claude Desktop through CC Switch's route), direct (Claude
// Desktop on the Claude card only, switched on import, no route) or stack (the
// route, then the Claude card added in CC Switch's aggregation). A ccswitch:// link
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
const FLOW = process.env.FLOW || "route";
// FLOW reimport: the first Claude Desktop import stands for an older link
// (its Opus slot, MiniMax-M4 today, left out), so the second, the account
// page's own link, brings a model the first didn't have.
const firstDesktopLink = (() => {
  if (FLOW !== "reimport") return links["claude-desktop"];
  const u = new URL(links["claude-desktop"]);
  u.searchParams.delete("opusModel");
  return u.toString();
})();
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
// The window's page can show up a moment after the port opens.
let page;
for (let i = 0; i < 60 && !page; i++) {
  page = browser.contexts().flatMap((c) => c.pages())[0];
  if (!page) await new Promise((r) => setTimeout(r, 1000));
}
if (!page) throw new Error("CC Switch's page never showed");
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

// First start: a welcome note; close it. (skipTour is defined below; the
// tour can be up from the start too.)
if (await dialog().count()) await dialog().getByRole("button").last().click().catch(() => {});
await wait();
await page.getByRole("button", { name: /^(Skip|跳过)$/ }).first().click({ timeout: 3000 }).catch(() => {});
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

/** CC Switch 4.0.48's ten-step tour, up after the first import: skipped. */
async function skipTour() {
  const skip = page.getByRole("button", { name: /^(Skip|跳过)$/ }).first();
  if (await skip.isVisible().catch(() => false)) { await skip.click(); await wait(1000); }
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
  await skipTour();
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

if (FLOW === "direct") {
  // Claude's models only: a direct card, switched on import, no route.
  await importLink(links["claude-desktop-claude"], "claude-desktop-claude-direct", true);
  await browser.close().catch(() => {});
  console.log(`${n} screenshots in ${OUT}`);
  process.exit(0);
}

if (FLOW === "codex-model") {
  // How a buyer moves Codex to another model (2026-12-11): the Codex desktop
  // app's picker never lists a custom provider's models, so Codex runs on
  // config.toml's `model`. Import, then the HaryAI card's Edit, its form read
  // (every label and field), the Default Model set to MODEL, Save; the
  // workflow then prints config.toml and Codex sends its one message.
  const MODEL = process.env.MODEL || "deepseek-v4-pro";
  const text = () => page.evaluate(() => document.querySelector("main")?.innerText ?? document.body.innerText);
  const fields = () => page.evaluate(() => [...document.querySelectorAll("[role=dialog] input, [role=dialog] textarea, [role=dialog] [role=combobox]")]
    .filter((e) => e.getBoundingClientRect().width)
    .map((e) => {
      const id = e.id && document.querySelector(`label[for="${CSS.escape(e.id)}"]`)?.innerText;
      const near = e.closest("div")?.parentElement?.querySelector("label")?.innerText;
      return `${e.tagName.toLowerCase()} [${id || near || e.getAttribute("aria-label") || e.placeholder || "?"}] = ${JSON.stringify((e.value ?? e.innerText ?? "").slice(0, 400))}`;
    }));
  await importLink(links.codex, "codex-import");
  await appPage("Codex", "codex-in-use");
  console.log("--- codex page:\n" + (await text()));
  console.log("--- buttons:", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("main button")].filter((b) => b.getBoundingClientRect().width).map((b) => b.innerText.trim() || b.getAttribute("aria-label") || b.title).filter(Boolean))));
  // The card's Edit: a pencil button (aria-label or title Edit), else Edit in
  // its More actions menu.
  const pencil = page.locator('main button[aria-label="Edit"], main button[title="Edit"], main button[aria-label="编辑"], main button[title="编辑"]').first();
  if (await pencil.count()) await pencil.click();
  else {
    await page.getByRole("button", { name: /^(More actions for HaryAI|HaryAI 的更多操作)$/ }).first().click();
    await wait(1000);
    console.log("--- card menu:", await page.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].map((e) => e.innerText.trim()).join(" | ")));
    await page.getByRole("menuitem", { name: /^(Edit|编辑)$/ }).first().click();
  }
  await dialog().waitFor({ timeout: 15000 });
  await wait(2000);
  await page.screenshot({ path: file("codex-edit"), fullPage: true });
  console.log("--- edit dialog:\n" + (await dialog().innerText()));
  console.log("--- fields:\n" + (await fields()).join("\n"));
  // The Default Model field: the input after its label.
  const label = dialog().getByText(/^(Default Model|默认模型)$/).first();
  const input = label.locator("xpath=following::input[1]");
  await input.scrollIntoViewIfNeeded();
  await shot(page, file("codex-edit-model"), [input], { crop: dialog() }).catch(() => {});
  await input.fill(MODEL);
  await wait(1000);
  console.log("--- fields after setting the model:\n" + (await fields()).join("\n"));
  await page.screenshot({ path: file("codex-edit-model-set"), fullPage: true });
  const save = dialog().getByRole("button", { name: /^(Save|保存)$/ }).last();
  await shot(page, file("codex-edit-save"), [save], { crop: dialog() }).catch(() => {});
  await save.click();
  await wait(3000);
  if (await dialog().isVisible().catch(() => false)) { console.log("--- dialog after save:", await dialog().innerText()); await page.screenshot({ path: file("codex-after-save-dialog") }); }
  console.log("--- toasts:", await page.evaluate(() => [...document.querySelectorAll("[data-sonner-toast],li[data-type]")].map((t) => t.innerText).join(" | ")));
  await page.screenshot({ path: file("codex-saved") });
  await browser.close().catch(() => {});
  console.log(`${n} screenshots in ${OUT}`);
  process.exit(0);
}

if (FLOW === "route") {
  // Codex: the import dialog, then the provider in use.
  await importLink(links.codex, "codex-import");
  await appPage("Codex", "codex-in-use");
  // Claude Code and Claude Desktop take theirs the same way.
  await importLink(links.claude);
  await appPage("Claude Code", "claude-code-in-use");
}
// Claude Desktop takes HaryAI only through CC Switch's local route (its menu
// wants claude-* names, so CC Switch maps them): switching to it straight
// after import fails silently ("switch Claude Desktop to the routing mode
// first", CC Switch 4.0.44's log). So: import without switching, then the
// Routing tab, Start routing, route to HaryAI.
await importLink(firstDesktopLink, "claude-desktop-import", false);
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

if (FLOW === "reimport") {
  // What a buyer does when a model is added: the import link again, as the
  // guide's first step says (switch off). Then the page as it is (how many
  // HaryAI cards, which one is routed), Route here on the new card, and
  // Delete on the old one.
  const text = () => page.evaluate(() => document.querySelector("main")?.innerText ?? document.body.innerText);
  await importLink(links["claude-desktop"], "reimport-dialog", false);
  await page.getByRole("button", { name: "Claude Desktop", exact: true }).first().click();
  await wait(2000);
  await page.screenshot({ path: file("reimport-page") });
  console.log("--- reimport-page:\n" + (await text()));
  console.log("--- buttons:", JSON.stringify(await page.evaluate(() => [...document.querySelectorAll("main button")].filter((b) => b.getBoundingClientRect().width).map((b) => b.innerText.trim() || b.getAttribute("aria-label") || b.title).filter(Boolean))));
  // Two HaryAI cards after the second import (CC Switch 4.0.52, 2026-12-10):
  // the old one routed, the new one offering Route here (the Official card
  // offers it too, so the last one is the new card's).
  const here = page.getByRole("button", { name: /Route here|路由到此/ });
  console.log("--- Route here buttons:", await here.count());
  await here.last().click({ force: true });
  await wait(3000);
  if (await dialog().isVisible().catch(() => false)) { console.log("--- dialog:", await dialog().innerText()); await page.screenshot({ path: file("reimport-route-dialog") }); await dialog().getByRole("button").last().click(); await wait(3000); }
  await page.screenshot({ path: file("reimport-routed-new") });
  console.log("--- reimport-routed-new:\n" + (await text()));
  // The old card's menu: what it offers (Delete?), then Delete on it.
  const more = page.getByRole("button", { name: /More actions for HaryAI|HaryAI 的更多操作/ });
  await more.first().click();
  await wait(1200);
  console.log("--- old card menu:", await page.evaluate(() => [...document.querySelectorAll("[role=menu] [role=menuitem],[role=menuitem]")].map((e) => e.innerText.trim()).join(" | ")));
  await page.screenshot({ path: file("reimport-old-menu") });
  const del = page.getByRole("menuitem", { name: /Delete|删除/ }).first();
  if (await del.count()) {
    await del.click();
    await wait(1500);
    if (await dialog().isVisible().catch(() => false)) { console.log("--- delete dialog:", await dialog().innerText()); await page.screenshot({ path: file("reimport-delete-dialog") }); await dialog().getByRole("button").last().click(); await wait(3000); }
    await page.screenshot({ path: file("reimport-after-delete") });
    console.log("--- reimport-after-delete:\n" + (await text()));
  }
}

if (FLOW === "stack" || FLOW === "stack-reimport") {
  // The Claude card beside the routed one, added in CC Switch's aggregation:
  // the Aggregation tab, + on HaryAI Claude under Available, Switch to
  // Aggregation, then the dialog's own Switch to Aggregation.
  await importLink(links["claude-desktop-claude"], "claude-desktop-claude-import", false);
  await page.getByRole("button", { name: "Claude Desktop", exact: true }).first().click();
  await wait(1500);
  const tab = page.getByRole("tab", { name: /Aggregation|聚合/ }).or(page.getByRole("button", { name: /^(Aggregation|聚合)$/ })).first();
  await tab.click();
  await wait(2000);
  // The Claude card (its name, not the default HaryAI card) and its first
  // button: the +.
  const plus = await page.evaluate(() => {
    let card = null;
    for (const el of document.querySelectorAll("body *")) {
      const t = el.innerText ?? "";
      // The whole row: its name, its site (a button too) and the + / pencil /
      // menu buttons at its right end.
      if (!t.includes("HaryAI Claude") || !t.includes("haryai.com") || el.querySelectorAll("button").length < 3 || t.includes("Claude Desktop Official")) continue;
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      if (!card || r.width * r.height < card.r.width * card.r.height) card = { el, r };
    }
    // The + among the card's buttons at its right end (+, pencil, menu): the
    // one drawing a plus icon, else the leftmost of the last three (the
    // card's link to its site is a button too).
    const buttons = [...(card?.el.querySelectorAll("button") ?? [])].filter((x) => x.getBoundingClientRect().width);
    const plus = buttons.find((x) => /plus/i.test(x.innerHTML) && !/circle/i.test(x.className)) ?? buttons.sort((a, b) => a.getBoundingClientRect().x - b.getBoundingClientRect().x).slice(-3)[0];
    const b = plus?.getBoundingClientRect();
    return b ? { x: b.x, y: b.y, width: b.width, height: b.height } : null;
  });
  if (!plus) { await page.screenshot({ path: `${OUT}/debug-stack.png` }); throw new Error("no + on the Claude card"); }
  await shot(page, file("claude-desktop-stack-add"), [tab, plus], { crop: { x: 0, y: 0, width: 1280, height: Math.min(900, plus.y + plus.height + 80) } });
  await page.mouse.click(plus.x + plus.width / 2, plus.y + plus.height / 2);
  await wait(2000);
  // Added · 1 now, or the + missed.
  if (!(await page.getByText(/(Added|已添加)\s*·\s*1/).first().isVisible().catch(() => false))) {
    await page.screenshot({ path: `${OUT}/debug-stack-added.png` });
    throw new Error("the Claude card wasn't added to the aggregation");
  }
  const on = page.getByRole("button", { name: /^(Switch to Aggregation|切换到聚合模式)$/ }).first();
  await on.click();
  await dialog().waitFor({ timeout: 15000 });
  await wait(800);
  const confirmStack = dialog().getByRole("button").last();
  await shot(page, file("claude-desktop-stack-switch"), [confirmStack], { crop: dialog() });
  await confirmStack.click();
  await wait(3000);
  await page.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-claude-desktop-stacked.png` });
}

if (FLOW === "stack-reimport") {
  // The guide's recommended setup (route plus the Claude card in
  // aggregation), then the Claude Desktop link imported again: what the
  // Aggregation tab and the provider list show, every button with its label.
  const text = () => page.evaluate(() => document.querySelector("main")?.innerText ?? document.body.innerText);
  const buttons = () => page.evaluate(() => [...document.querySelectorAll("main button")].filter((b) => b.getBoundingClientRect().width).map((b) => b.innerText.trim() || b.getAttribute("aria-label") || b.title).filter(Boolean));
  await importLink(links["claude-desktop"], "stack-reimport-dialog", false);
  await page.getByRole("button", { name: "Claude Desktop", exact: true }).first().click();
  await wait(2000);
  await page.screenshot({ path: file("stack-reimport-page") });
  console.log("--- stack-reimport-page:\n" + (await text()));
  console.log("--- buttons:", JSON.stringify(await buttons()));
  // CC Switch 4.0.52 (2026-12-10): the page opens on Aggregation, the old
  // HaryAI card stays the default, the new one sits under Available
  // ("Needs routing", Add). Make the new card the default provider, then
  // delete the old one.
  // Set as default is in the card's More actions menu (cc-switch
  // providers/presentation.ts); the new card is the HaryAI under Available,
  // the last one.
  const moreHaryAI = () => page.getByRole("button", { name: /^(More actions for HaryAI|HaryAI 的更多操作)$/ }).last();
  await moreHaryAI().click();
  await wait(1200);
  console.log("--- new card menu:", await page.evaluate(() => [...document.querySelectorAll("[role=menuitem]")].map((e) => e.innerText.trim()).join(" | ")));
  await page.screenshot({ path: file("stack-reimport-new-menu") });
  await page.getByRole("menuitem", { name: /Set as default|设为默认/ }).first().click();
  await wait(2500);
  if (await dialog().isVisible().catch(() => false)) { console.log("--- dialog:", await dialog().innerText()); await page.screenshot({ path: file("stack-reimport-default-dialog") }); await dialog().getByRole("button").last().click(); await wait(3000); }
  console.log("--- toasts:", await page.evaluate(() => [...document.querySelectorAll("[data-sonner-toast],li[data-type]")].map((t) => t.innerText).join(" | ")));
  await page.screenshot({ path: file("stack-reimport-new-default") });
  console.log("--- stack-reimport-new-default:\n" + (await text()));
  // The old HaryAI card: the last "More actions for HaryAI" (not HaryAI Claude).
  await page.getByRole("button", { name: /^(More actions for HaryAI|HaryAI 的更多操作)$/ }).last().click();
  await wait(1200);
  const del = page.getByRole("menuitem", { name: /Delete|删除/ }).first();
  if (await del.count()) {
    await del.click();
    await wait(1500);
    if (await dialog().isVisible().catch(() => false)) { console.log("--- delete dialog:", await dialog().innerText()); await dialog().getByRole("button").last().click(); await wait(3000); }
  }
  await page.screenshot({ path: file("stack-reimport-after-delete") });
  console.log("--- stack-reimport-after-delete:\n" + (await text()));
}

await browser.close().catch(() => {});
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
