// New API (QuantumNous/new-api, the gateway a reseller runs) with HaryAI
// added as one channel, one marked screenshot per step
// (out/newapi/<lang>/NN-name.png): the HaryAI plugin through Upload plugin
// and Import from URL, Create channel, the New API provider, address and
// key, Fetch from Upstream, the models ticked, HaryAI under Upstream task
// plugins, Create, a model's official price pasted into its Pricing (the
// expression read from the plugin's README at PLUGIN_URL, the one copy), the
// channel's balance. Fetching the model list and the balance is free, so a
// run costs nothing.
//
//   HARYAI_KEY=… node scripts/newapi.mjs <en|zh> [http://127.0.0.1:3000]
//
// New API must be set up with root / NEWAPI_PASSWORD (the workflow does it
// through /api/setup). The key is shown masked: the shot only shows where it
// goes.
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { around, shot, VIEW } from "./mark.mjs";

const must = (value, what) => {
  if (!value) throw new Error(`${what} is missing`);
  return value;
};

const [lang = "en", BASE = "http://127.0.0.1:3000"] = process.argv.slice(2);
const KEY = process.env.HARYAI_KEY;
const PASSWORD = process.env.NEWAPI_PASSWORD;
if (!KEY || !PASSWORD) throw new Error("HARYAI_KEY and NEWAPI_PASSWORD must be set");
const GATEWAY = "https://api.haryai.com";
const OUT = `out/newapi/${lang}`;
mkdirSync(OUT, { recursive: true });
// New API's own labels (web/src/i18n/locales); its language follows the browser's.
const UI = lang === "zh"
  ? { uploadPlugin: /上传插件/, fetchSource: /^\s*拉取\s*$/, upload: /^\s*上传\s*$/, sourceUrl: /github\.com\/owner/, models: /^模型$/, pricing: "定价", exprMode: "表达式编辑器", visualMode: /可视化编辑器/, savePrice: /保存模型价格/, name: /^名称/, menu: /打开菜单/, query: /查询余额/, update: /更新余额/, create: /^\s*创建渠道\s*$/, search: /搜索提供商/, address: /留空使用默认/, key: /输入此渠道的 API 密钥/, fetch: /从上游获取/, selectAll: /全选 .* 中的模型/, plugins: /选择上游网关已安装的任务插件/, filter: /按模型名称筛选/, edit: /^\s*编辑\s*$/ }
  : { uploadPlugin: /Upload plugin/, fetchSource: /^\s*Fetch\s*$/, upload: /^\s*Upload\s*$/, sourceUrl: /github\.com\/owner/, models: /^Models$/, pricing: "Pricing", exprMode: "Expression editor", visualMode: /Visual editor/, savePrice: /Save model prices/, name: /^Name/, menu: /Open menu/, query: /Query Balance/, update: /Update Balance/, create: /^\s*Create Channel\s*$/, search: /Search providers/, address: /Leave empty to use default/, key: /Enter API key for this channel/, fetch: /Fetch from Upstream/, selectAll: /Select all models in /, plugins: /Select the task plugins installed/, filter: /Filter by model name/, edit: /^\s*Edit\s*$/ };

// The model the pricing step shows, and its official price as the plugin's
// README gives it.
const PRICED = "doubao-seedance-2-5-flash-261115";
const PLUGIN_URL = must(process.env.PLUGIN_URL, "PLUGIN_URL").replace(/\/+$/, "");
const readme = await fetch(`${PLUGIN_URL}/README.md`).then((r) => r.text());
const EXPR = must(readme.split("\n").find((l) => l.startsWith(`| \`${PRICED}\` |`))?.split("`")[3], `${PRICED} in the README`);

// The address the guide gives for the plugin; New API's "Import from URL"
// fetches it in the browser. PLUGIN_FILE (a local plugin.js) answers it
// instead, before the site serves the file.
const SOURCE = "https://haryai.com/newapi/plugin.js";

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });
const context = await browser.newContext({ viewport: { width: VIEW.width, height: VIEW.height }, deviceScaleFactor: 2, locale: lang === "zh" ? "zh-CN" : "en-US" });
const page = await context.newPage();
page.setDefaultTimeout(20000);
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const wait = (ms = 1000) => page.waitForTimeout(ms);
const masked = `${KEY.slice(0, 3)}${"•".repeat(24)}`;
// What the key box shows, not what the form holds: the form keeps the real
// key (the fetch and the save need it), the shot shows it masked.
const maskKey = () => page.getByPlaceholder(UI.key).first().evaluate((el, v) => { el.value = v; }, masked);

try {
  // Sign in as the admin.
  await page.goto(`${BASE}/login`);
  await page.locator("input[type=password]").waitFor();
  await page.locator("input:not([type=password])").first().fill("root");
  await page.locator("input[type=password]").fill(PASSWORD);
  const login = page.waitForResponse((r) => r.url().includes("/api/user/login"));
  await page.locator("button[type=submit]").click();
  const res = await login;
  if (!(await res.json()).success) throw new Error(`sign-in failed: HTTP ${res.status()}`);
  await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30000 });

  // Plugins, Upload plugin, Import from URL, Fetch, Upload.
  if (process.env.PLUGIN_FILE) {
    const body = readFileSync(process.env.PLUGIN_FILE, "utf8");
    await page.route(SOURCE, (route) => route.fulfill({ body, contentType: "text/javascript", headers: { "Access-Control-Allow-Origin": "*" } }));
  }
  await page.goto(`${BASE}/task-plugins`);
  await wait(3000);
  const uploadPlugin = page.getByRole("button", { name: UI.uploadPlugin }).first();
  await shot(page, file("upload"), [uploadPlugin]);
  await uploadPlugin.click();
  await wait(2000);
  const uploadDialog = page.getByRole("dialog").last();
  const sourceUrl = uploadDialog.getByPlaceholder(UI.sourceUrl);
  await sourceUrl.fill(SOURCE);
  const fetchSource = uploadDialog.getByRole("button", { name: UI.fetchSource });
  await fetchSource.click();
  await uploadDialog.locator("text=sunsiyuan_haryai").or(uploadDialog.locator("text=HaryAI for New API")).first().waitFor({ timeout: 30000 });
  await wait(1000);
  const upload = uploadDialog.getByRole("button", { name: UI.upload });
  // The address and Fetch side by side: one box, so two arrows don't cross.
  await shot(page, file("import"), [await around(sourceUrl, fetchSource), upload]);
  const uploaded = page.waitForResponse((r) => r.url().includes("/api/plugin/task") && r.request().method() === "POST");
  await upload.click();
  if (!(await (await uploaded).json()).success) throw new Error("plugin upload failed");
  await wait(2000);
  await page.keyboard.press("Escape");
  await wait(1000);

  // Channels, Create channel.
  await page.goto(`${BASE}/channels`);
  await wait(3000);
  const create = page.getByRole("button", { name: UI.create }).first();
  await shot(page, file("create"), [create]);
  await create.click();
  await wait(2500);

  // The New API provider.
  const search = page.getByPlaceholder(UI.search).first();
  await search.fill("New API");
  await wait(1200);
  const card = page.getByText("New API", { exact: true }).last();
  // Only the search and its result: the dialog is mostly empty below them.
  await shot(page, file("provider"), [search, card], { crop: await around(search, card) });
  await card.click();
  await wait(2500);

  // Name, address and key.
  await page.getByLabel(UI.name).first().fill("HaryAI");
  const address = page.getByPlaceholder(UI.address).first();
  const key = page.getByPlaceholder(UI.key).first();
  await address.fill(GATEWAY);
  await key.fill(KEY);
  await maskKey();
  await shot(page, file("address"), [address, key]);

  // Fetch from Upstream, then tick the models to sell (it lists them
  // unticked).
  const fetchButton = page.getByRole("button", { name: UI.fetch }).first();
  await shot(page, file("fetch"), [fetchButton]);
  await fetchButton.click();
  const boxes = page.getByRole("checkbox", { name: UI.selectAll });
  await boxes.first().waitFor({ timeout: 30000 });
  await wait(1000);
  const groups = await boxes.all();
  for (const box of groups) await box.click();
  await wait(800);
  // The plugin doesn't carry the models billed by the second (HappyWan,
  // called in Alibaba's format): the guide says to leave them out.
  for (const id of ["happywan"]) {
    const box = page.getByText(id, { exact: true }).first().locator("xpath=ancestor::*[.//button[@role='checkbox'] or .//input[@type='checkbox']][1]").getByRole("checkbox").first();
    if (await box.count()) { await box.click(); await wait(500); }
  }
  await maskKey();
  const first = groups[0], last = groups.at(-1);
  // The rows from the first group to the last, as the buyer sees them.
  const rows = await around(first.locator("xpath=ancestor::*[@data-slot='collapsible'][1]"), last.locator("xpath=ancestor::*[@data-slot='collapsible'][1]"));
  await shot(page, file("models"), [rows]);

  // HaryAI under Upstream task plugins (video).
  const plugins = page.getByRole("combobox", { name: UI.plugins }).first();
  await plugins.scrollIntoViewIfNeeded();
  await plugins.click();
  await wait(1200);
  const haryai = page.getByRole("option", { name: /HaryAI/ }).first();
  await maskKey();
  await shot(page, file("plugin"), [plugins, haryai]);
  await haryai.click();
  await wait(800);
  await page.keyboard.press("Escape");
  await wait(800);

  // Create.
  const save = page.getByRole("button", { name: UI.create }).last();
  await maskKey();
  await shot(page, file("save"), [save]);
  await save.click();
  await wait(4000);

  // Pricing: the model's Pricing, the expression editor, the official price
  // pasted in, saved.
  await page.goto(`${BASE}/models`);
  await wait(3000);
  // The model may be on a later page: filter to it so its row is on screen.
  await page.getByPlaceholder(UI.filter).first().fill(PRICED).catch(() => {});
  await wait(2000);
  const row = page.getByRole("row").filter({ hasText: PRICED }).first();
  const pricing = row.getByRole("button", { name: UI.pricing, exact: true });
  await shot(page, file("pricing"), [pricing]);
  await pricing.click();
  await wait(2500);
  const priceDialog = page.getByRole("dialog").last();
  const mode = priceDialog.getByRole("combobox").filter({ hasText: UI.visualMode }).first();
  await mode.click();
  await wait(800);
  await page.getByRole("option", { name: UI.exprMode }).click();
  await wait(1200);
  const box = priceDialog.locator("textarea").first();
  await box.fill(EXPR);
  await wait(1200);
  const savePrice = page.getByRole("button", { name: UI.savePrice });
  await shot(page, file("price"), [priceDialog.getByRole("combobox").filter({ hasText: UI.exprMode }).first(), box, savePrice]);
  await savePrice.click();
  await wait(2500);
  await page.keyboard.press("Escape");
  await wait(1000);

  // The channel's menu, Query Balance, Update Balance: HaryAI's balance.
  await page.goto(`${BASE}/channels`);
  await wait(3000);
  const menu = page.getByRole("button", { name: UI.menu }).first();
  await menu.click();
  await wait(1000);
  const query = page.getByRole("menuitem", { name: UI.query });
  await shot(page, file("menu"), [menu, query]);
  await query.click();
  await wait(2500);
  const dialog = page.getByRole("dialog").last();
  const update = dialog.getByRole("button", { name: UI.update });
  await update.click();
  await page.waitForResponse((r) => r.url().includes("/update_balance"), { timeout: 30000 }).catch(() => {});
  await wait(2500);
  const amount = dialog.getByText(/^\$\d/).first();
  if (/^\$0$/.test((await amount.innerText()).trim())) throw new Error("the balance reads $0");
  await shot(page, file("balance"), [amount], { crop: dialog });
  await page.keyboard.press("Escape");
  await wait(1000);

  // New models later: the channel's menu, Edit, Fetch from Upstream.
  try {
    await page.goto(`${BASE}/channels`);
    await wait(3000);
    const menu2 = page.getByRole("button", { name: UI.menu }).first();
    await menu2.click();
    await wait(1000);
    const edit = page.getByRole("menuitem", { name: UI.edit }).first();
    await shot(page, file("edit"), [menu2, edit]);
    await edit.click();
    await wait(2500);
    const refetch = page.getByRole("button", { name: UI.fetch }).first();
    await refetch.scrollIntoViewIfNeeded();
    await maskKey().catch(() => {});
    await shot(page, file("refetch"), [refetch]);
    await page.keyboard.press("Escape");
    await wait(1000);
  } catch (e) {
    console.log(`edit step failed: ${e.message.split("\n")[0]}`);
    await page.screenshot({ path: `${OUT}/debug-edit.png` }).catch(() => {});
  }

  // Importing the plugin again (a new version, for new video models) must
  // replace the one installed: check New API takes it.
  await page.goto(`${BASE}/task-plugins`);
  await wait(3000);
  await page.getByRole("button", { name: UI.uploadPlugin }).first().click();
  await wait(2000);
  const again = page.getByRole("dialog").last();
  await again.getByPlaceholder(UI.sourceUrl).fill(SOURCE);
  await again.getByRole("button", { name: UI.fetchSource }).click();
  await again.locator("text=sunsiyuan_haryai").or(again.locator("text=HaryAI for New API")).first().waitFor({ timeout: 30000 });
  await wait(1000);
  const reup = page.waitForResponse((r) => r.url().includes("/api/plugin/task") && r.request().method() === "POST");
  await again.getByRole("button", { name: UI.upload }).click();
  const reBody = await (await reup).json();
  console.log(`re-import: ${JSON.stringify(reBody).slice(0, 300)}`);
  await wait(2000);
  await page.screenshot({ path: `${OUT}/debug-reimport.png` });
} catch (error) {
  await page.screenshot({ path: `${OUT}/debug.png` }).catch(() => {});
  throw error;
} finally {
  await browser.close();
}
console.log(`${n} screenshots in ${OUT}`);
