// The /docs/n8n guide on a fresh self-hosted n8n, one marked screenshot per
// step (out/n8n/NN-name.png): install n8n-nodes-haryai, the HaryAI API
// credential, the video node and its model list (read live from the key), the
// OpenAI credential on HaryAI's address, OpenAI Chat Model under an AI Agent,
// Use Responses API off, Maximum Number of Tokens. Nothing is run: only model
// lists and the credential tests, which are free.
//
//   HARYAI_KEY=… OPENAI_BASE=… CHAT_MODEL=… node scripts/n8n.mjs [http://localhost:5678]
//
// The key fields are password fields: the shots show where the key goes, not
// the key.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, selectors } from "playwright-core";
import { shot, VIEW } from "./mark.mjs";

const [BASE = "http://localhost:5678"] = process.argv.slice(2);
const { HARYAI_KEY: KEY, OPENAI_BASE, CHAT_MODEL } = process.env;
if (!KEY || !OPENAI_BASE || !CHAT_MODEL) throw new Error("HARYAI_KEY, OPENAI_BASE and CHAT_MODEL must be set");
const PACKAGE = "n8n-nodes-haryai";
const OUT = "out/n8n";
mkdirSync(OUT, { recursive: true });
const OWNER = { email: "docs@haryai.com", firstName: "HaryAI", lastName: "Docs", password: "HaryAI-docs-2026" };

selectors.setTestIdAttribute("data-test-id"); // n8n's attribute
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const context = await browser.newContext({ viewport: { width: VIEW.width, height: VIEW.height }, deviceScaleFactor: 2, locale: "en-US" });
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });

// The owner account (the instance's first-run form): not a step of the guide.
const api = context.request;
const ok = async (r, what) => { if (!r.ok()) throw new Error(`${what}: ${r.status()} ${await r.text()}`); return r.json(); };
await ok(await api.post(`${BASE}/rest/owner/setup`, { data: OWNER }), "owner setup");
await ok(await api.post(`${BASE}/rest/login`, { data: { emailOrLdapLoginId: OWNER.email, password: OWNER.password } }), "login");

const page = await context.newPage();
page.setDefaultTimeout(30_000);
let n = 0;
const file = (name) => `${OUT}/${String(++n).padStart(2, "0")}-${name}.png`;
const wait = (ms = 1000) => page.waitForTimeout(ms);
const popper = () => page.locator('.el-popper:visible, [data-state="open"][role="listbox"], [data-state="open"][role="menu"]').last();
let step = "start";
async function debug(name) {
  await page.screenshot({ path: `${OUT}/debug-${name}.png` }).catch(() => {});
  const ids = await page.locator("[data-test-id]").evaluateAll((els) => [...new Set(els.filter((e) => e.offsetParent).map((e) => e.getAttribute("data-test-id")))]).catch(() => []);
  const buttons = await page.getByRole("button").evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => e.textContent.trim()).filter(Boolean)).catch(() => []);
  writeFileSync(`${OUT}/debug-${name}.txt`, `${page.url()}\n\ntest ids:\n${ids.join("\n")}\n\nbuttons:\n${buttons.join("\n")}\n`);
}
/** The Create credential button on the Credentials tab. */
async function newCredential() {
  await page.goto(`${BASE}/home/credentials`);
  await wait(3000);
  const create = page.getByTestId("add-resource-credential")
    .or(page.getByTestId("create-credential-button"))
    .or(page.getByRole("button", { name: /^(Create credential|Add first credential)$/ }))
    .first();
  await create.waitFor();
  return create;
}
async function pickType(search, exact) {
  const box = page.getByRole("combobox", { name: "Search for app..." }).or(page.getByTestId("new-credential-type-select").locator("input")).first();
  await box.fill(search);
  await wait(1200);
  await page.getByTestId("new-credential-type-select-option").filter({ hasText: exact }).first().click();
  await wait(500);
  await page.getByTestId("new-credential-type-button").click();
  const modal = page.getByTestId("editCredential-modal");
  await modal.waitFor();
  await wait(1500);
  return modal;
}
/** n8n's own prompts over the canvas (connect n8n over MCP …): skipped. */
async function dismissNudges() {
  for (const id of ["mcp-json-nudge-skip-button", "dialog-close-button"]) {
    const b = page.getByTestId(id).first();
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await wait(800); }
  }
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible().catch(() => false)) { await skip.click().catch(() => {}); await wait(800); }
}
const field = (modal, name) => modal.getByTestId(`parameter-input-${name}`).locator("input, textarea").first();

try {
  // 1. Settings > Community nodes > Install, the package name.
  step = "install";
  await page.goto(`${BASE}/settings/community-nodes`);
  await wait(3000);
  const openInstall = page.getByTestId("empty-state").locator("button").or(page.getByRole("button", { name: "Install" })).first();
  const menuItem = page.getByRole("menuitem", { name: /Community nodes/i }).or(page.getByRole("link", { name: /Community nodes/i })).first();
  await shot(page, file("community-nodes"), (await menuItem.isVisible()) ? [menuItem, openInstall] : [openInstall]);
  await openInstall.click();
  const installModal = page.getByTestId("communityPackageInstall-modal");
  await installModal.waitFor();
  const name = installModal.locator("input").first();
  await name.fill(PACKAGE);
  const agree = page.getByTestId("user-agreement-checkbox");
  await agree.click();
  const install = page.getByTestId("install-community-package-button");
  await wait(800);
  await shot(page, file("install"), [name, agree, install]);
  await install.click();
  await page.getByTestId("community-package-card").filter({ hasText: PACKAGE }).waitFor({ timeout: 180_000 });
  await wait(2000);

  // 2. Credentials > Create credential > HaryAI API: the key, Base URL as is.
  step = "credentials";
  const create = await newCredential();
  const tab = page.getByRole("tab", { name: "Credentials", exact: true }).or(page.getByText("Credentials", { exact: true })).first();
  await shot(page, file("credentials"), (await tab.isVisible()) ? [tab, create] : [create]);
  await create.click();
  step = "haryai-credential";
  const haryai = await pickType("HaryAI", /HaryAI API/);
  const key = field(haryai, "apiKey");
  await key.fill(KEY);
  await wait(800);
  const save = page.getByTestId("credential-save-button");
  await shot(page, file("haryai-credential"), [key, save]);
  await save.click();
  await page.getByText(/Connection tested successfully|Credential successfully created/).first().waitFor({ timeout: 60_000 });
  await wait(1500);
  await page.keyboard.press("Escape");
  await wait(1000);

  // 3. A workflow with HaryAI, Generate Video; its model list comes from the key.
  step = "video-action";
  await page.goto(`${BASE}/workflow/new`);
  await wait(3000);
  await dismissNudges();
  await page.getByTestId("canvas-plus-button").or(page.getByTestId("node-creator-plus-button")).first().click();
  await page.getByTestId("node-creator-search-bar").fill("HaryAI");
  await wait(1200);
  await page.getByTestId("node-creator-item-name").getByText("HaryAI", { exact: true }).first().click();
  await wait(1500);
  const action = page.getByTestId("node-creator").getByTestId("item-iterator-item").filter({ hasText: /Generate a video/ }).first();
  await action.waitFor();
  await shot(page, file("video-action"), [action]);
  await action.click();
  await wait(3000);
  step = "video-models";
  const resource = page.getByTestId("parameter-input-resource");
  const model = page.getByTestId("parameter-input-model");
  await model.waitFor();
  await model.click();
  await wait(3000);
  const list = popper();
  await list.waitFor();
  await shot(page, file("video-models"), [resource, list]);
  await page.keyboard.press("Escape");
  await wait(500);
  await page.getByTestId("ndv-close-button").click().catch(() => page.keyboard.press("Escape"));
  await wait(1000);

  // 4. Credentials > Create credential > OpenAi: the key and HaryAI's address.
  step = "openai-credential";
  await (await newCredential()).click();
  const openai = await pickType("OpenAI", /^\s*OpenAi\s*$/i);
  const okey = field(openai, "apiKey");
  await okey.fill(KEY);
  const url = field(openai, "url");
  await url.fill(OPENAI_BASE);
  await wait(800);
  const osave = page.getByTestId("credential-save-button");
  // Both fields' arrows from the left and below, so they don't start together.
  await shot(page, file("openai-credential"), [okey, url, osave], { sides: [[-1, 1], [-1, 1]] });
  await osave.click();
  await page.getByText(/Connection tested successfully|Credential successfully created/).first().waitFor({ timeout: 60_000 });
  await wait(1500);
  await page.keyboard.press("Escape");
  await wait(1000);

  // 5. An AI Agent; OpenAI Chat Model under it through its Chat Model input.
  step = "agent";
  const types = await ok(await api.get(`${BASE}/types/nodes.json`), "node types");
  const latest = (t) => Math.max(...types.filter((x) => x.name === t).flatMap((x) => [x.version].flat()));
  const nodes = [
    { name: "When clicking ‘Execute workflow’", type: "n8n-nodes-base.manualTrigger", typeVersion: latest("n8n-nodes-base.manualTrigger"), position: [0, 0], parameters: {} },
    { name: "AI Agent", type: "@n8n/n8n-nodes-langchain.agent", typeVersion: latest("@n8n/n8n-nodes-langchain.agent"), position: [260, 0], parameters: { promptType: "define", text: "Write a short video prompt about a paper boat.", options: {} } },
  ];
  const connections = { [nodes[0].name]: { main: [[{ node: "AI Agent", type: "main", index: 0 }]] } };
  await page.goto(`${BASE}/workflow/new`);
  await wait(3000);
  await page.keyboard.press("Escape");
  await dismissNudges();
  await page.evaluate((text) => navigator.clipboard.writeText(text), JSON.stringify({ nodes, connections }));
  await page.mouse.click(640, 450);
  await page.keyboard.press("Control+v");
  await wait(1500);
  await dismissNudges();
  await page.locator('[data-test-id="canvas-node"][data-node-name="AI Agent"]').waitFor();
  await wait(1500);
  await dismissNudges();
  await page.keyboard.press("Shift+1"); // zoom to fit
  await wait(1500);
  const plus = page.locator('[data-test-id="canvas-node-input-handle"][data-connection-type="ai_languageModel"][data-node-name="AI Agent"] [data-test-id="canvas-handle-plus"]').first();
  await shot(page, file("agent"), [plus]);
  await plus.click();
  await page.getByTestId("node-creator-search-bar").fill("OpenAI Chat Model");
  await wait(1200);
  await page.getByTestId("node-creator-item-name").getByText("OpenAI Chat Model", { exact: true }).first().click();
  await wait(3000);

  // The model list, read from HaryAI through the credential.
  step = "chat-models";
  const credential = page.getByTestId("node-credentials-select").or(page.getByTestId("credential-select")).first();
  const rlc = page.getByTestId("resource-locator-model").getByTestId("rlc-input").or(page.getByTestId("parameter-input-model")).first();
  await rlc.click();
  await wait(3000);
  const items = page.getByTestId("rlc-item");
  await items.first().waitFor();
  // What the list offers (written out for the guide's wording).
  writeFileSync(`${OUT}/chat-model-list.txt`, (await items.evaluateAll((els) => els.map((e) => e.textContent.trim()))).join("\n"));
  await shot(page, file("chat-models"), [credential, page.getByTestId("resource-locator-model").getByTestId("rlc-input-container")], { sides: [undefined, [1, 1]] });
  await items.filter({ hasText: new RegExp(`^\\s*${CHAT_MODEL.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).first().click();
  await wait(1500);

  // Use Responses API off (HaryAI's Responses replies lack the annotations
  // n8n's agent reads, see n8n-demo.mjs), then Options > Add Option >
  // Maximum Number of Tokens, 4096.
  step = "max-tokens";
  const responses = page.getByTestId("parameter-input-responsesApiEnabled");
  const toggle = responses.locator('[role="switch"], .el-switch').first();
  if (await responses.isVisible().catch(() => false)) {
    if ((await toggle.getAttribute("aria-checked")) !== "false") await toggle.click();
    await wait(1200);
  }
  await page.getByTestId("collection-parameter-add").last().click();
  await wait(800);
  await popper().getByText("Maximum Number of Tokens", { exact: true }).first().click();
  await wait(800);
  const tokens = page.getByTestId("parameter-input-maxTokens").locator("input").first();
  await tokens.fill("4096");
  await tokens.press("Tab");
  await page.mouse.click(200, 700); // the empty input panel: closes the Add Option list
  await wait(1000);
  await shot(page, file("max-tokens"), (await responses.isVisible().catch(() => false)) ? [toggle, page.getByTestId("parameter-input-maxTokens")] : [page.getByTestId("parameter-input-maxTokens")], { sides: [[-1, 1]] });
  // What else the node asks (e.g. a Responses API switch), for the guide.
  const params = await page.locator('[data-test-id^="parameter-input-"]').evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => `${e.getAttribute("data-test-id")}: ${(e.querySelector("input")?.value ?? e.textContent).trim().slice(0, 80)}`));
  writeFileSync(`${OUT}/chat-model-params.txt`, params.join("\n"));
  await debug("end");
} catch (error) {
  await debug(step);
  throw error;
} finally {
  await browser.close();
}
