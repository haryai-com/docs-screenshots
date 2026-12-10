// BeefTV on Windows with beeftv-plugin-haryai installed from a tarball, its
// HappyWan run against a mock of api.haryai.com (scripts/happywan-mock.mjs):
// what BeefTV sends for each kind of HappyWan request, recorded. Nothing
// reaches HaryAI and nothing is charged.
//
//   node scripts/beeftv-happywan.mjs <BeefTV.exe> <plugin.tgz> <pkgdir>
//
// <pkgdir> is the tarball unpacked (its client/models.snapshot.js answers
// /v1/models). MOCK_KEY / MOCK_CERT: the certificate for api.haryai.com the
// workflow made and trusted. Out: out/happywan/requests/*.json (what reached
// the mock), out/happywan/tasks.json (BeefTV's own task records), debug
// shots and page text.
//
// One video generated through the canvas UI (text to video); the other cases
// go through BeefTV's own task API (POST /tasks) with the request the UI
// sent, its references uploaded through BeefTV's /resources as the UI does,
// so the backend, the channel and the plugin's protocol are the same.
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { startMock } from "./happywan-mock.mjs";

const [exe, tgz, pkgDir] = process.argv.slice(2);
if (!exe || !tgz || !pkgDir) throw new Error("usage: node scripts/beeftv-happywan.mjs <BeefTV.exe> <plugin.tgz> <pkgdir>");
const OUT = "out/happywan";
const FIX = "fixtures/happywan";
mkdirSync(OUT, { recursive: true });

const { SNAPSHOT } = await import(pathToFileURL(resolve(pkgDir, "client/models.snapshot.js")).href);
const mock = await startMock({ key: process.env.MOCK_KEY, cert: process.env.MOCK_CERT, out: join(OUT, "requests"), models: SNAPSHOT, clip: join(FIX, "clip.mp4") });
// The mock answers through the name the workflow pinned, with the trusted certificate.
console.log("mock /v1/models:", (await fetch("https://api.haryai.com/v1/models").then((r) => r.json())).data.length, "models");

const app = spawn(exe, [], { detached: true, stdio: "ignore" });
app.unref();
let version;
for (let i = 0; i < 90 && !version; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  version = await fetch("http://127.0.0.1:9222/json/version").then((r) => r.json()).catch(() => undefined);
}
if (!version) throw new Error("BeefTV's DevTools port never opened");
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
let page;
for (let i = 0; i < 60 && !page; i++) {
  page = browser.contexts()[0]?.pages()[0];
  if (!page) await new Promise((r) => setTimeout(r, 1000));
}
if (!page) throw new Error("BeefTV opened no page");
await page.waitForTimeout(4000);
const HOME = page.url();

// Every call the page makes to BeefTV's backend, to reuse its address and
// headers; the task the UI creates, to reuse its request.
let api; // { base, headers }
const created = [];
page.on("request", async (request) => {
  const url = request.url();
  const m = url.match(/^(https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/[^?]*?)?\/api)\/(.+)$/) || url.match(/^(https?:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?)\/(tasks|resources|plugins|channels)(?:[/?]|$)/);
  if (!m) return;
  const headers = await request.allHeaders().catch(() => request.headers());
  if (!api) { api = { base: m[1], headers }; console.log("backend:", m[1], Object.keys(headers).join(",")); }
  if (request.method() === "POST" && /\/tasks$/.test(url.split("?")[0])) {
    created.push({ url, headers, body: request.postDataJSON?.() ?? request.postData() });
    console.log("UI created a task:", url);
  }
});

let shots = 0;
const wait = (ms = 1000) => page.waitForTimeout(ms);
const dialog = () => page.locator("[role=dialog]").last();
async function debug(name) {
  const text = (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").slice(0, 2500);
  console.log(`[${name}] ${text}`);
  await page.screenshot({ path: join(OUT, `${String(++shots).padStart(2, "0")}-${name}.png`) }).catch(() => {});
}
async function step(name, fn) {
  try { await fn(); return true; } catch (e) { console.log(`step ${name} failed: ${e.message.split("\n")[0]}`); await debug(`fail-${name}`).catch(() => {}); return false; }
}
const nav = (label) => page.locator("a.app-workspace-nav-link", { has: page.locator(".app-workspace-nav-title", { hasText: new RegExp(`^${label}$`) }) }).first();
async function sidebar() {
  const expand = page.getByRole("button", { name: "展开侧栏" }).first();
  const b = await expand.boundingBox().catch(() => null);
  if (!b || !b.width) return;
  await expand.click();
  await wait(800);
}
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
async function btn(loc) {
  const b = loc.locator("xpath=ancestor-or-self::*[self::button or @role='button'][1]");
  return (await b.count()) ? b.first() : loc;
}

await page.getByRole("button", { name: "稍 后" }).click({ timeout: 8000 }).catch(() => {});
await wait();
await sidebar();

// 1. Install the plugin from the tarball (BeefTV takes a local .tgz path).
const installed = await step("install", async () => {
  await nav("插件").click();
  await wait(1500);
  await page.locator("button.collection-header-create").first().click();
  await wait();
  await dialog().getByRole("textbox").fill(resolve(tgz));
  await dialog().getByRole("button", { name: /下一步/ }).click();
  await dialog().getByText("我了解风险，确认安装").waitFor({ timeout: 60000 });
  await dialog().getByText("我了解风险，确认安装").click();
  await debug("install-confirm");
  await dialog().getByRole("button", { name: /确认安装/ }).click();
  await page.getByText("HaryAI", { exact: true }).first().waitFor({ timeout: 120000 });
  await wait(2000);
  await debug("installed");
});
if (!installed) throw new Error("the plugin didn't install");

// 2. A key (any: the mock takes it), 保存并同步模型.
await step("sync", async () => {
  const settings = await btn(await inCard("设置", "HaryAI", "无限星河"));
  await settings.click();
  await wait(1200);
  await dialog().locator("input").first().fill("sk-mock-runner");
  await dialog().getByRole("button", { name: /保存并同步模型/ }).click();
  await dialog().getByText(/已同步/).waitFor({ timeout: 60000 });
  await debug("synced");
  await page.keyboard.press("Escape");
  await wait(600);
});

// The plugin's protocol, as BeefTV registered it.
await step("protocol", async () => {
  await page.goto(HOME);
  await wait(2500);
  await sidebar();
  await page.locator(".app-workspace-nav-title", { hasText: /^设置$/ }).first().click();
  await wait(1500);
  await page.getByText("模型与渠道", { exact: true }).first().click();
  await wait(2000);
  await debug("channels");
});

// 3. A canvas, a video node, HaryAI's HappyWan, a prompt, generate.
await step("ui-generate", async () => {
  await page.goto(HOME);
  await wait(3000);
  await page.getByRole("button", { name: "稍 后" }).click({ timeout: 3000 }).catch(() => {});
  await sidebar();
  await nav("项目").click();
  await wait(2000);
  await page.getByText(/^开始创作$/).last().click();
  await wait(4000);
  await page.mouse.dblclick(420, 420);
  await wait(2000);
  await page.getByText("视频", { exact: true }).last().click();
  await wait(3000);
  await debug("video-node");
  // The node's model chip opens the model menu.
  await page.getByText(/^(Seedance|HappyWan)/).last().click();
  await wait(1500);
  await debug("model-menu");
  // HaryAI's HappyWan: the HappyWan entry in the HaryAI group.
  const entries = page.getByText(/^HappyWan$/);
  let picked = false;
  for (let i = 0, c = await entries.count(); i < c && !picked; i++) {
    const inHaryAI = await entries.nth(i).evaluate((el) => {
      for (let p = el, k = 0; p && k < 6; p = p.parentElement, k++) if (/HaryAI/.test(p.innerText) && !/BeefTV/.test(p.innerText)) return true;
      return false;
    });
    if (inHaryAI) { await entries.nth(i).click(); picked = true; }
  }
  if (!picked) await entries.last().click();
  await wait(1500);
  await debug("model-picked");
  // The prompt box (a contenteditable labelled 视频提示词), then the round
  // submit button at the composer's corner.
  const box = page.getByLabel(/提示词$/).last();
  await box.click();
  await page.keyboard.type("A red kite over a beach at sunset");
  await wait(800);
  await debug("prompt");
  await page.locator("button.canvas-node-composer-submit").last().click();
  for (let i = 0; i < 60 && !mock.records.some((r) => r.method === "POST" && r.path.includes("video-synthesis")); i++) await wait(1000);
  await wait(8000);
  await debug("ui-generated");
});

// 4. The other cases through BeefTV's task API, with the UI's request.
async function call(method, path, body, isForm) {
  return page.evaluate(async ({ base, headers, method, path, body, isForm }) => {
    const h = { ...headers };
    for (const k of Object.keys(h)) if (/^(content-type|content-length|host|origin|referer|sec-|accept-encoding|connection)/i.test(k)) delete h[k];
    let payload;
    if (isForm) {
      payload = new FormData();
      const blob = await (await fetch(body.dataUrl)).blob();
      payload.append("kind", body.kind);
      payload.append("file", blob, body.name);
      if (body.durationMs) payload.append("durationMs", String(body.durationMs));
      if (body.width) { payload.append("width", String(body.width)); payload.append("height", String(body.height)); }
    } else if (body !== undefined) {
      h["content-type"] = "application/json";
      payload = JSON.stringify(body);
    }
    const res = await fetch(base + path, { method, headers: h, body: payload, credentials: "include" });
    const text = await res.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    // BeefTV wraps its answers: {code: 0, data: …}.
    if (json && typeof json === "object" && "code" in json && "data" in json) json = json.code === 0 ? json.data : { error: json };
    return { status: res.status, json };
  }, { base: api.base, headers: api.headers, method, path, body, isForm });
}
const dataUrl = (file, mime) => `data:${mime};base64,${readFileSync(join(FIX, file)).toString("base64")}`;
async function upload(file, mime, kind, extra = {}) {
  const res = await call("POST", "/resources", { dataUrl: dataUrl(file, mime), kind, name: file, ...extra }, true);
  const resource = res.json?.resource || res.json;
  if (res.status >= 300 || !resource?.id) throw new Error(`upload ${file}: ${res.status} ${JSON.stringify(res.json).slice(0, 300)}`);
  return { id: `${kind}-${resource.id}`, name: file, type: resource.mimeType || mime, storageKey: `resource:${resource.id}`, mimeType: resource.mimeType || mime, ...extra };
}

const results = { ui: created.map((c) => ({ url: c.url, body: c.body })), cases: {} };
// The formats a manual channel can pick for a video model (its 接口格式 list).
await step("catalog", async () => {
  if (!api) throw new Error("no backend call seen");
  const res = await call("GET", "/plugins/catalog?scope=user.custom-channel&capability=video");
  console.log("catalog:", res.status, JSON.stringify(res.json).slice(0, 400));
  const providers = res.json?.providers || [];
  results.catalog = providers.map((p) => ({ id: p.id, label: p.label, pluginId: p.pluginId, enabled: p.enabled }));
  console.log("video formats for a manual channel:", JSON.stringify(results.catalog));
});
await step("api-cases", async () => {
  if (!api) throw new Error("no backend call seen");
  const template = created.find((c) => c.body?.input?.config)?.body;
  if (!template) throw new Error("no task from the UI to copy");
  const imgA = await upload("a.png", "image/png", "image", { width: 256, height: 256 });
  const imgB = await upload("b.png", "image/png", "image", { width: 256, height: 256 });
  const video = await upload("clip.mp4", "video/mp4", "video", { width: 432, height: 240, durationMs: 3000 });
  const audio = await upload("voice.mp3", "audio/mpeg", "audio", { durationMs: 3000 });
  const variant = (name, prompt, input, metadata) => {
    const body = structuredClone(template);
    body.prompt = prompt;
    body.input = { ...body.input, prompt, referenceImages: [], referenceVideos: [], referenceAudios: [], ...input };
    // BeefTV reads the operation from videoEditOperation first (the UI sends
    // the node's, text_to_video here), so both are set.
    body.input.metadata = { ...(body.input.metadata || {}), videoEditOperation: metadata.videoOperation, ...metadata };
    delete body.input.metadata.clientOperationId;
    body.operation = metadata.videoOperation || body.operation;
    if (body.clientOperationId) body.clientOperationId = `${body.clientOperationId}-${name}`;
    return body;
  };
  const cases = {
    "first-frame": variant("first", "The kite starts to move", { referenceImages: [imgA] }, { videoOperation: "image_to_video" }),
    "first-last": variant("firstlast", "From red to blue", { referenceImages: [{ ...imgA, id: "start" }, { ...imgB, id: "end" }] }, { videoOperation: "image_to_video", videoStartFrameNodeId: "start", videoEndFrameNodeId: "end" }),
    "references": variant("refs", "image 1 and image 2 dance to audio 1, moving like video 1", { referenceImages: [imgA, imgB], referenceVideos: [video], referenceAudios: [audio] }, { videoOperation: "reference_to_video", videoEditOperation: "reference_to_video" }),
    "edit": variant("edit", "Make it night", { referenceVideos: [video] }, { videoOperation: "inpaint", videoEditOperation: "inpaint" }),
    "extend": variant("extend", "The kite keeps flying", { referenceVideos: [video] }, { videoOperation: "extend", videoEditOperation: "extend" }),
  };
  const path = new URL(created[0].url).pathname.replace(/^.*?(\/tasks)$/, "$1");
  for (const [name, body] of Object.entries(cases)) {
    const before = mock.records.length;
    const res = await call("POST", path, body);
    console.log(`case ${name}: ${res.status} ${JSON.stringify(res.json).slice(0, 300)}`);
    let task = res.json;
    for (let i = 0; i < 40 && task?.id && !["succeeded", "failed", "cancelled", "completed"].includes(String(task.status).toLowerCase()); i++) {
      await wait(1500);
      task = (await call("GET", `${path}/${task.id}`)).json;
    }
    results.cases[name] = { status: res.status, task, mock: mock.records.slice(before).map((r) => r.n) };
    console.log(`case ${name}: final ${task?.status} ${JSON.stringify(task?.error || task?.message || "").slice(0, 300)}`);
  }
});

// BeefTV's own records of every task, the UI's included.
await step("task-list", async () => {
  await wait(5000);
  const res = await call("GET", "/tasks?limit=20");
  results.tasks = res.json;
  const list = res.json?.tasks || res.json || [];
  for (const t of Array.isArray(list) ? list : []) console.log(`task ${t.id} ${t.operation} ${t.status} ${JSON.stringify(t.error || t.errorMessage || "").slice(0, 300)}`);
});
writeFileSync(join(OUT, "tasks.json"), JSON.stringify(results, null, 2));
const creates = mock.records.filter((r) => r.method === "POST" && r.path.includes("video-synthesis"));
console.log(`${creates.length} HappyWan create requests reached the mock`);
for (const r of creates) console.log(JSON.stringify(r.body, (k, v) => (typeof v === "string" && v.startsWith("data:") ? `${v.slice(0, 40)}…(${v.length} chars)` : v)));
await browser.close().catch(() => {});
try { execFileSync("taskkill", ["/F", "/T", "/PID", String(app.pid)], { stdio: "ignore" }); } catch {}
mock.server.close();
process.exit(0);
