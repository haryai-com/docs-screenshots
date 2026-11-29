// Clash Verge Rev on Windows set up for HaryAI the two ways the network page
// (haryai.com/zh/docs/network) shows: (A) the global extend script
// (fixtures/haryai-clash.js) and (B) three prepend rules added by hand. One
// marked screenshot per step (out/clash/win/NN-name.png), Chinese interface.
//
//   node scripts/clash.mjs <clash-verge.exe>
//
// The workflow serves a made-up airport subscription (fixtures/clash-sub.yaml)
// at SUB_URL, its nodes all pointing at a local shadowsocks inbound, so the
// connections are real without any real node. Nothing is paid for.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import net from "node:net";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { VIEW, shot } from "./mark.mjs";

const [exe] = process.argv.slice(2);
const SUB_URL = process.env.SUB_URL ?? "http://127.0.0.1:8000/clash-sub.yaml";
const OUT = "out/clash/win";
const DATA = join(process.env.APPDATA, "io.github.clash-verge-rev.clash-verge-rev");
// Checked out with CRLF on Windows; the page shows LF.
const SCRIPT = readFileSync("fixtures/haryai-clash.js", "utf8").replace(/\r\n/g, "\n");
const DEFAULT_SCRIPT = "function main(config, profileName) {\n  return config;\n}\n";
const MIXED = 7897;
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Starts the app (or hands it an argument, as Windows does for a link) and
 *  waits for its DevTools port. */
async function start(args = []) {
  spawn(exe, args, { detached: true, stdio: "ignore" }).unref();
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    if (await fetch("http://127.0.0.1:9222/json/version").then((r) => r.ok, () => false)) return;
  }
  throw new Error("Clash Verge's DevTools port never opened");
}
function stop() {
  try { execFileSync("taskkill", ["/IM", "clash-verge.exe", "/F", "/T"], { stdio: "ignore" }); } catch {}
}

// First start writes verge.yaml with the system's language (English on the
// runner); the guide's is Chinese, so set it and start again.
await start();
for (let i = 0; i < 30 && !existsSync(join(DATA, "verge.yaml")); i++) await sleep(1000);
await sleep(3000);
stop();
await sleep(3000);
{
  const f = join(DATA, "verge.yaml");
  const y = readFileSync(f, "utf8");
  writeFileSync(f, /^language:.*$/m.test(y) ? y.replace(/^language:.*$/m, "language: zh") : `${y}\nlanguage: zh\n`);
}
await start();
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const page = browser.contexts()[0].pages().find((p) => !p.url().startsWith("devtools")) ?? browser.contexts()[0].pages()[0];
const wait = (ms = 1000) => page.waitForTimeout(ms);
// The shots' size from the start (mark.mjs sets it before each shot): a menu
// opened before the size changes stays where the old layout put it.
await (await page.context().newCDPSession(page)).send("Emulation.setDeviceMetricsOverride", VIEW);
await wait(5000);
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const dialog = () => page.locator("[role=dialog]").last();

async function debug(name, e) {
  await page.screenshot({ path: `${OUT}/debug-${name}.png` }).catch(() => {});
  const text = await page.evaluate(() => document.body.innerText.slice(0, 3000)).catch(() => "");
  console.log(`debug ${name}: ${e?.message}\n---\n${text}\n---`);
}
async function step(name, fn) {
  try { return await fn(); } catch (e) { await debug(name, e); throw e; }
}

/** A start-up question about the system service: carry on with the sidecar. */
async function dismiss() {
  const sidecar = page.getByRole("button", { name: /继续使用 Sidecar|Sidecar/ });
  if (await sidecar.count()) await sidecar.first().click().catch(() => {});
}
const nav = async (label) => {
  await dismiss();
  await page.getByText(new RegExp(`^${[...label].join("\\s*")}$`)).first().click();
  await wait(1800);
};

// The made-up subscription, imported the way an airport's link does it.
await step("import", async () => {
  await dismiss();
  await start([`clash://install-config?name=${encodeURIComponent("示例机场")}&url=${encodeURIComponent(SUB_URL)}`]);
  await wait(4000);
  await nav("订阅");
  const imported = await page.getByText("示例机场").first().waitFor({ timeout: 20000 }).then(() => true, () => false);
  if (!imported) {
    // The link didn't reach the app: the import box at the top of the page.
    console.log("deep link not taken; importing through the page");
    await page.getByRole("textbox").first().fill(SUB_URL);
    await page.getByRole("button", { name: "导入", exact: true }).first().click();
    await page.getByText(/示例机场|clash-sub/).first().waitFor({ timeout: 30000 });
  }
  // Use it, if the import didn't already.
  await page.getByText(/示例机场|clash-sub/).first().click();
  await wait(4000);
});

/** Replaces what the open editor holds with `text` the way a reader does:
 *  through the clipboard, Ctrl+A, Ctrl+V. */
async function paste(text) {
  execFileSync("powershell", ["-NoProfile", "-Command", "Set-Clipboard -Value ([IO.File]::ReadAllText($env:CLIP))"], { env: { ...process.env, CLIP: writeTemp(text) } });
  await dialog().locator(".monaco-editor").first().click();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Control+V");
  await wait(1200);
}
function writeTemp(text) {
  const f = join(process.env.RUNNER_TEMP ?? ".", "clip.txt");
  writeFileSync(f, text);
  return f;
}
/** The global extend script's card on the profiles page, right-clicked, its
 *  editor opened, `text` pasted and saved. */
async function editGlobalScript(text, marks) {
  await nav("订阅");
  // The card (its title and the Script chip), right-clicked near its left
  // edge so the menu doesn't cover the title.
  // Right-clicked just under the title, so the menu opens below it.
  const card = await page.getByText("全局扩展脚本", { exact: true }).first().boundingBox();
  await page.mouse.click(card.x + 12, card.y + card.height + 24, { button: "right" });
  await wait(800);
  const editFile = page.getByRole("menuitem", { name: "编辑文件" }).first();
  if (marks) await shot(page, file("global-script-menu"), [editFile], { crop: await around(card, editFile) });
  await editFile.click();
  await dialog().locator(".monaco-editor").first().waitFor({ timeout: 20000 });
  await wait(1500);
  await paste(text);
  const save = dialog().getByRole("button", { name: "保存" });
  if (marks) await shot(page, file("script-pasted"), [save], { crop: dialog() });
  await save.click();
  await wait(4000);
}
/** The card around a line of text: its ancestors up to the first that is
 *  card-sized. */
async function cardOf(text) {
  const box = await page.evaluate((text) => {
    const el = [...document.querySelectorAll("body *")].find((e) => e.childElementCount === 0 && e.textContent.trim() === text && e.getBoundingClientRect().width);
    for (let a = el; a; a = a.parentElement) {
      const r = a.getBoundingClientRect();
      if (r.width >= 220 && r.height >= 60) return { x: r.x, y: r.y, width: r.width, height: r.height };
    }
    return null;
  }, text);
  if (!box) throw new Error(`no card holds ${text}`);
  return box;
}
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
async function around(a, b) {
  const box = async (t) => ("width" in t ? t : await t.boundingBox());
  const [p, q] = [await box(a), await box(b)];
  const x = Math.min(p.x, q.x), y = Math.min(p.y, q.y);
  return { x, y, width: Math.max(p.x + p.width, q.x + q.width) - x, height: Math.max(p.y + p.height, q.y + q.height) - y };
}

// A: the script.
await step("script", () => editGlobalScript(SCRIPT, true));
{
  const saved = readFileSync(join(DATA, "profiles", "Script.js"), "utf8").replace(/\r\n/g, "\n");
  if (saved.trim() !== SCRIPT.trim()) throw new Error(`the saved script differs from the fixture:\n${saved}`);
}

await step("group", async () => {
  await nav("代理");
  const rule = page.getByRole("button", { name: "规则", exact: true }).first();
  await rule.click();
  await wait(1500);
  const group = page.getByText("HaryAI", { exact: true }).first();
  await group.click();
  await wait(1500);
  const hk = page.getByText("🇭🇰 香港 01").last();
  const sg = page.getByText("🇸🇬 新加坡 01").last();
  await shot(page, file("haryai-group"), [rule, await around(group, sg)]);
  void hk;
});

// Two connections held open through the app's port, as a tool's would be:
// our API (through HaryAI's node) and a Volcengine Beijing video host (direct).
const held = ["api.haryai.com:443", "ark-acg-cn-beijing.tos-cn-beijing.volces.com:443"].map((target) => {
  const s = net.connect(MIXED, "127.0.0.1", () => s.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`));
  s.on("error", () => {});
  return s;
});
await sleep(4000);
await step("connections", async () => {
  await nav("连接");
  await wait(2000);
  const api = page.getByText("api.haryai.com", { exact: false }).first();
  const volces = page.getByText("tos-cn-beijing.volces.com", { exact: false }).first();
  await api.waitFor({ timeout: 15000 });
  const rowOf = async (l) => l.locator("xpath=ancestor::*[contains(., 'DIRECT') or contains(., 'HaryAI')][1]").first();
  // Cut to the table's first rows, so the arrows stay on it.
  // Each row marked from its host to its chain (the rule column is the
  // last read); cut to the table, below the sidebar.
  const chainEnd = (await page.getByText("规则", { exact: true }).last().boundingBox()).x - 8;
  const mark = async (l) => { const r = await (await rowOf(l)).boundingBox(); return { x: r.x + 4, y: r.y, width: chainEnd - r.x - 4, height: r.height }; };
  const [a, v] = [await mark(api), await mark(volces)];
  const both = { x: a.x, y: Math.min(a.y, v.y), width: a.width, height: Math.max(a.y + a.height, v.y + v.height) - Math.min(a.y, v.y) };
  await shot(page, file("connections"), [both], { crop: { x: a.x + 50, y: 80, width: 1280 - a.x - 50 - 56, height: both.y + both.height + 160 - 80 } });
});
held.forEach((s) => s.destroy());

// B: by hand. The script back to the default first, so only the hand-added
// rules are at work.
await step("reset", () => editGlobalScript(DEFAULT_SCRIPT, false));
await step("rules", async () => {
  await nav("订阅");
  const card = await cardOf("示例机场");
  await page.mouse.click(card.x + 24, card.y + card.height - 16, { button: "right" });
  await wait(800);
  const editRules = page.getByRole("menuitem", { name: "编辑规则" }).first();
  await shot(page, file("edit-rules-menu"), [editRules], { crop: await around(card, editRules) });
  await editRules.click();
  await dialog().getByText("规则类型").waitFor({ timeout: 20000 });
  await wait(1500);
  const combos = dialog().getByRole("combobox");
  const content = dialog().getByRole("textbox").filter({ hasNot: page.locator("[role=combobox]") });
  const prepend = dialog().getByRole("button", { name: "添加前置规则" });

  /** One rule through the form; prepended, so added bottom-up. */
  async function add(domain, policy, mark) {
    await combos.nth(0).click();
    await combos.nth(0).fill("DOMAIN-SUFFIX");
    await page.getByRole("option", { name: /\(DOMAIN-SUFFIX\)/ }).first().click();
    await content.first().fill(domain);
    await combos.nth(1).click();
    await combos.nth(1).fill(policy);
    // DIRECT is listed as "直接连接 (DIRECT)", a group by its own name.
    await page.getByRole("option", { name: policy === "DIRECT" ? /\(DIRECT\)/ : policy, exact: policy !== "DIRECT" }).first().click();
    await wait(600);
    // Cut to the form (the dialog's left half), so the arrows stay off the list.
    const d = await dialog().boundingBox(), c = await combos.nth(0).boundingBox(), after = await dialog().getByRole("button", { name: "添加后置规则" }).boundingBox();
    if (mark) await shot(page, file("rules-form"), [await around(combos.nth(0), combos.nth(1)), prepend], { crop: { x: d.x, y: d.y, width: c.x + c.width + 24 - d.x, height: after.y + after.height + 24 - d.y } });
    await prepend.click();
    await wait(800);
  }
  await add("haryai.com", "🚀 节点选择", true);
  await add("volces.com", "DIRECT");
  await add("tos-ap-southeast-1.volces.com", "🚀 节点选择");
  const save = dialog().getByRole("button", { name: "保存" });
  const first = dialog().getByText("tos-ap-southeast-1.volces.com").first();
  const third = dialog().getByText("haryai.com", { exact: true }).first();
  await shot(page, file("rules-added"), [await around(first, third), save], { crop: dialog() });
  await save.click();
  await wait(3000);
});

await browser.close().catch(() => {});
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);
