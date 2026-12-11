// BeefTV on Windows, from a fresh install to HaryAI's models in a video node,
// one marked screenshot per step (out/beeftv/NN-name.png, the names the
// site's BEEFTV_SHOTS use). Nothing is generated, so a run costs nothing.
//
//   node scripts/beeftv.mjs <BeefTV.exe>
//
// HARYAI_KEY: a HaryAI key (the repo secret, a demo account in the retail
// group). The WebView2 debugging port is opened by the policy key the
// workflow sets.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { around, shot, view } from "./mark.mjs";

const exe = process.argv[2];
const KEY = process.env.HARYAI_KEY;
if (!exe || !KEY) throw new Error("usage: HARYAI_KEY=… node scripts/beeftv.mjs <BeefTV.exe>");
const OUT = "out/beeftv";
mkdirSync(OUT, { recursive: true });

const app = spawn(exe, [], { detached: true, stdio: "ignore" });
app.unref();
let version;
for (let i = 0; i < 90 && !version; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  version = await fetch("http://127.0.0.1:9222/json/version").then((r) => r.json()).catch(() => undefined);
}
if (!version) throw new Error("BeefTV's DevTools port never opened");
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
// The window's page can come a few seconds after the port opens.
let page;
for (let i = 0; i < 30 && !page; i++) {
  page = browser.contexts()[0]?.pages()[0];
  if (!page) await new Promise((r) => setTimeout(r, 1000));
}
if (!page) throw new Error("BeefTV opened no page");
await page.waitForTimeout(4000);
// The app's start page, to come back out of a canvas (which has no sidebar).
const HOME = page.url();
async function home() {
  await page.goto(HOME);
  await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "稍 后" }).click({ timeout: 3000 }).catch(() => {});
}

let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const wait = (ms = 1000) => page.waitForTimeout(ms);
const dialog = () => page.locator("[role=dialog]").last();
/** A sidebar entry (its link, the whole row). */
const nav = (label) => page.locator("a.app-workspace-nav-link", { has: page.locator(".app-workspace-nav-title", { hasText: new RegExp(`^${label}$`) }) }).first();
/** The sidebar collapses on narrow windows; open it. */
async function sidebar() {
  // When open, its expand button is still in the page but has no size.
  const expand = page.getByRole("button", { name: "展开侧栏" }).first();
  const b = await expand.boundingBox().catch(() => null);
  if (!b || !b.width) return;
  await expand.click();
  await wait(800);
}
/** The element whose text is `text` and whose card (some ancestor) holds `card`. */
async function inCard(text, card, not) {
  const all = page.getByText(text, { exact: true });
  for (let i = 0, c = await all.count(); i < c; i++) {
    const ok = await all.nth(i).evaluate((el, [card, not]) => {
      for (let p = el, k = 0; p && k < 8; p = p.parentElement, k++) if (p.innerText.includes(card) && !(not && p.innerText.includes(not))) return true;
      return false;
    }, [card, not]);
    if (ok) return all.nth(i);
  }
  throw new Error(`no "${text}" in a card with "${card}"`);
}

/** The button around a label, so the box frames the whole button. */
async function btn(loc) {
  const b = loc.locator("xpath=ancestor-or-self::*[self::button or @role='button'][1]");
  return (await b.count()) ? b.first() : loc;
}

// The shots' viewport from the start, so boxes measured before a shot (a
// button that changes when clicked, a menu's extent) stay where they were.
await view(page);

// First start: a guide offers itself; later.
await page.getByRole("button", { name: "稍 后" }).click({ timeout: 8000 }).catch(() => {});
await wait();
await sidebar();

// CHAT_CHECK=look|send: do chat models work in a manual channel on the 接口格式
// BeefTV picks by default? No plugin, so the manual channel is the only one.
// The channel is saved with every model ticked and no format changed; then
// each model in CHAT_MODELS has its 编辑模型使用配置 opened and its 接口格式
// read. send also presses its 生成测试 (BeefTV's own test: one "Reply with
// OK." through the same backend as a text node, recorded in its task list);
// a default that fails is tested once more on OpenAI Chat Completions.
// Out: out/chat/results.json and shots, the key replaced by <key>.
if (process.env.CHAT_CHECK) {
  // "send:<model>,<model>" tests only those models; send1 without the retry.
  const [mode, only] = process.env.CHAT_CHECK.split(":");
  await chatCheck(mode.startsWith("send"), only?.split(","), mode !== "send1");
  await browser.close().catch(() => {});
  try { execFileSync("taskkill", ["/F", "/T", "/PID", String(app.pid)], { stdio: "ignore" }); } catch {}
  process.exit(0);
}

// 1. Plugins, Install.
await nav("插件").click();
await wait(1500);
const install = page.locator("button.collection-header-create").first();
await shot(page, file("install"), [install]);

// 2. The npm package name, Next.
await install.click();
await wait();
await dialog().getByRole("textbox").fill("beeftv-plugin-haryai");
await shot(page, file("package"), [dialog().getByRole("textbox"), dialog().getByRole("button", { name: /下一步/ })], { crop: dialog() });

// 3. The risk checkbox, then Confirm.
await dialog().getByRole("button", { name: /下一步/ }).click();
await dialog().getByText("我了解风险，确认安装").waitFor({ timeout: 60000 });
await dialog().getByText("我了解风险，确认安装").click();
await shot(page, file("confirm"), [dialog().getByText("我了解风险，确认安装"), dialog().getByRole("button", { name: /确认安装/ })], { crop: dialog() });

// 4. Installed: HaryAI's Settings.
await dialog().getByRole("button", { name: /确认安装/ }).click();
await page.getByText("HaryAI", { exact: true }).first().waitFor({ timeout: 120000 });
await wait(1500);
const settings = await btn(await inCard("设置", "HaryAI", "无限星河"));
await shot(page, file("installed"), [settings]);

// 5. The key, Save and sync.
await settings.click();
await wait(1200);
const keyInput = dialog().locator("input").first();
await keyInput.fill(KEY);
const sync = dialog().getByRole("button", { name: /保存并同步模型/ });
await shot(page, file("key"), [keyInput, sync], { crop: dialog() });

// 6. Synced.
await sync.click();
const synced = dialog().getByText(/已同步/);
await synced.waitFor({ timeout: 60000 });
await shot(page, file("synced"), [synced], { crop: dialog() });

// 7. Model configuration: HaryAI's channel, Fetch models (for manual setups
// and model updates). BeefTV 2026-12 moved it under 设置 (bottom of the
// sidebar); each step below leaves its page text and a full shot when its
// anchor is missing, so one run shows what changed.
async function debug(name) {
  const text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").slice(0, 1500);
  console.log(`[${name}] ${text}`);
  await page.screenshot({ path: join(OUT, `debug-${name}.png`) });
}
async function step(name, fn) {
  try { await fn(); } catch (e) { console.log(`step ${name} failed: ${e.message.split("\n")[0]}`); await debug(name).catch(() => {}); }
}
await page.keyboard.press("Escape");
await wait(600);
await step("model-config", async () => {
  await sidebar();
  if (await nav("模型配置").count()) await nav("模型配置").click();
  else {
    // 2.8+: 设置 sits at the sidebar's foot, a button with the same title.
    await page.locator(".app-workspace-nav-title", { hasText: /^设置$/ }).first().click();
    await wait(2000);
    await debug("settings");
    for (const tab of ["模型与渠道", "模型服务", "模型配置", "模型渠道"]) {
      const t = page.getByText(tab, { exact: true }).first();
      if (await t.count()) { await t.click(); await wait(1500); await debug(`settings-${tab}`); break; }
    }
  }
  await wait(1500);
  const fetchModels = await btn(await inCard("拉取模型", "HaryAI", "BeefTV 官方算力"));
  await shot(page, file("model-config"), [fetchModels]);
  // The manual setup's dialog (2.8+), for its steps' wording.
  const add = page.getByText("添加模型服务", { exact: true }).first();
  if (await add.count()) {
    await add.click();
    await wait(1500);
    await debug("add-service");
    await page.keyboard.press("Escape");
    await wait(600);
  }
});

// 8. A video node: its model menu lists HaryAI's models (Seedance, HappyWan).
await page.keyboard.press("Escape");
await wait(600);
let newUi = false;
await step("pick-model", async () => {
  await sidebar();
  if (await nav("首页").count()) {
    await nav("首页").click();
    await wait(1500);
    await page.getByText("视频生成", { exact: true }).first().click();
  } else {
    newUi = true;
    // 2.8+: the home page is the agent; canvases live under 项目.
    await nav("项目").click();
    await wait(2000);
    await debug("projects");
    // The 开始创作 card above "创建新的视频项目" (the sidebar has one too).
    await page.getByText(/^开始创作$/).last().click();
    await wait(4000);
    await debug("project-new");
    // "双击画布 · 自由生成节点": a double-click left of the agent panel.
    await page.mouse.dblclick(420, 420);
    await wait(2000);
    // The 创作节点 menu: 图片 视频 文本 音频.
    await page.getByText("视频", { exact: true }).last().click();
    await wait(2500);
    await debug("video-node");
  }
  await wait(3000);
  await page.getByText(/^(Seedance 2\.5|HappyWan)/).last().click();
  await wait(1000);
  // The whole menu: the nearest box around 默认供应商 that holds the models.
  const menu = page.getByText("默认供应商", { exact: true }).last().locator("xpath=ancestor::*[.//*[normalize-space(text())='Seedance 2.0']][1]");
  await shot(page, file("pick-model"), [menu]);
  await page.keyboard.press("Escape");
  await wait(600);
});

// 9. Seedance 2.5's settings: the draft switch (样片预览). Escape left the
// node unselected; select it again so its panel shows.
await step("draft", async () => {
  const node = await page.getByText(/^视频节点/).first().boundingBox();
  await page.mouse.click(node.x + 200, node.y + 120);
  await wait(800);
  if (newUi) {
    // 2.8+ starts the node on BeefTV's default video model (HappyWan here).
    await page.getByText("HappyWan", { exact: true }).last().click();
    await wait(1000);
    await page.getByText("Seedance 2.5", { exact: true }).last().click();
    await wait(1500);
  }
  const settingsChip = page.getByText(/^\d+P · /).last();
  await settingsChip.click();
  await wait(800);
  const draftRow = page.getByText("样片预览 (480P)", { exact: true }).last();
  await shot(page, file("draft"), [draftRow]);
  await page.keyboard.press("Escape");
  await wait(600);
});

// Getting new models, two ways that must not be mixed up (2.8+ only):
// a manual channel (10-12) and the plugin (13-16). Fixed numbers, so a
// failed step above doesn't shift them.
const named = (nn, name) => `${OUT}/${nn}-${name}.png`;
async function openChannels() {
  await home();
  await sidebar();
  await page.locator(".app-workspace-nav-title", { hasText: /^设置$/ }).first().click();
  await wait(1500);
  await page.getByText("模型与渠道", { exact: true }).first().click();
  await wait(1500);
}
const MANUAL = "HaryAI 手动添加";
// The video model whose 接口格式 the guide shows being set.
const SEEDANCE = "doubao-seedance-2-5-260628";
if (newUi) {
  // 10. A manual channel: 添加模型服务 → 第三方模型服务, address and key, 读取模型.
  await step("manual-connect", async () => {
    await openChannels();
    await page.getByText("添加模型服务", { exact: true }).first().click();
    await wait(1500);
    await dialog().getByText("第三方模型服务", { exact: true }).first().click();
    await wait(800);
    const inputs = dialog().locator("input");
    await inputs.nth(0).fill("https://api.haryai.com/v1");
    await inputs.nth(1).fill(KEY);
    await inputs.nth(2).fill(MANUAL);
    const read = dialog().getByRole("button", { name: /读取模型/ });
    await shot(page, named("10", "manual-connect"), [inputs.nth(0), inputs.nth(1), read], { crop: dialog() });
    await read.click();
    await wait(5000);
    await debug("manual-models");
    // 11. Step 2 lists the models read, none ticked: 全选当前, then (after
    // the formats) 保存并使用. Shot before the click, which turns the
    // button into 取消当前 and shifts the row.
    const allText = dialog().getByText("全选当前", { exact: true }).first();
    const save = await btn(dialog().getByText("保存并使用", { exact: true }).last());
    await shot(page, named("11", "manual-models"), [allText, save], { crop: dialog() });
    await allText.click();
    await wait(800);
    // 17-19. Where a model's 接口格式 is set (one video model, Seedance 2.5):
    // 高级模型设置与测试 under the list opens a row per model; its 配置使用
    // opens 编辑模型使用配置, whose 基本信息 tab has 接口格式 (one line and
    // 更改 once chosen, the list of formats when not).
    await step("format", async () => {
      const service = dialog();
      const adv = await btn(service.getByText("高级模型设置与测试", { exact: true }).first());
      await adv.click();
      await wait(1500);
      // The row is a div with the display name and, in a span, the id.
      const row = service.locator("div.bg-surface-active").filter({ has: page.getByText(SEEDANCE, { exact: true }) }).first();
      await row.scrollIntoViewIfNeeded();
      await wait(500);
      const configure = row.getByRole("button", { name: /配置使用/ });
      // 高级模型设置与测试 too when it is still in view above the row.
      const [a, d] = [await adv.boundingBox(), await service.boundingBox()];
      const marks = a && a.y > d.y + 40 ? [adv, configure] : [configure];
      await shot(page, named("17", "format-open"), marks, { crop: service });
      await configure.click();
      await wait(1500);
      const editor = dialog();
      console.log(`[format-editor] ${(await editor.innerText()).replace(/\s+/g, " ").slice(0, 1500)}`);
      const change = editor.getByRole("button", { name: /^更\s*改$/ });
      const label = editor.getByText("接口格式", { exact: true }).first();
      if (await change.count()) {
        await shot(page, named("18", "format-change"), [await around(label, change)], { crop: editor });
        await change.click();
        await wait(1200);
      } else await shot(page, named("18", "format-change"), [label], { crop: editor });
      const search = editor.getByRole("textbox", { name: "搜索接口格式" });
      await search.fill("Volcengine Ark Seedance");
      await wait(1200);
      const option = editor.locator("label.choice-browser-option", { hasText: "Volcengine Ark Seedance" }).first();
      await option.click();
      await wait(1200);
      console.log(`[format-picked] ${(await editor.innerText()).replace(/\s+/g, " ").slice(0, 1500)}`);
      const done = editor.getByRole("button", { name: /^完\s*成$/ });
      await shot(page, named("19", "format-pick"), [search, option, done], { crop: editor });
      await done.click();
      await wait(1000);
    });
    await save.click();
    await wait(2500);
    await debug("manual-saved");
  });
  // 12. The manual channel's 拉取模型: this is how a manual setup gets new
  // models. What it opens, and where 接口格式 is (编辑), go to debug shots.
  await step("manual-fetch", async () => {
    const fetchModels = await btn(await inCard("拉取模型", MANUAL, "BeefTV 官方算力"));
    await shot(page, named("12", "manual-fetch"), [fetchModels]);
    await fetchModels.click();
    await wait(4000);
    await debug("manual-fetched");
    await page.keyboard.press("Escape");
    await wait(800);
    // A third-party channel's 编辑 opens the same dialog at 选择模型, with
    // 高级模型设置与测试 under the list: new models get their 接口格式 there.
    if (!(await page.getByText("模型与渠道", { exact: true }).count())) await openChannels();
    const edit = await btn(await inCard(/^编\s*辑$/, MANUAL, "BeefTV 官方算力"));
    await edit.click();
    await wait(2000);
    console.log(`[manual-edit] ${(await dialog().innerText()).replace(/\s+/g, " ").slice(0, 1500)}`);
    await page.keyboard.press("Escape");
    await wait(800);
  });
  // 13-15. The plugin: an older version installed, its card offers the
  // update; then the key again and 保存并同步模型.
  await step("plugin-update", async () => {
    const versions = JSON.parse(execFileSync("npm", ["view", "beeftv-plugin-haryai", "versions", "--json"], { shell: true }).toString());
    const older = versions.at(-2);
    await home();
    await sidebar();
    await nav("插件").click();
    await wait(1500);
    const remove = await btn(await inCard("卸载", "HaryAI", "无限星河"));
    await remove.click();
    await wait(1000);
    await debug("uninstall");
    const ok = page.getByRole("button", { name: /确认|卸载|确定/ }).last();
    if (await ok.count()) await ok.click();
    await wait(2500);
    await page.locator("button.collection-header-create").first().click();
    await wait();
    await dialog().getByRole("textbox").fill(`beeftv-plugin-haryai@${older}`);
    await dialog().getByRole("button", { name: /下一步/ }).click();
    await dialog().getByText("我了解风险，确认安装").waitFor({ timeout: 60000 });
    await dialog().getByText("我了解风险，确认安装").click();
    await dialog().getByRole("button", { name: /确认安装/ }).click();
    await page.getByText("HaryAI", { exact: true }).first().waitFor({ timeout: 120000 });
    await wait(2000);
    // BeefTV checks npm for a newer version; the refresh button at the top
    // right makes it check now.
    if (!(await page.getByText(/^更新到/).count())) {
      await page.locator("button.collection-header-create").first().locator("xpath=preceding-sibling::button[1]").click().catch(() => {});
      await wait(5000);
    }
    await debug("plugin-old");
    const mine = await btn(await inCard(/^更新到/, "HaryAI", "插件市场"));
    await shot(page, named("13", "plugin-update"), [mine]);
    await mine.click();
    await wait(1500);
    // 14. The update's own risk checkbox, then 确认更新.
    await dialog().getByRole("checkbox").first().check({ force: true }).catch(() => dialog().getByText("我了解风险，确认更新").click());
    await wait(500);
    const confirm = dialog().getByRole("button", { name: /确认更新/ });
    await shot(page, named("14", "plugin-confirm"), [dialog().getByText("我了解风险，确认更新"), confirm], { crop: dialog() });
    await confirm.click();
    await wait(6000);
    await debug("plugin-updated");
    // 15. Settings: the key again, then 保存并同步模型.
    const settings = await btn(await inCard("设置", "HaryAI", "无限星河"));
    await settings.click();
    await wait(1200);
    const keyInput = dialog().locator("input").first();
    await keyInput.fill(KEY);
    const sync = dialog().getByRole("button", { name: /保存并同步模型/ });
    await shot(page, named("15", "plugin-resync"), [keyInput, sync], { crop: dialog() });
    await sync.click();
    const synced = dialog().getByText(/已同步/);
    await synced.waitFor({ timeout: 60000 });
    await shot(page, named("16", "plugin-synced"), [synced], { crop: dialog() });
  });
}

// 2.8+ has its own set beside the old one: out/beeftv/new/.
if (newUi) {
  mkdirSync(`${OUT}/new`, { recursive: true });
  for (const f of readdirSync(OUT).filter((f) => /^\d+-.+\.png$/.test(f))) renameSync(`${OUT}/${f}`, `${OUT}/new/${f}`);
}

await browser.close().catch(() => {});
try { execFileSync("taskkill", ["/F", "/T", "/PID", String(app.pid)], { stdio: "ignore" }); } catch {}
console.log(`${n} screenshots in ${OUT}`);
process.exit(0);

async function chatCheck(send, only, retry = true) {
  const DIR = "out/chat";
  mkdirSync(DIR, { recursive: true });
  const MODELS = only || ["claude-haiku-5-5", "gpt-6-luna", "deepseek-flash", "MiniMax-M4"];
  const CHANNEL = "HaryAI 手动添加";
  const hide = (s) => String(s).split(KEY).join("<key>");
  const results = { send, models: {} };
  const save = () => writeFileSync(`${DIR}/results.json`, hide(JSON.stringify(results, null, 2)));
  const text = async (loc) => hide((await loc.innerText()).replace(/\s+/g, " "));
  // BeefTV's backend, from the page's own calls (for its task list).
  let api;
  page.on("request", async (request) => {
    const url = request.url();
    const m = url.match(/^(https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/[^?]*?)?\/api)\/(.+)$/) || url.match(/^(https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)\/(tasks|resources|plugins|channels)(?:[/?]|$)/);
    if (!m || api) return;
    api = { base: m[1], headers: await request.allHeaders().catch(() => request.headers()) };
  });
  results.version = (await page.evaluate(() => document.body.innerText)).match(/v\d+\.\d+\.\d+/)?.[0];

  // The manual channel, every model ticked, saved as BeefTV set it.
  await openChannels();
  await page.getByText("添加模型服务", { exact: true }).first().click();
  await wait(1500);
  await dialog().getByText("第三方模型服务", { exact: true }).first().click();
  await wait(800);
  const inputs = dialog().locator("input");
  await inputs.nth(0).fill("https://api.haryai.com/v1");
  await inputs.nth(1).fill(KEY);
  await inputs.nth(2).fill(CHANNEL);
  await dialog().getByRole("button", { name: /读取模型/ }).click();
  await dialog().getByText("全选当前", { exact: true }).first().waitFor({ timeout: 30000 });
  await dialog().getByText("全选当前", { exact: true }).first().click();
  await wait(800);
  await (await btn(dialog().getByText("保存并使用", { exact: true }).last())).click();
  await wait(3000);
  const card = page.locator("div", { hasText: CHANNEL }).filter({ hasText: "对话请求地址" }).last();
  results.channelCard = await text(card).catch((e) => `unread: ${e.message.split("\n")[0]}`);
  await page.screenshot({ path: `${DIR}/01-saved.png` });

  // Its 编辑, 高级模型设置与测试: a row per model, 配置使用 opens the editor.
  await (await btn(await inCard(/^编\s*辑$/, CHANNEL, "BeefTV 官方算力"))).click();
  await wait(2000);
  await (await btn(dialog().getByText("高级模型设置与测试", { exact: true }).first())).click();
  await wait(1500);
  let k = 1;
  for (const model of MODELS) {
    const r = (results.models[model] = {});
    try {
      const row = dialog().locator("div.bg-surface-active").filter({ has: page.getByText(model, { exact: true }) }).first();
      await row.scrollIntoViewIfNeeded();
      r.row = await text(row);
      await row.getByRole("button", { name: /配置使用/ }).click();
      await wait(1500);
      const editor = dialog();
      const read = async () => (await text(editor)).match(/接口格式 (.+?) 更 ?改/)?.[1];
      r.defaultFormat = await read();
      r.editor = (await text(editor)).slice(0, 1200);
      await shot(page, `${DIR}/${String(++k).padStart(2, "0")}-${model}-default.png`, [editor.getByText("接口格式", { exact: true }).first()], { crop: editor });
      const test = editor.getByRole("button", { name: /生成测试/ });
      r.testEnabled = await test.isEnabled();
      if (send) {
        // One test: Popconfirm 开始生成, then the button's loading ends and
        // the editor's Alert holds the result.
        const runTest = async (name) => {
          await test.click();
          await page.getByRole("button", { name: /开始生成/ }).last().click();
          await test.locator("xpath=self::*[contains(@class,'ant-btn-loading')]").waitFor({ timeout: 8000 }).catch(() => {});
          await page.waitForFunction((el) => !el.className.includes("ant-btn-loading"), await test.elementHandle(), { timeout: 180000 });
          await wait(1000);
          const alert = editor.locator(".ant-alert").first();
          const out = { ok: (await alert.getAttribute("class").catch(() => "")).includes("success"), detail: await text(alert).catch(() => "") };
          await shot(page, `${DIR}/${String(++k).padStart(2, "0")}-${model}-${name}.png`, [alert], { crop: editor });
          return out;
        };
        r.test = await runTest("test");
        if (!r.test.ok && retry) {
          // Once more on OpenAI Chat Completions (更改, search, pick).
          await editor.getByRole("button", { name: /^更\s*改$/ }).click();
          await wait(1200);
          await editor.getByRole("textbox", { name: "搜索接口格式" }).fill("OpenAI Chat Completions");
          await wait(1200);
          await editor.locator("label.choice-browser-option", { hasText: "OpenAI Chat Completions" }).first().click();
          await wait(1200);
          r.retryFormat = await read();
          r.retry = await runTest("chat-completions");
        }
      }
      save();
      await editor.getByRole("button", { name: /^完\s*成$/ }).click();
      await wait(1000);
    } catch (e) {
      r.error = e.message.split("\n")[0];
      await page.screenshot({ path: `${DIR}/fail-${model}.png` }).catch(() => {});
      await page.keyboard.press("Escape");
      await wait(800);
    }
  }

  // BeefTV's own task records: each test's reply or error.
  if (send && api) {
    const tasks = await page.evaluate(async ({ base, headers }) => {
      const h = { ...headers };
      for (const key of Object.keys(h)) if (/^(content-type|content-length|host|origin|referer|sec-|accept-encoding|connection)/i.test(key)) delete h[key];
      const res = await fetch(`${base}/tasks?limit=20`, { headers: h, credentials: "include" });
      return res.text();
    }, api).catch((e) => `unread: ${e.message}`);
    let json; try { json = JSON.parse(tasks); } catch { json = tasks; }
    results.tasks = json?.data ?? json;
  }
  save();
  console.log(hide(JSON.stringify(results.models, null, 1)).slice(0, 6000));
}
