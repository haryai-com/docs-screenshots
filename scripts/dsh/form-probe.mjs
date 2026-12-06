// Does a provider the user saves through Settings → Models keep the HaryAI
// provider a plugin brings? Adds OpenAI (third-party tab, a dummy key) and
// records the Models page before and after, with the dumped buttons.
//   node scripts/dsh/form-probe.mjs <url>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { chromium } from "playwright-core";
const [URL] = process.argv.slice(2);
const OUT = "out/form";
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "zh-CN" })).newPage();
page.setDefaultTimeout(15000);
const wait = (ms) => page.waitForTimeout(ms);
const button = (re) => page.getByRole("button", { name: re }).or(page.getByRole("tab", { name: re })).or(page.getByRole("menuitem", { name: re }));
let n = 0;
// The user layer the form writes, keys masked.
const copyPatch = (name) => {
  try { writeFileSync(`${OUT}/patch-${name}.yml`, readFileSync(`${homedir()}/.dsh/profiles/web/cordis.patch.yml`, "utf8").replace(/(sk-[A-Za-z0-9]{3})[A-Za-z0-9_-]+/g, "$1***")); } catch (e) { writeFileSync(`${OUT}/patch-${name}.yml`, String(e)); }
};
const rec = async (name) => {
  const base = `${OUT}/${String(++n).padStart(2, "0")}-${name}`;
  await page.screenshot({ path: `${base}.png` });
  const items = await page.evaluate(() => [...document.querySelectorAll("button, input, select, [role=option], [role=combobox], label")].filter((e) => e.offsetParent !== null).map((e) => `${e.tagName.toLowerCase()} ${e.getAttribute("role") ?? ""} | ${(e.innerText || e.getAttribute("aria-label") || e.getAttribute("placeholder") || "").trim().slice(0, 80)}`));
  writeFileSync(`${base}.txt`, items.join("\n"));
};
try {
  await page.goto(URL);
  await wait(3000);
  for (const re of [/^继续$/, /^关闭$/, /^继续$/]) {
    const b = page.getByRole("dialog").getByRole("button", { name: re }).first();
    if (await b.isVisible().catch(() => false)) { await b.click(); await wait(800); }
  }
  const mores = await page.getByText(/^更多$/).all();
  const ys = await Promise.all(mores.map(async (m) => (await m.boundingBox())?.y ?? -1));
  await mores[ys.indexOf(Math.max(...ys))].click();
  await wait(800);
  await button(/^设置$/).first().click();
  await wait(1200);
  await button(/^模型$/).first().click();
  await wait(2000);
  await rec("before");
  // 1. HaryAI's card: Edit, paste the key, Save.
  // DeepSeek's card opens expanded on a fresh install; HaryAI's is the one Edit.
  await page.locator("button:visible").filter({ hasText: /^编辑$/ }).first().click({ force: true });
  await wait(1500);
  await rec("edit-haryai");
  await page.locator("input[type=password]").last().fill(process.env.HARYAI_KEY_FOR_FORM ?? "");
  await page.locator("button:visible").filter({ hasText: /^保存$/ }).last().click({ force: true });
  await wait(3000);
  await rec("saved-haryai");
  copyPatch("1-after-haryai-key");
  // 2. Add OpenAI (third-party tab), a dummy key.
  await button(/添加模型提供商/).first().click();
  await wait(1500);
  await page.locator("select").last().selectOption("openai").catch(() => {});
  await wait(800);
  await page.locator("input[type=password]").last().fill("sk-dummy-for-probe");
  await rec("openai-filled");
  await button(/^(保存|添加|创建提供商|添加提供商)$/).last().click();
  await wait(3000);
  await rec("after-openai");
  copyPatch("2-after-openai");
} catch (e) {
  writeFileSync(`${OUT}/error.txt`, String(e.stack ?? e));
  await rec("failed").catch(() => {});
} finally { await browser.close(); }
