// CC Switch on macOS taking HaryAI from the account page's import links, one
// marked screenshot per step (out/ccswitch-mac/<lang>/NN-name.png); the
// Windows run is scripts/ccswitch.mjs. Nothing is generated.
//
//   node scripts/mac/ccswitch.mjs <en|zh>
//
// The workflow has just opened the app the way a download is opened, so
// Gatekeeper asks first. CCSWITCH_LINKS: the account page's import links
// (codex, claude, claude-desktop, and claude-desktop-claude: Claude's own
// models, a direct card). FLOW: route (the default: Codex, Claude Code, then
// Claude Desktop through CC Switch's route), direct (Claude Desktop on the
// Claude card only, switched on import, no route) or stack (the route, then
// the Claude card added in CC Switch's aggregation, so one menu has both).
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { around, button, click, colourAt, find, grow, leftOf, panel, read, shot, sleep, windowOf } from "./screen.mjs";

const lang = process.argv[2] ?? "en";
const links = JSON.parse(process.env.CCSWITCH_LINKS ?? "{}");
// MODEL (workflow input): route Claude Desktop to another model than the
// link's own (the account page's links carry the default model).
if (process.env.MODEL && process.env.MODEL !== "any" && links["claude-desktop"]) {
  const u = new URL(links["claude-desktop"]);
  for (const slot of ["model", "sonnetModel"]) u.searchParams.set(slot, process.env.MODEL);
  links["claude-desktop"] = u.toString();
}
// FLOW reimport: the first import stands for an older link (its Opus slot,
// MiniMax-M4 today, left out), so the second, the account page's own link,
// brings a model the first didn't have.
const firstDesktopLink = (() => {
  if (process.env.FLOW !== "reimport" || !links["claude-desktop"]) return links["claude-desktop"];
  const u = new URL(links["claude-desktop"]);
  u.searchParams.delete("opusModel");
  return u.toString();
})();
const OUT = `out/ccswitch-mac/${lang}`;
mkdirSync(OUT, { recursive: true });
const zh = lang === "zh";
const FLOW = process.env.FLOW || "route";
const T = {
  gotIt: zh ? /知道了|Got it/ : "Got it",
  // The ten-step tour (v4.0.48 on), over the page after the first import.
  tourSkip: zh ? /^(跳过|Skip)$/ : /^Skip$/,
  settings: zh ? /设置|Settings/ : "Settings",
  switchAfter: zh ? "导入后立即切换" : /switch to this provider after import/i,
  title: zh ? "确认导入供应商" : "Confirm Import Provider",
  import: zh ? /^导入$/ : /^Import$/,
  inUse: zh ? "使用中" : "In use",
  // The tab's icon reads as a few characters before its name.
  routing: zh ? /(^|\s)路由$/ : /(^|\s)Routing$/,
  start: zh ? "开始路由" : "Start routing",
  routeTo: zh ? "路由到" : "Route to",
  routed: zh ? "路由中" : "Routing",
  // The tab's icon reads as a character or two stuck to its name.
  stackTab: zh ? /聚合$/ : /Aggregation$/,
  // The whole line: the default provider's heading starts with the same words.
  stackOn: zh ? /^切换到聚合模式$/ : /^Switch to Aggregation$/,
  stackConfirmTitle: zh ? /从「路由」切换到/ : /from\s*["“]?Routing["”]?\s*to/,
  available: zh ? /^可添加/ : /^Available/,
  cancel: zh ? /^取消$/ : /^Cancel$/,
  // The dot between reads as · or •.
  addedOne: zh ? /已添加\W*1/ : /Added\W*1/,
};
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const win = () => windowOf("cc-switch");

// Gatekeeper's question on the first open of a download: Open.
{
  const open = button(await find(/^(Open|打开)$/, { wait: 60000, last: true }));
  const question = await find(/downloaded from the Internet|从互联网下载/);
  shot(file("gatekeeper"), [open], grow(panel(leftOf(question)), 3));
  click(open);
  await sleep(6000);
}

// The welcome note, and the tour if it's up already.
await find(T.gotIt, { wait: 30000 }).then(click).catch(() => {});
await sleep(1000);
await skipTour();
// A bigger window than the default 1000 x 650, so dialogs show whole.
execFileSync("osascript", ["-e", 'tell application "System Events" to tell process "cc-switch"', "-e", "set position of window 1 to {40, 40}", "-e", "set size of window 1 to {1200, 900}", "-e", "end tell"]);
await sleep(1500);

// The interface in the guide's language (it follows the system's; if not,
// Settings, Language).
if (zh && (await find("Settings", { wait: 2000 }).then(() => true, () => false))) {
  click(await find("Settings"));
  await sleep(1500);
  click(await find("English"));
  await sleep(800);
  click(await find(/中文/));
  await sleep(1500);
  click(await find(/返回|Back/));
  await sleep(1500);
}

/** The tour, when it's up: skipped. */
async function skipTour() {
  const skip = await find(T.tourSkip, { wait: 2500 }).catch(() => null);
  if (skip) { click(skip); await sleep(1200); }
}

/** The import dialog for a link: sets "switch after import", imports. */
async function importLink(link, mark, switchAfter = true) {
  execFileSync("open", [link]);
  await find(T.switchAfter, { wait: 30000 });
  await sleep(800);
  // The switch sits at the right end of its label's row, under the button's
  // right edge. Turning it on adds a warning line and the dialog moves, so
  // everything is found again after.
  const locate = async () => {
    const label = await find(T.switchAfter);
    const importButton = button(await find(T.import, { last: true }));
    const toggle = { x: importButton.x + importButton.width - 40, y: label.y + label.height / 2 - 11, width: 34, height: 22 };
    const [r, g] = colourAt(read().file, toggle.x + toggle.width / 2, toggle.y + toggle.height / 2);
    return { importButton, toggle, on: r > 200 && g < 170 };
  };
  let { importButton, toggle, on } = await locate();
  if (on !== switchAfter) {
    click(toggle);
    await sleep(1200);
    ({ importButton, toggle } = await locate());
  }
  if (mark) {
    const title = await find(T.title);
    shot(file(mark), [toggle, importButton], grow(panel(leftOf(title)), 3));
  }
  click(importButton);
  await sleep(3000);
  await skipTour();
}

// The sidebar row: CC Switch 4.0.51 shows a "Routing" badge beside Claude
// Desktop once it routes, and the name is cut to "Claude Des…".
const SIDEBAR_DESKTOP = /^Claude Des/;

/** An app's page, its HaryAI card marked by its status, cut below the card. */
async function appPage(app, name, status) {
  click(await find(app === "Claude Desktop" ? SIDEBAR_DESKTOP : app, { within: { ...win(), width: 200 } }));
  await sleep(2000);
  const url = await find("haryai.com", { within: { ...win(), x: win().x + 200 } });
  const badge = await find(status, { within: { x: url.x, y: url.y - 30, width: 1200, height: 60 } });
  const title = await find("HaryAI", { within: { x: url.x - 10, y: url.y - 40, width: 300, height: 40 } });
  const w = win();
  shot(file(name), [grow(around(title, url, badge), 6)], { x: w.x, y: w.y, width: w.width, height: Math.min(w.height, url.y + url.height + 80 - w.y) });
}

/** What the screen says now, for a flow still being learned: the whole
 *  window shot and every line read, in the run's log. */
function look(name) {
  const w = win();
  const { lines } = read();
  console.log(`--- ${name}:`, lines.filter((l) => l.x >= w.x && l.x < w.x + w.width && l.y >= w.y && l.y < w.y + w.height).map((l) => l.text).join(" / "));
  shot(file(name), [], w);
}

if (FLOW === "direct") {
  // Claude's models only: a direct card, switched on import, no route.
  await importLink(links["claude-desktop-claude"], "claude-desktop-claude-import", true);
  click(await find(SIDEBAR_DESKTOP, { within: { ...win(), width: 200 } }));
  await sleep(2000);
  look("claude-desktop-claude-page");
  console.log(`${n} screenshots in ${OUT}`);
  process.exit(0);
}

if (FLOW === "route" && process.env.MODEL === "any") {
  await importLink(links.codex, "codex-import");
  await appPage("Codex", "codex-in-use", T.inUse);
  await importLink(links.claude);
  await appPage("Claude Code", "claude-code-in-use", T.inUse);
}

// Claude Desktop only through CC Switch's local route (see scripts/ccswitch.mjs).
await importLink(firstDesktopLink, "claude-desktop-import", false);
click(await find(SIDEBAR_DESKTOP, { within: { ...win(), width: 200 } }));
await sleep(1500);
const routingTab = await find(T.routing, { within: { ...win(), height: 140 } });
click(routingTab);
await sleep(1500);
const start = button(await find(T.start));
{
  const w = win();
  shot(file("claude-desktop-routing"), [routingTab, start], { x: w.x, y: w.y, width: w.width, height: Math.min(w.height, start.y + 120 - w.y) });
}
click(start);
const routeTo = await find(T.routeTo, { wait: 15000 });
await sleep(800);
// The dropdown is under its label.
const dropdown = { x: routeTo.x, y: routeTo.y + routeTo.height + 6, width: 420, height: 34 };
click(dropdown);
await sleep(800);
click(await find("HaryAI", { within: { x: dropdown.x, y: dropdown.y, width: 600, height: 300 } }));
await sleep(800);
const confirm = button(await find(T.start, { last: true }));
shot(file("claude-desktop-route-to"), [dropdown, confirm], grow(panel(leftOf(routeTo)), 3));
click(confirm);
await sleep(3000);
// The new routing badge can shift the sidebar while OCR runs.
if (process.env.MODEL !== "any") {
  look("claude-desktop-routed");
} else {
  await appPage("Claude Desktop", "claude-desktop-routed", T.routed);
}

if (FLOW === "reimport") {
  // What a buyer does when a model is added: the import link again, as the
  // guide's first step says (switch off). Then the page as it is (one card
  // or two, which one is routed), each line with its position in the log.
  await importLink(links["claude-desktop"], "reimport-dialog", false);
  click(await find(SIDEBAR_DESKTOP, { within: { ...win(), width: 200 } }));
  await sleep(2000);
  const lines = () => { const w = win(); return read().lines.filter((l) => l.x >= w.x && l.x < w.x + w.width && l.y >= w.y && l.y < w.y + w.height); };
  const dump = (name) => console.log(`--- ${name} lines:\n` + lines().map((l) => `${Math.round(l.x)},${Math.round(l.y)} ${l.text}`).join("\n"));
  look("reimport-page");
  dump("reimport-page");
  const routingTab = await find(T.routing, { within: { ...win(), height: 140 } });
  click(routingTab);
  await sleep(2000);
  look("reimport-routing");
  dump("reimport-routing");
  // Back on the provider list: route to the card that isn't routed yet, by
  // its own "Route here" button, if there is one.
  click(await find(SIDEBAR_DESKTOP, { within: { ...win(), width: 200 } }));
  await sleep(2000);
  const here = await find(zh ? /路由到此/ : /Route here/, { wait: 3000 }).catch(() => null);
  if (here) {
    click(button(here));
    await sleep(3000);
    look("reimport-routed-new");
    dump("reimport-routed-new");
  } else console.log("--- no Route here button");
}

if (FLOW === "stack") {
  // The Claude card beside the routed one, added in CC Switch's aggregation
  // (v4.0.48): the routed card stays the default, the Claude card's models
  // join Claude Desktop's menu.
  await importLink(links["claude-desktop-claude"], "claude-desktop-claude-import", false);
  click(await find(SIDEBAR_DESKTOP, { within: { ...win(), width: 200 } }));
  await sleep(2000);
  const tab = await find(T.stackTab, { within: { ...win(), height: 140 } });
  click(tab);
  await sleep(2000);
  // The Claude card under Available, its + at the row's right end, left of
  // the pencil and the menu.
  const available = await find(T.available);
  const card = await find(/HaryA[Il]\s*C/, { within: { ...win(), y: available.y } });
  const w = win();
  const plus = { x: w.x + w.width - 145, y: card.y + 2, width: 28, height: 28 };
  shot(file("stack-add"), [tab, plus], { x: w.x, y: w.y, width: w.width, height: Math.min(w.height, card.y + 80 - w.y) });
  click(plus);
  await sleep(2000);
  await find(T.addedOne, { wait: 8000 });
  look("stack-added");
  // Switch to aggregation, then its confirmation (the dialog's own button,
  // the last one with that text).
  const on = button(await find(T.stackOn));
  click(on);
  await sleep(1500);
  const title = await find(T.stackConfirmTitle, { wait: 8000 });
  // The dialog's own button, right of its Cancel (the page's button under
  // the dialog has the same words).
  const cancel = await find(T.cancel, { within: { x: title.x, y: title.y, width: 700, height: 500 } });
  const confirm = button(await find(T.stackOn, { within: { x: cancel.x + cancel.width, y: cancel.y - 20, width: 400, height: cancel.height + 40 } }));
  shot(file("stack-switch"), [confirm], grow(panel(leftOf(title)), 3));
  click(confirm);
  await sleep(3000);
  look("claude-desktop-stacked");
}

console.log(`${n} screenshots in ${OUT}`);
