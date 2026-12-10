// WorkBuddy (China edition) with HaryAI, one marked screenshot per step of
// /docs/workbuddy (out/workbuddy/<lang>/NN-name.png): a custom model in the
// model menu, then the HaryAI plugin from Skills → Plugins.
//
// WorkBuddy signs in with WeChat or a phone number, so it can't run from a
// fresh install on its own: run the `explore` workflow with app=workbuddy,
// sign in through the tunnel (the login link is in the app's clipboard after
// "Copy Login Link"), switch the app's language, then
//
//   HARYAI_KEY=… node scripts/workbuddy.mjs <tunnel url> en|zh
//
// It sends one short question to the model (a fraction of a cent).
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { around, shot } from "./mark.mjs";

const [url, lang = "en"] = process.argv.slice(2);
const KEY = process.env.HARYAI_KEY;
if (!url || !KEY) throw new Error("usage: HARYAI_KEY=… node scripts/workbuddy.mjs <cdp url> en|zh");
const MODEL = "deepseek-v4-pro";
const T = {
  en: {
    configure: "Configure custom models", addModel: "Add Model", provider: "Provider", custom: "Custom",
    endpoint: "https://api.example.com/v1/chat/completions", key: "Enter your API key", name: /Enter the model parameter/,
    reasoning: "Reasoning", save: "Save", cancel: "Cancel", customModels: "Custom models", newTask: "New Task",
    ask: "In one sentence: which model are you?", skills: "Experts · Skills · Connectors", skillsTab: "Skills",
    plugins: "Plugins", addMarketplace: "Add Marketplace", install: "Install", installed: "Installed", del: "Delete", source: "owner/repo or https://...", submit: "Submit", models: "Models",
  },
  zh: {
    configure: "配置自定义模型", addModel: "添加模型", provider: "供应商", custom: "自定义",
    endpoint: "https://api.example.com/v1/chat/completions", key: "输入你的 API Key", name: /输入模型参数值/,
    reasoning: "思考模式", save: "保存", cancel: "取消", customModels: "自定义模型", newTask: "新建任务",
    ask: "用一句话回答：你是哪个模型？", skills: "专家·技能·连接器", skillsTab: "技能",
    plugins: "套件", addMarketplace: "添加市场", install: "安装", installed: "已安装", del: "删除", source: "owner/repo 或 https://...", submit: "提交", models: "模型",
  },
};
const t = T[lang];
const OUT = `out/workbuddy/${lang}`;
mkdirSync(OUT, { recursive: true });
let n = 0;
const file = (name) => { console.log(name); return `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`; };

const v = await (await fetch(url + "/json/version")).json();
const b = await chromium.connectOverCDP(v.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]+/, url.replace(/^https/, "wss")));
const ctx = b.contexts()[0];
const all = () => ctx.pages();
const main = all().find((p) => p.url().includes("wbSeedToken"));
const settings = () => all().find((p) => p.url().includes("windowKind=settings"));
await main.bringToFront();

// The model menu: its own entry opens the settings at Models.
async function openPicker() {
  await main.keyboard.press("Escape");
  await main.getByText(t.newTask, { exact: true }).click();
  await main.waitForTimeout(1200);
  await main.locator(".cr-model-selector__trigger").click();
  await main.waitForTimeout(1200);
}
// A model left from an earlier run goes first, so the menu shows none:
// Configure custom models opens the settings with the Add Model dialog.
async function openAdd() {
  await openPicker();
  const configure = main.getByText(t.configure, { exact: true });
  await configure.scrollIntoViewIfNeeded();
  return configure;
}
await (await openAdd()).click();
await main.waitForTimeout(2500);
let s = settings();
const row = s.locator(".models-settings-panel__row", { has: s.locator(".models-settings-panel__row-name", { hasText: new RegExp(`^${MODEL}$`) }) });
if (await row.count()) {
  await s.getByRole("button", { name: t.cancel }).click();
  await s.waitForTimeout(800);
  while (await row.count()) {
    await row.first().hover(); // its buttons show on hover
    await row.first().locator(".models-settings-panel__actions button").last().click();
    await s.waitForTimeout(800);
    const ok = s.getByRole("button", { name: /^(Delete|Confirm|OK|删除|确定|确认|确认删除)$/ });
    if (await ok.count()) await ok.last().click();
    await s.waitForTimeout(1200);
  }
}
await s.close();
await main.bringToFront();
const configure = await openAdd();
await shot(main, file("model-menu"), [configure]);
await configure.click();
await main.waitForTimeout(2500);
s = settings();
await s.bringToFront();
const dlg = s.locator(".models-settings-panel__label", { hasText: t.provider }).locator("xpath=ancestor::*[.//button[normalize-space()=\"" + t.save + "\"]][1]");
// 5.12 put an Auxiliary Task Model select on the page behind the dialog:
// the provider is the dialog's first select.
await s.locator(".wb-modal button.wb-select[role=combobox]").first().click();
await s.waitForTimeout(800);
const customOpt = s.getByText(t.custom, { exact: true }).last();
await customOpt.scrollIntoViewIfNeeded();
await shot(s, file("provider"), [customOpt]);
await customOpt.click();
await s.waitForTimeout(1000);
await s.getByPlaceholder(t.endpoint).fill("https://api.haryai.com/v1/chat/completions");
await s.getByPlaceholder(t.key).fill(KEY);
await s.getByPlaceholder(t.name).fill(MODEL);
const reasoning = s.getByText(t.reasoning, { exact: true });
await reasoning.click();
await reasoning.scrollIntoViewIfNeeded();
await s.waitForTimeout(500);
const save = dlg.getByRole("button", { name: t.save });
await shot(s, file("fill"), [await around(s.getByPlaceholder(t.endpoint), s.getByPlaceholder(t.name)), reasoning, save], { crop: dlg });
await save.click();
await s.waitForTimeout(2000);
await s.keyboard.press("Escape");

// Pick it and ask.
await main.bringToFront();
await openPicker();
const mine = main.getByText(MODEL, { exact: true }).last();
await mine.scrollIntoViewIfNeeded();
await shot(main, file("pick"), [mine]);
await mine.click();
await main.waitForTimeout(800);
await main.locator("[contenteditable=true]").first().click();
await main.keyboard.type(t.ask);
await main.keyboard.press("Enter");
await main.waitForTimeout(25000);
// The reply carries the model that wrote it.
await shot(main, file("answer"), [main.getByText(MODEL, { exact: true }).first()]);

// The plugin: Skills → Plugins → + → haryai-com/plugins → install.
await main.getByText(t.skills).click();
await main.waitForTimeout(2000);
await main.getByText(t.skillsTab, { exact: true }).first().click().catch(() => {});
await main.waitForTimeout(2000);
await main.getByText(t.plugins, { exact: true }).first().click();
await main.waitForTimeout(2000);
// A marketplace left from an earlier run goes first (with its plugin).
const old = main.getByText("haryai", { exact: true });
if (await old.count()) {
  const ob = await old.first().boundingBox();
  await main.mouse.click(ob.x + ob.width + 22, ob.y + ob.height / 2); // its "…"
  await main.waitForTimeout(800);
  await main.getByText(t.del, { exact: true }).click();
  await main.waitForTimeout(800);
  const ok = main.getByRole("button", { name: /^(确认删除|Confirm Delete|Confirm|Delete)$/ });
  if (await ok.count()) await ok.last().click();
  await main.waitForTimeout(3000);
}
// The + after the last marketplace tab.
const lastTab = main.getByText("codebuddy-plugins-official", { exact: true });
const tb = await lastTab.boundingBox();
// 5.12 moved the + to the right end of the marketplace row: the rightmost
// button level with the tabs.
const rowButtons = await main.locator("button").evaluateAll((els, y) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && Math.abs(r.y + r.height / 2 - y) < 14).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })), tb.y + tb.height / 2);
const plus = rowButtons.sort((a, b) => b.x - a.x)[0];
await shot(main, file("plugins"), [await main.getByText(t.plugins, { exact: true }).first().boundingBox(), plus]);
await main.mouse.click(plus.x + 13, plus.y + plus.height / 2);
await main.waitForTimeout(1200);
const src = main.getByPlaceholder(t.source);
await src.fill("haryai-com/plugins");
const submit = main.getByText(t.submit, { exact: true });
await shot(main, file("source"), [src, submit], { crop: await around(main.getByText(t.addMarketplace, { exact: true }), submit) });
await submit.click();
await main.waitForTimeout(12000);
// The plugin's page: its two skills and Install.
const name = main.getByText("haryai", { exact: true }).last();
await shot(main, file("plugin"), [name]);
await name.click();
await main.waitForTimeout(2000);
const install = main.getByRole("button", { name: t.install, exact: true });
await shot(main, file("install"), [install]);
await install.click();
await main.waitForTimeout(8000);
await shot(main, file("installed"), [main.getByText(t.installed, { exact: true })]);
console.log(`${n} shots in ${OUT}`);
process.exit(0);
