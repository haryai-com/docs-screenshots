// Codex in the ChatGPT desktop app (Electron), driven through its DevTools
// port on 9333: the welcome screens skipped, one short message sent, the
// answer found. Shared by scripts/codex.mjs (Windows) and
// scripts/mac/codex.mjs. One real request on the demo key (about $0.003).
import { chromium } from "playwright-core";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/** Connects, gets to Codex's composer, sends `MESSAGE`; returns the browser,
 *  the page, and locators for the answer and the model under the composer. */
export async function codexAnswer(MESSAGE, { approve = false, waitSeconds = 120 } = {}) {
  let browser;
  for (let i = 0; i < 60 && !browser; i++) {
    await sleep(1000);
    browser = await chromium.connectOverCDP("http://127.0.0.1:9333", { timeout: 10000 }).catch((e) => (i % 10 === 0 && log("cdp", String(e).slice(0, 120)), undefined));
  }
  if (!browser) throw new Error("ChatGPT's DevTools port never opened");
  log("connected");
  const page = async () => {
    for (let i = 0; i < 120; i++) {
      const pages = browser.contexts().flatMap((c) => c.pages());
      const p = pages.find((p) => p.url().startsWith("app://"));
      if (p) return p;
      if (i % 20 === 0) log("pages", pages.map((p) => p.url()).join(" "));
      await sleep(500);
    }
    throw new Error("no app page");
  };
  const app = await page();
  const visible = (loc) => loc.first().isVisible().catch(() => false);

  // The welcome screens: skipped (or answered, when only Continue moves on)
  // until Codex's composer shows.
  app.setDefaultTimeout(3000);
  const composer = app.locator('[contenteditable="true"]').last();
  const tryText = async (re) => {
    const loc = app.getByText(re);
    const c = await loc.count().catch(() => 0);
    for (let i = c - 1; i >= 0; i--) {
      if (await loc.nth(i).isVisible().catch(() => false)) { await loc.nth(i).click().catch(() => {}); return true; }
    }
    return false;
  };
  for (let i = 0; i < 25 && !(await visible(composer)); i++) {
    await sleep(1500);
    log("buttons", JSON.stringify(await app.evaluate(() => [...document.querySelectorAll("button")].filter((b) => b.offsetParent).map((b) => b.innerText.trim()).filter(Boolean).slice(0, 20))));
    if (await tryText(/^(Go to ChatGPT|前往 ?ChatGPT|进入 ?ChatGPT|去 ?ChatGPT)$/)) continue;
    if (await tryText(/^(Skip|跳过)$/)) continue;
    await tryText(/^(Engineering|工程)$/);
    await sleep(500);
    await tryText(/^(Continue|继续)$/);
  }
  if (!(await visible(composer))) throw new Error("Codex's composer never showed");
  await sleep(2000);

  log("composer");
  // One short message; wait for the answer.
  await composer.click();
  await app.keyboard.type(MESSAGE);
  await app.keyboard.press("Enter");
  // The answer: the last block of text after the message in the thread, found
  // by its words (the thread's markup has no stable roles).
  await sleep(5000);
  let reply = "";
  for (let i = 0; i < Math.ceil(waitSeconds / 3); i++) {
    await sleep(3000);
    // approve (codex-mcp.mjs): an MCP tool call waits for a yes in the thread.
    if (approve) await tryText(/^(Allow|Approve|Run|Yes|Always allow|Allow once|允许|批准|运行|是|始终允许|允许一次)$/);
    const busy = await app.getByText(/^(Thinking|思考中|正在思考)/).first().isVisible().catch(() => false);
    const text = await app.evaluate(() => document.querySelector("main")?.innerText ?? "");
    const after = text.split(MESSAGE).pop();
    log("thread", busy, JSON.stringify(after.slice(0, 200)));
    // With MCP tools the thread goes quiet between calls: wait for the file link.
    if (!busy && i > 1 && (!approve || /media\.haryai\.com|Failed|失败/.test(after))) break;
  }
  // The answer follows the screen reader's "ChatGPT said:" line.
  const thread = await app.evaluate(() => document.querySelector("main")?.innerText ?? "");
  reply = (thread.split(MESSAGE).pop().match(/(?:ChatGPT said:|ChatGPT 说[:：]?)\s*\n+([^\n]+)/) ?? [])[1]?.trim() ?? "";
  // (and, while it lands, a "Response complete:" line for screen readers)
  reply = reply.replace(/^(Response complete|回复已完成)[:：]\s*/, "");
  log("answer", reply);
  if (!reply && approve) return { browser, app, answer: null, model: null, reply };
  if (!reply) throw new Error("no answer");
  const answer = app.getByText(reply, { exact: true }).filter({ visible: true }).last();
  // The model under the composer: its name once the app shows it (on
  // Windows 26.1120 it still says "Custom" after the answer; then nothing to
  // mark there).
  const label = app.getByText(/^deepseek-/).filter({ visible: true }).last();
  const model = (await label.count()) ? label : null;
  log("model label", model ? await label.innerText() : "none");
  return { browser, app, answer, model, reply };
}
