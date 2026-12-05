// Walks DeepSeek Harness's web UI once and records what's there (a full
// screenshot, the buttons and links, the URL) for each step, to write the
// marked-screenshot script against. URL is the address `dsh web` printed.
//   node scripts/dsh/explore.mjs <url> [zh|en]
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";

const [URL, lang = "zh"] = process.argv.slice(2);
const OUT = `out/explore-${lang}`;
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome" });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: lang === "zh" ? "zh-CN" : "en-US" })).newPage();
page.setDefaultTimeout(15000);
let n = 0;
async function record(name) {
  await page.waitForTimeout(2000);
  const base = `${OUT}/${String(++n).padStart(2, "0")}-${name}`;
  await page.screenshot({ path: `${base}.png` });
  const items = await page.evaluate(() => [...document.querySelectorAll("button, a, [role=button], [role=tab], [role=menuitem], input, select, label")]
    .filter((e) => e.offsetParent !== null)
    .map((e) => `${e.tagName.toLowerCase()} ${e.getAttribute("role") ?? ""} | ${(e.innerText || e.getAttribute("aria-label") || e.getAttribute("placeholder") || e.getAttribute("title") || "").trim().slice(0, 80)} | ${e.getAttribute("href") ?? ""}`));
  writeFileSync(`${base}.txt`, `${page.url()}\n${items.join("\n")}\n`);
}
async function click(re, last = false) {
  const all = page.getByRole("button", { name: re }).or(page.getByRole("link", { name: re })).or(page.getByRole("tab", { name: re })).or(page.getByRole("menuitem", { name: re })).or(page.getByText(re));
  await (last ? all.last() : all.first()).click();
}
await page.goto(URL);
await record("home");
await click(/^继续$|^Continue$/).catch(() => {});
for (const [name, re, last] of [["more", /^更多$|^More$/, true], ["settings", /设置|Settings/], ["models", /^模型$|^Models$/], ["add-provider", /添加模型提供商|Add model provider/], ["custom", /自定义模型 API|Custom model API/]]) {
  try { await click(re, last); await record(name); } catch (e) { writeFileSync(`${OUT}/fail-${name}.txt`, String(e)); await record(`fail-${name}`); break; }
}
await page.goto(URL);
await click(/^继续$|^Continue$/).catch(() => {});
try { await click(/插件|Plugins/); await record("plugins"); await click(/^HaryAI/); await record("plugin-card"); } catch (e) { writeFileSync(`${OUT}/fail-plugins.txt`, String(e)); }
await browser.close();
