// Clash Verge Rev on macOS set up for HaryAI the two ways the network page
// shows: (A) the global extend script (fixtures/haryai-clash.js) and (B)
// three prepend rules added by hand. One marked screenshot per step
// (out/clash/mac/NN-name.png), Chinese interface; the Windows run is
// scripts/clash.mjs. The web view has no DevTools port on macOS, so this
// reads the screen (screen.mjs).
//
//   node scripts/mac/clash.mjs
//
// The workflow serves the made-up subscription (fixtures/clash-sub.yaml) at
// SUB_URL, its nodes all pointing at a local shadowsocks inbound.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { around, button, find, grow, panel, read, shot, sleep, snap } from "./screen.mjs";

const SUB_URL = process.env.SUB_URL ?? "http://127.0.0.1:8000/clash-sub.yaml";
const APP = "/Applications/Clash Verge.app";
const PROC = "clash-verge";
const OUT = "out/clash/mac";
const DATA = join(homedir(), "Library/Application Support/io.github.clash-verge-rev.clash-verge-rev");
const SCRIPT = readFileSync("fixtures/haryai-clash.js", "utf8");
const DEFAULT_SCRIPT = "function main(config, profileName) {\n  return config;\n}\n";
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const osa = (...lines) => execFileSync("osascript", lines.flatMap((l) => ["-e", l])).toString().trim();
const cli = (...args) => execFileSync("cliclick", args);
const rightClick = (x, y) => cli(`rc:${Math.round(x)},${Math.round(y)}`);
const tap = (b, dx = 0, dy = 0) => cli(`c:${Math.round(b.x + b.width / 2 + dx)},${Math.round(b.y + b.height / 2 + dy)}`);
const keys = (combo) => osa(`tell application "System Events" to keystroke "${combo}" using command down`);
const pasteText = (text) => { execFileSync("pbcopy", { input: text }); keys("v"); };
function win() {
  const out = osa(`tell application "System Events" to get {position, size} of window 1 of process "${PROC}"`);
  const [x, y, width, height] = out.split(",").map((v) => Number(v.trim()));
  return { x, y, width, height };
}
async function step(name, fn) {
  try { return await fn(); } catch (e) {
    execFileSync("screencapture", ["-x", `${OUT}/debug-${name}.png`]);
    console.log(`debug ${name}: ${e.message}`);
    throw e;
  }
}
const open = () => { execFileSync("open", [APP]); };
const quit = () => { try { execFileSync("pkill", ["-x", PROC]); } catch {} };

// First start writes verge.yaml in the system's language; the guide's is
// Chinese, so set it and start again (as on Windows).
open();
for (let i = 0; i < 60 && !existsSync(join(DATA, "verge.yaml")); i++) await sleep(1000);
await sleep(5000);
quit();
await sleep(3000);
{
  const f = join(DATA, "verge.yaml");
  const y = readFileSync(f, "utf8");
  writeFileSync(f, /^language:.*$/m.test(y) ? y.replace(/^language:.*$/m, "language: zh") : `${y}\nlanguage: zh\n`);
}
open();
await sleep(8000);
osa(`tell application "System Events" to tell process "${PROC}"`, "set frontmost to true", "set position of window 1 to {40, 40}", "set size of window 1 to {1280, 900}", "end tell");
await sleep(2000);

/** A start-up question about the system service: carry on with the sidecar. */
async function dismiss() {
  const sidecar = await find(/继续使用 Sidecar/, { wait: 1500 }).catch(() => null);
  if (sidecar) { tap(button(sidecar)); await sleep(1500); }
}
async function nav(label) {
  await dismiss();
  const w = win();
  tap(await find(new RegExp(`^${[...label].join("\\s*")}$`), { within: { ...w, width: 240 } }));
  await sleep(2000);
}
/** A region kept inside the app's window. */
function inWin(b) {
  const w = win();
  const x = Math.max(w.x, b.x), y = Math.max(w.y, b.y);
  return { x, y, width: Math.min(w.x + w.width, b.x + b.width) - x, height: Math.min(w.y + w.height, b.y + b.height) - y };
}
/** The card or dialog a line of text sits on (its background, flood-filled). */
const cardOf = (line) => panel({ x: line.x - 8, y: line.y + line.height / 2 });

// The made-up subscription, imported the way an airport's link does it.
await step("import", async () => {
  await dismiss();
  execFileSync("open", [`clash://install-config?name=${encodeURIComponent("示例机场")}&url=${encodeURIComponent(SUB_URL)}`]);
  await sleep(5000);
  await nav("订阅");
  const ok = await find("示例机场", { wait: 20000 }).then(() => true, () => false);
  if (!ok) {
    console.log("deep link not taken; importing through the page");
    tap(await find("订阅文件链接"));
    pasteText(SUB_URL);
    tap(button(await find(/^导入$/)));
  }
  tap(await find(/示例机场|clash-sub/, { wait: 30000 }));
  await sleep(4000);
});

/** The global extend script's card, right-clicked, its editor opened, `text`
 *  pasted (Cmd+A, Cmd+V, as a reader does) and saved. */
async function editGlobalScript(text, marks) {
  await nav("订阅");
  const title = await find("全局扩展脚本");
  const card = cardOf(title);
  rightClick(card.x + 24, card.y + card.height - 16);
  await sleep(1000);
  const editFile = await find(/^编辑文件$/);
  if (marks) shot(file("global-script-menu"), [button(editFile)], inWin(grow(around(card, button(editFile)), 40)));
  tap(editFile);
  const code = await find(/function main/, { wait: 20000 });
  tap(code);
  keys("a");
  pasteText(text);
  await sleep(1500);
  const save = button(await find(/^保存$/, { last: true }));
  if (marks) {
    const dialog = cardOf(await find(/^全局扩展脚本$/));
    shot(file("script-pasted"), [save], grow(dialog, 3));
  }
  tap(save);
  await sleep(4000);
}

await step("script", () => editGlobalScript(SCRIPT, true));
{
  const saved = readFileSync(join(DATA, "profiles", "Script.js"), "utf8");
  if (saved.trim() !== SCRIPT.trim()) throw new Error(`the saved script differs from the fixture:\n${saved}`);
}

await step("group", async () => {
  await nav("代理");
  const w = win();
  // The mode buttons at the top right (OCR may read a bracket before 规则).
  const rule = button(await find(/规则$/, { within: { x: w.x + 250, y: w.y, width: w.width - 250, height: 140 } }), 10, 6);
  tap(rule);
  await sleep(1500);
  tap(await find(/^HaryAI$/));
  await sleep(2000);
  const head = await find(/^HaryAI$/);
  const sg = await find(/新加坡 01/);
  shot(file("haryai-group"), [rule, grow(around(head, sg), 12)], { x: w.x, y: w.y, width: w.width, height: Math.min(w.height, sg.y + 160 - w.y) });
});

// Two connections held open through the app's port: our API (through
// HaryAI's node) and a Volcengine Beijing video host (direct).
// The port the running core listens on (7900 on the macOS runner, not the
// 7897 in the settings).
const MIXED = Number(readFileSync(join(DATA, "clash-verge.yaml"), "utf8").match(/^mixed-port:\s*(\d+)/m)[1]);
const held = ["api.haryai.com:443", "ark-acg-cn-beijing.tos-cn-beijing.volces.com:443"].map((target) => {
  const s = net.connect(MIXED, "127.0.0.1", () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`));
  s.on("error", (e) => console.log(`${target}: ${e.message}`));
  return s;
});
await sleep(4000);
await step("connections", async () => {
  await nav("连接");
  await sleep(2000);
  const w = win();
  const api = await find(/api\.haryai\.com/, { wait: 15000 });
  const volces = await find(/tos-cn-b|ark-acg/);
  // The table starts at the sidebar's edge (200 points in).
  const left = w.x + 206;
  // Both rows marked from the host to the chain; the rule column is the last read.
  const ruleHead = await find(/^规则$/, { within: { x: left, y: w.y, width: w.width, height: Math.min(api.y, volces.y) - w.y } });
  const row = (l) => ({ x: left, y: l.y - 8, width: ruleHead.x - 12 - left, height: l.height + 16 });
  const both = around(row(api), row(volces));
  shot(file("connections"), [both], { x: left - 6, y: w.y + 28, width: w.x + w.width - left + 6, height: both.y + both.height + 140 - w.y - 28 });
});
held.forEach((s) => s.destroy());

// B: by hand, with the script back to the default first.
await step("reset", () => editGlobalScript(DEFAULT_SCRIPT, false));
await step("rules", async () => {
  await nav("订阅");
  const card = cardOf(await find("示例机场"));
  rightClick(card.x + 24, card.y + card.height - 16);
  await sleep(1000);
  const editRules = await find(/^编辑规则$/);
  shot(file("edit-rules-menu"), [button(editRules)], inWin(grow(around(card, button(editRules)), 40)));
  tap(editRules);
  const typeLabel = await find(/^规则类型$/, { wait: 20000 });
  await sleep(1500);
  const dialog = cardOf(typeLabel);
  // The fields sit at the form's right end, on their labels' rows; the form
  // is the dialog's left half (as on Windows).
  const field = (label) => ({ x: dialog.x + dialog.width * 0.3, y: label.y - 12, width: dialog.width * 0.18, height: label.height + 24 });
  const contentLabel = await find(/^规则内容$/);
  const policyLabel = await find(/^代理策略$/);
  const prepend = button(await find(/添加前置规则/));
  const after = await find(/添加后置规则/);

  async function add(domain, policy, mark) {
    tap(field(typeLabel));
    await sleep(500);
    keys("a");
    pasteText("DOMAIN-SUFFIX");
    await sleep(800);
    // The option wraps over two lines; OCR reads its parentheses full-width.
    tap(await find(/匹配域名后缀/, { within: { x: dialog.x, y: typeLabel.y + 28, width: dialog.width * 0.5, height: 400 } }));
    await sleep(500);
    tap(field(contentLabel));
    keys("a");
    pasteText(domain);
    tap(field(policyLabel));
    await sleep(500);
    keys("a");
    pasteText(policy === "DIRECT" ? "DIRECT" : "节点选择");
    await sleep(800);
    tap(await find(policy === "DIRECT" ? /DIRECT/ : /节点选择/, { within: { x: dialog.x, y: policyLabel.y + 28, width: dialog.width * 0.5, height: 400 } }));
    await sleep(800);
    if (mark) {
      // The three fields as one mark and the button at its full width (the
      // form's left half), as on Windows.
      const fields = around(field(typeLabel), field(policyLabel));
      const prependBar = { x: dialog.x + dialog.width * 0.03, y: prepend.y, width: dialog.width * 0.46, height: prepend.height };
      shot(file("rules-form"), [fields, prependBar], { x: dialog.x, y: dialog.y, width: dialog.width * 0.52, height: after.y + after.height + 30 - dialog.y });
    }
    tap(prepend);
    await sleep(1000);
  }
  await add("haryai.com", "🚀 节点选择", true);
  await add("volces.com", "DIRECT");
  await add("tos-ap-southeast-1.volces.com", "🚀 节点选择");
  const listLeft = dialog.x + dialog.width * 0.5;
  const first = await find(/tos-ap-southeast-1/, { within: { ...dialog, x: listLeft, width: dialog.width / 2 } });
  const third = await find(/^haryai\.com$/, { within: { ...dialog, x: listLeft, width: dialog.width / 2 } });
  const save = button(await find(/^保存$/, { last: true }));
  shot(file("rules-added"), [{ x: listLeft, y: first.y - 12, width: dialog.x + dialog.width - listLeft - 30, height: third.y + 70 - first.y }, save], grow(dialog, 3));
  tap(save);
  await sleep(3000);
});

void read; void snap;
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
