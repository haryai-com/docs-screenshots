// DeepSeek Harness (dsh web) with HaryAI, one marked screenshot per step of
// /docs/deepseek-harness (out/dsh/<lang>/NN-name.png): HaryAI added as a
// custom model API (Settings → Models), its models fetched and saved, picked
// under the message box; then the HaryAI plugin (installed by the workflow
// before dsh starts) answering one request through the key the provider
// saved. Harness follows the browser's language.
//
//   HARYAI_KEY=… node scripts/dsh.mjs <url printed by dsh web> <en|zh>
//
// Fetching the models is free; the one message asks which models make
// videos, which the plugin answers from the model list (a fraction of a cent
// on deepseek-flash); nothing is generated.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { around, shot, VIEW } from "./mark.mjs";

const [URL, lang = "en"] = process.argv.slice(2);
const KEY = process.env.HARYAI_KEY;
if (!URL || !KEY) throw new Error("usage: HARYAI_KEY=… node scripts/dsh.mjs <url> en|zh");
// The address the guide gives (haryai lib/gateway-public.ts + /v1).
const GATEWAY = "https://api.haryai.com/v1";
const OUT = `out/dsh/${lang}`;
// The chat models on sale (the site's models.json): the only ones a chat
// provider should list; the key's list also has video and image models.
const CHAT_MODELS = (await (await fetch("https://haryai.com/models.json")).json()).models.filter((m) => m.kind === "chat");
const CHAT = CHAT_MODELS.map((m) => m.id);
// The one message runs on the cheapest: deepseek-flash, by the name the menu shows.
const PICK = CHAT_MODELS.find((m) => m.id === "deepseek-flash").name;
mkdirSync(OUT, { recursive: true });
// Harness's own labels in each language.
const UI = lang === "zh"
  ? { close: /^关闭$/, open: /^打开$/, workspace: /选择工作区/, cont: /^继续$/, more: /^更多$/, settings: /^设置$/, models: /^模型$/, addProvider: /添加模型提供商/, custom: /自定义模型 API/, id: "Provider ID", name: "显示名称", address: "API 地址", key: "API 密钥", fetch: /获取可用模型/, update: /更新列表/, create: /创建提供商/, plugins: /^插件$/, addPlugin: /^添加插件$/, send: /发送消息/, install: /^安装$/, ask: "HaryAI 有哪些能生成视频的模型？", make: "用 Seedance 2.0 mini 做一个 4 秒 480p 的视频：雨里一只纸船在水面上漂，镜头贴着水面。" }
  : { close: /^Close$/, open: /^Open$/, workspace: /Select workspace|Choose workspace/i, cont: /^Continue$/, more: /^More$/, settings: /^Settings$/, models: /^Models$/, addProvider: /Add model provider/i, custom: /Custom model API/i, id: "Provider ID", name: "Display name", address: "Base URL", key: "API key", fetch: /Fetch available models/i, update: /Update list/i, create: /Create provider/i, plugins: /^Plugins$/, addPlugin: /^Add plugin$/i, send: /Send message/i, install: /^Install$/, ask: "Which HaryAI models can make videos?", make: "Make a 4 second 480p video with Seedance 2.0 mini: a paper boat drifting on water in the rain, camera low on the water." };

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });
const context = await browser.newContext({ viewport: { width: VIEW.width, height: VIEW.height }, deviceScaleFactor: 2, locale: lang === "zh" ? "zh-CN" : "en-US" });
const page = await context.newPage();
page.setDefaultTimeout(20000);
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const wait = (ms = 1000) => page.waitForTimeout(ms);
// What's on screen, for when a label moved (written next to the shots).
const dump = async (name) => {
  const items = await page.evaluate(() => [...document.querySelectorAll("button, a, [role=button], [role=tab], [role=menuitem], [role=option], [role=checkbox], input, select, textarea, label, [role=dialog] h2, [role=dialog] h3")]
    .filter((e) => e.offsetParent !== null)
    .map((e) => `${e.tagName.toLowerCase()} ${e.getAttribute("role") ?? ""} ${e.getAttribute("type") ?? ""} | ${(e.innerText || e.getAttribute("aria-label") || e.getAttribute("placeholder") || e.value || "").trim().slice(0, 80)}`));
  writeFileSync(`${OUT}/${name}.txt`, `${page.url()}\n${items.join("\n")}\n`);
};
const button = (re) => page.getByRole("button", { name: re }).or(page.getByRole("tab", { name: re })).or(page.getByRole("menuitem", { name: re }));
const field = (label) => page.getByLabel(label).or(page.getByPlaceholder(label)).first();
const masked = `${KEY.slice(0, 3)}${"•".repeat(24)}`;

try {
  await page.goto(URL);
  await wait(3000);
  // A fresh install greets with "sign in or add an API key" (and the
  // preview notice once): closed, as a buyer adding HaryAI would.
  for (const re of [UI.cont, UI.close, UI.cont]) {
    const b = page.getByRole("dialog").getByRole("button", { name: re }).first();
    if (await b.isVisible().catch(() => false)) { await b.click(); await wait(800); }
  }

  // Settings → Models → Add model provider.
  // Two "More" buttons: settings sit under the sidebar's bottom one.
  const mores = await page.getByText(UI.more).all();
  const ys = await Promise.all(mores.map(async (m) => (await m.boundingBox())?.y ?? -1));
  await mores[ys.indexOf(Math.max(...ys))].click();
  await wait(800);
  await button(UI.settings).first().click();
  await wait(1200);
  await button(UI.models).first().click();
  await wait(1500);
  const dialog = page.getByRole("dialog").last();
  const add = button(UI.addProvider).first();
  await shot(page, file("models"), [button(UI.models).first(), add]);
  await add.click();
  await wait(1200);

  // Custom model API: id, name, address, key (protocol stays OpenAI Chat Completions).
  await button(UI.custom).first().click();
  await wait(1000);
  // The new provider's card (a fresh install also shows DeepSeek's open,
  // with its own key and URL fields).
  const card = page.getByLabel(UI.id, { exact: true }).first().locator("xpath=ancestor::div[.//select and .//input[@type='password']][1]");
  const inCard = (label) => card.getByLabel(label, { exact: true }).first();
  const id = inCard(UI.id), name = inCard(UI.name), address = inCard(UI.address), key = inCard(UI.key);
  await id.fill("haryai");
  await name.fill("HaryAI");
  await address.fill(GATEWAY);
  await key.fill(KEY);
  await wait(600);
  await dump("form");
  const protocol = card.locator("select").filter({ hasText: "OpenAI Chat Completions" }).first();
  await address.scrollIntoViewIfNeeded();
  const keyType = await key.getAttribute("type");
  if (keyType !== "password") await key.evaluate((el, v) => { el.value = v; }, masked);
  await shot(page, file("fill"), [await around(id, address), protocol, key]);
  if (keyType !== "password") await key.fill(KEY);

  // Fetch the models, tick them all, update the list.
  const fetchModels = card.getByRole("button", { name: UI.fetch }).first();
  await fetchModels.scrollIntoViewIfNeeded();
  await fetchModels.click();
  await wait(4000);
  await dump("fetched");
  const picker = page.getByRole("dialog").last();
  // Tick the chat models only.
  for (const box of await picker.getByRole("checkbox").all()) {
    const label = (await box.evaluate((el) => (el.closest("label") ?? el.parentElement)?.innerText ?? "")).trim();
    if (CHAT.includes(label) !== (await box.isChecked())) await box.click();
  }
  await wait(800);
  const update = button(UI.update).first();
  await shot(page, file("fetch"), [update], { crop: picker });
  await update.click();
  await wait(1500);

  // Create.
  const create = card.getByRole("button", { name: UI.create }).first();
  await create.scrollIntoViewIfNeeded();
  if (keyType !== "password") await key.evaluate((el, v) => { el.value = v; }, masked);
  await shot(page, file("create"), [create]);
  await create.click();
  await wait(3000);
  await dump("created");
  await page.keyboard.press("Escape");
  await wait(1200);

  // A fresh install has no workspace: the folder picker, opened at home.
  const ws = button(UI.workspace).first();
  if (await ws.isVisible().catch(() => false)) {
    await ws.click();
    await wait(1200);
    await dump("workspace-menu");
    await page.getByRole("dialog").getByRole("button", { name: UI.open }).last().click();
    await wait(1500);
  }

  // The model menu under the message box: HaryAI's models.
  await dump("composer");
  const modelButton = page.locator("button").filter({ hasText: new RegExp(`${CHAT.join("|")}|DeepSeek|MiniMax|选择模型|Select model`) }).last();
  await modelButton.click();
  await wait(1500);
  await dump("menu");
  const items = page.getByRole("menuitemradio");
  const ours = items.filter({ hasText: PICK }).first();
  await shot(page, file("pick"), [await around(items.first(), items.last())]);
  await ours.click();
  await wait(1000);

  // Plugins → Add plugin (shot only: the workflow installed it).
  await button(UI.plugins).first().click();
  await wait(2000);
  const addPlugin = button(UI.addPlugin).first();
  await shot(page, file("plugins"), [addPlugin]);
  await addPlugin.click();
  await wait(2000);
  await dump("add-plugin");
  // The package name typed, Install marked (not clicked: the workflow
  // installed it already).
  const addDialog = page.getByRole("dialog").last();
  const pkg = addDialog.locator("input").first();
  await pkg.fill("dsh-haryai");
  await wait(600);
  // One box from the name to Install: two arrows would start at one spot.
  await shot(page, file("add-plugin"), [await around(pkg, addDialog.getByRole("button", { name: UI.install }).last())], { crop: addDialog });
  await page.keyboard.press("Escape");
  await wait(1000);

  // One message: the plugin answers with the key the provider saved.
  await page.goto(URL);
  await wait(3000);
  for (const re of [UI.cont, UI.close]) {
    const b = page.getByRole("dialog").getByRole("button", { name: re }).first();
    if (await b.isVisible().catch(() => false)) { await b.click(); await wait(800); }
  }
  await dump("before-ask");

  const box = page.locator("textarea, [contenteditable=true]").first();
  await box.click();
  await page.keyboard.type(UI.ask);
  await button(UI.send).first().click();
  await page.waitForTimeout(45000);
  await dump("answer");
  await shot(page, file("answer"), []);

  // GENERATE=1: one real clip, the cheapest (Seedance 2.0 mini, 4 s, 480p,
  // about $0.05), for the guide's showcase. Waits for the saved file.
  if (process.env.GENERATE === "1") {
    await box.click();
    await page.keyboard.type(UI.make);
    await button(UI.send).first().click();
    const deadline = Date.now() + 8 * 60_000;
    while (Date.now() < deadline && !/\.mp4/.test(await page.locator("main").innerText().catch(() => ""))) await wait(5000);
    await wait(5000);
    await dump("made");
    await shot(page, file("made"), []);
  }
} catch (e) {
  await dump("failed").catch(() => {});
  await page.screenshot({ path: `${OUT}/failed.png` }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}
