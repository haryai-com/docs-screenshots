// DeepSeek Harness (dsh web) with HaryAI's plugin, one marked screenshot per
// step of /docs/deepseek-harness (out/dsh/<lang>/NN-name.png): the plugin
// added by name (installed by the workflow before dsh starts, so the dialog
// is shot, not used), the key pasted on the HaryAI card the plugin brings to
// Settings → Models, where Fetch available models picks up new chat models
// (Customized settings), a HaryAI model picked under the message box. Harness
// follows the browser's language.
//
//   HARYAI_KEY=… node scripts/dsh.mjs <url printed by dsh web> <en|zh>
//
// One short message checks the key works (a fraction of a cent on
// deepseek-flash; the zh run also asks claude-haiku-5-5, out/dsh/zh/claude.txt).
// GENERATE=1 also makes the showcase clip (below).
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { around, shot, VIEW } from "./mark.mjs";

const [URL, lang = "en"] = process.argv.slice(2);
const KEY = process.env.HARYAI_KEY;
if (!URL || !KEY) throw new Error("usage: HARYAI_KEY=… node scripts/dsh.mjs <url> en|zh");
const OUT = `out/dsh/${lang}`;
// The chat models on sale (the site's models.json): what the plugin's
// HaryAI provider lists.
const CHAT_MODELS = (await (await fetch("https://haryai.com/models.json")).json()).models.filter((m) => m.kind === "chat");
const CHAT_NAMES = CHAT_MODELS.map((m) => m.name);
// The check runs on the cheapest: deepseek-flash, by the name the menu shows.
const PICK = CHAT_MODELS.find((m) => m.id === "deepseek-flash").name;
const CLAUDE = CHAT_MODELS.find((m) => m.id === "claude-haiku-5-5")?.name ?? "Claude Haiku";
mkdirSync(OUT, { recursive: true });
// Harness's own labels in each language.
const UI = lang === "zh"
  ? { close: /^关闭$/, open: /^打开$/, workspace: /选择工作区/, cont: /^继续$/, more: /^更多$/, settings: /^设置$/, models: /^模型/, addProvider: /添加模型提供商/, custom: /自定义模型 API/, id: "Provider ID", name: "显示名称", address: "API 地址", key: "API 密钥", fetch: /获取可用模型/, customized: /自定义设置/, update: /更新列表/, create: /创建提供商/, plugins: /^插件$/, addPlugin: /^添加插件$/, send: /发送消息/, install: /^安装$/, enableNow: /^立即启用$/, edit: /^编辑$/, save: /^保存$/, ok: "只回复一个词：OK", make: "用 Seedance 2.0 mini 做一个 4 秒 480p 的视频：雨里一只纸船在水面上漂，镜头贴着水面。" }
  : { close: /^Close$/, open: /^Open$/, workspace: /Select workspace|Choose workspace/i, cont: /^Continue$/, more: /^More$/, settings: /^Settings$/, models: /^Models?\b/, addProvider: /Add model provider/i, custom: /Custom model API/i, id: "Provider ID", name: "Display name", address: "Base URL", key: "API key", fetch: /Fetch available models/i, customized: /Customized settings/i, update: /Update list/i, create: /Create provider/i, plugins: /^Plugins$/, addPlugin: /^Add plugin$/i, send: /Send message/i, install: /^Install$/, enableNow: /^Enable now$/, edit: /^Edit$/, save: /^(Save|Apply)$/, ok: "Reply with the single word OK.", make: "Make a 4 second 480p video with Seedance 2.0 mini: a paper boat drifting on water in the rain, camera low on the water." };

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
  const closeDialogs = async () => {
    for (const re of [UI.cont, UI.close, UI.cont]) {
      const b = page.getByRole("dialog").getByRole("button", { name: re }).first();
      if (await b.isVisible().catch(() => false)) { await b.click(); await wait(800); }
    }
  };
  await closeDialogs();

  // 1. Plugins → Add plugin → the package name → Install.
  await button(UI.plugins).first().click();
  await wait(2000);
  const addPlugin = button(UI.addPlugin).first();
  await shot(page, file("plugins"), [addPlugin]);
  await addPlugin.click();
  await wait(2000);
  await dump("add-plugin");
  const addDialog = page.getByRole("dialog").last();
  const pkg = addDialog.locator("input").first();
  await pkg.fill("dsh-haryai");
  await wait(600);
  const install = addDialog.getByRole("button", { name: UI.install }).last();
  await shot(page, file("add-plugin"), [await around(pkg, install)], { crop: addDialog });
  if (process.env.INSTALL_IN_UI === "1") {
    // From npm through the dialog, as a buyer does; then whatever confirm
    // follows, until HaryAI is listed as installed.
    await install.click();
    // The dialog turns into "Installed" with Enable now (about a minute: pnpm from npm).
    await page.getByRole("dialog").last().getByRole("button", { name: UI.enableNow }).first().waitFor({ timeout: 180000 });
    await wait(3000);
    await dump("installed");
    // Installed from the dialog, a plugin starts switched off: Enable now.
    const enable = page.getByRole("dialog").last().getByRole("button", { name: UI.enableNow }).first();
    await shot(page, file("enable"), [enable]);
    await enable.click();
    await wait(5000);
    await dump("enabled");
  } else {
    await page.keyboard.press("Escape");
    await wait(1000);
  }

  // 2. Settings → Models: Edit on the HaryAI card, the key, Save.
  await page.goto(URL);
  await wait(3000);
  await closeDialogs();
  const mores = await page.getByText(UI.more).all();
  const ys = await Promise.all(mores.map(async (m) => (await m.boundingBox())?.y ?? -1));
  await mores[ys.indexOf(Math.max(...ys))].click();
  await wait(800);
  await button(UI.settings).first().click();
  await wait(1200);
  await button(UI.models).first().click();
  await wait(2000);
  await dump("models");
  // A fresh install opens DeepSeek's card; HaryAI's Edit is the one visible.
  const edit = page.locator("button:visible").filter({ hasText: UI.edit }).first();
  await shot(page, file("models"), [edit]);
  await edit.click({ force: true });
  await wait(1500);
  await dump("edit");
  const key = page.locator("input[type=password]:visible").last();
  await key.fill(KEY);
  await wait(500);
  const save = page.locator("button:visible").filter({ hasText: UI.save }).last();
  await key.evaluate((el, v) => { el.value = v; }, masked).catch(() => {});
  await shot(page, file("key"), [key, save]);
  await key.fill(KEY);
  await save.click({ force: true });
  await wait(3000);
  await dump("saved");

  // New chat models: Edit on HaryAI again, Customized settings, Fetch
  // available models (asks api.haryai.com/v1/models with the saved key, free).
  // The picker it opens is kept for the record (debug-picker, picker.txt),
  // then closed without Update list.
  // After Save the DeepSeek card has an Edit too: HaryAI's is the last.
  await page.locator("button:visible").filter({ hasText: UI.edit }).last().click({ force: true });
  await wait(1500);
  const customized = page.locator("summary:visible").filter({ hasText: UI.customized }).last();
  await customized.click();
  await wait(1200);
  const fetchModels = page.locator("button:visible").filter({ hasText: UI.fetch }).last();
  await fetchModels.scrollIntoViewIfNeeded();
  await wait(800);
  const summaryBox = await customized.boundingBox();
  const summaryShown = summaryBox && summaryBox.y >= 0 && summaryBox.y + summaryBox.height <= VIEW.height;
  // The saved key shows its first and last characters: the same mask as the key shot.
  await page.evaluate(([head, tail, m]) => {
    for (const el of document.querySelectorAll("input")) {
      for (const attr of ["value", "placeholder"]) {
        const v = el[attr] ?? "";
        if (v && (v.startsWith(head) || v.endsWith(tail))) el[attr] = m;
      }
    }
  }, [KEY.slice(0, 5), KEY.slice(-4), masked]);
  await shot(page, file("fetch-models"), summaryShown ? [customized, fetchModels] : [fetchModels]);
  await fetchModels.click({ force: true });
  await page.getByRole("button", { name: UI.update }).first().waitFor({ timeout: 30000 }).catch(() => {});
  await wait(1500);
  await dump("picker");
  await page.screenshot({ path: `${OUT}/debug-picker.png` });
  for (let i = 0; i < 3 && (await page.getByRole("dialog").first().isVisible().catch(() => false)); i++) {
    await page.keyboard.press("Escape");
    await wait(1000);
  }

  await page.keyboard.press("Escape");
  await wait(1200);

  // A fresh install has no workspace: the folder picker, opened at home.
  const ws = button(UI.workspace).first();
  if (await ws.isVisible().catch(() => false)) {
    await ws.click();
    await wait(1200);
    await page.getByRole("dialog").getByRole("button", { name: UI.open }).last().click();
    await wait(1500);
  }

  // 3. The model menu under the message box: HaryAI's models.
  const modelButton = page.locator("button").filter({ hasText: new RegExp(`${CHAT_NAMES.join("|")}|DeepSeek|MiniMax|Claude|选择模型|Select model`) }).last();
  // Inside a session the menu nests the models under a "Model" row.
  const openMenu = async () => {
    await modelButton.click();
    await wait(1500);
    const row = page.getByRole("menuitem", { name: UI.models }).first();
    if (await row.isVisible().catch(() => false)) { await row.hover(); await row.click().catch(() => {}); await wait(1200); }
  };
  await openMenu();
  await dump("menu");
  const items = page.getByRole("menuitemradio");
  // The box spans the HaryAI models the menu shows (the plugin may list
  // fewer than the site sells).
  const shown = [];
  for (const name of CHAT_NAMES) if (await items.filter({ hasText: name }).count()) shown.push(name);
  await shot(page, file("pick"), [await around(items.filter({ hasText: shown[0] }).first(), items.filter({ hasText: shown.at(-1) }).first())]);
  const pickModel = async (name) => { await page.getByRole("menuitemradio").filter({ hasText: name }).first().click(); await wait(1000); };
  await pickModel(PICK);

  // The key works: one word back, on the cheapest model.
  const box = page.locator("textarea, [contenteditable=true]").first();
  const ask = async (text) => {
    const before = (await page.locator("main").innerText().catch(() => "")).length;
    await box.click();
    await page.keyboard.type(text);
    await button(UI.send).first().click();
    await wait(30000);
    return (await page.locator("main").innerText().catch(() => "")).slice(before - 50);
  };
  writeFileSync(`${OUT}/flash.txt`, await ask(UI.ok));
  await dump("answered");
  // zh, CLAUDE_CHECK=1: Claude through the same provider (openai-completions),
  // when the plugin lists it again (left out since 12-06: agent requests failed).
  if (lang === "zh" && process.env.CLAUDE_CHECK === "1") {
    await openMenu();
    await pickModel(CLAUDE);
    writeFileSync(`${OUT}/claude.txt`, await ask(UI.ok));
    await page.screenshot({ path: `${OUT}/claude.png` });
  }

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
