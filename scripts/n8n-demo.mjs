// The n8n Verified demo video for n8n-nodes-haryai, recorded in one take on a
// fresh n8n (the Creator Portal asks for: install from npm, a new workflow
// with the node, a credential that passes its test, the common action, and
// the node as an AI Agent tool). Writes out/n8n-demo/demo.webm.
//
//   N8N_DEMO_KEY=… node scripts/n8n-demo.mjs [--dry]
//
// One real generation: Seedance 2.0 mini, 480p, 4 seconds (the demo key's
// group has mini). --dry stops before it, for rehearsals that cost nothing.
// The agent's tool call reads that task (Get Task), which is free; the agent
// talks to DeepSeek through n8n's OpenAI Chat Model on HaryAI's base URL.
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, selectors } from "playwright-core";

const BASE = "http://localhost:5678";
const KEY = process.env.N8N_DEMO_KEY;
if (!KEY) throw new Error("N8N_DEMO_KEY is not set");
const DRY = process.argv.includes("--dry");
const OUT = "out/n8n-demo";
mkdirSync(OUT, { recursive: true });
const PACKAGE = "n8n-nodes-haryai";
const OWNER = { email: "demo@haryai.com", firstName: "HaryAI", lastName: "Demo", password: "HaryAI-demo-2026" };

selectors.setTestIdAttribute("data-test-id"); // n8n's attribute
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", slowMo: 120 });
const size = { width: 1440, height: 900 };
const context = await browser.newContext({ viewport: size, recordVideo: { dir: OUT, size }, locale: "en-US" });
await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });

// Before the take: the owner account (the instance's first-run form) and
// the OpenAI credential the agent's chat model uses. Not steps of the review.
const api = context.request;
const ok = async (r, what) => { if (!r.ok()) throw new Error(`${what}: ${r.status()} ${await r.text()}`); return r.json(); };
await ok(await api.post(`${BASE}/rest/owner/setup`, { data: OWNER }), "owner setup");
await ok(await api.post(`${BASE}/rest/login`, { data: { emailOrLdapLoginId: OWNER.email, password: OWNER.password } }), "login");
const openAi = (await ok(await api.post(`${BASE}/rest/credentials`, {
  data: { name: "HaryAI (OpenAI-compatible)", type: "openAiApi", data: { apiKey: KEY, url: "https://api.haryai.com/v1" } },
}), "OpenAI credential")).data;

const page = await context.newPage();
page.setDefaultTimeout(30_000);
const pause = (ms = 1500) => page.waitForTimeout(ms);
const popper = () => page.locator('.el-popper:visible, [data-state="open"][role="listbox"], [data-state="open"][role="menu"], [data-state="open"][role="dialog"]');
async function choose(param, text) {
  await page.getByTestId(`parameter-input-${param}`).click();
  await pause(800);
  await popper().getByText(text, { exact: true }).first().click();
  await pause(600);
}
async function fail(error) {
  await page.screenshot({ path: `${OUT}/failure.png`, fullPage: true }).catch(() => {});
  const ids = await page.locator("[data-test-id]").evaluateAll((els) => [...new Set(els.filter((e) => e.offsetParent).map((e) => e.getAttribute("data-test-id")))]).catch(() => []);
  writeFileSync(`${OUT}/failure-test-ids.txt`, ids.join("\n"));
  throw error;
}

try {
  // 1. Install the package from npm.
  await page.goto(`${BASE}/settings/community-nodes`);
  await pause(2000);
  await page.getByTestId("empty-state").locator("button").or(page.getByRole("button", { name: "Install" })).first().click();
  await page.getByTestId("package-name-input").locator("input").or(page.locator('input[data-test-id="package-name-input"]')).first().fill(PACKAGE);
  await pause();
  await page.getByText("I understand the risks of installing unverified code").click();
  await pause();
  await page.getByRole("dialog").getByRole("button", { name: "Install", exact: true }).click();
  await page.getByTestId("community-package-card").filter({ hasText: PACKAGE }).waitFor({ timeout: 180_000 });
  await pause(3000);

  // 2. A new workflow with the HaryAI Seedance node.
  await page.goto(`${BASE}/workflow/new`);
  await pause(2000);
  await page.getByTestId("canvas-plus-button").click();
  await page.getByTestId("node-creator-search-bar").fill("HaryAI Seedance");
  await pause();
  await page.getByTestId("node-creator").getByTestId("item-iterator-item").filter({ hasText: "HaryAI Seedance" }).first().click();
  await pause();
  await page.getByTestId("node-creator").getByTestId("item-iterator-item").filter({ hasText: "Generate a video and wait for it" }).first().click();
  await pause(2000);

  // 3. A new HaryAI credential; saving it runs its test.
  const slot = page.getByTestId("node-credentials-empty-state").getByRole("button").first()
    .or(page.getByTestId("node-credentials-select"));
  await slot.first().click();
  if (await popper().getByText("Create new credential").isVisible().catch(() => false)) await popper().getByText("Create new credential").click();
  const modal = page.getByTestId("editCredential-modal");
  await modal.waitFor();
  await pause();
  await modal.getByTestId("parameter-input-apiKey").locator("input").fill(KEY);
  await pause();
  await page.getByTestId("credential-save-button").click();
  // n8n 3 tests the credential on save and closes the dialog when it passes;
  // reopen it to show the result (saving again reruns the test).
  await page.getByText("Credential successfully created").waitFor({ timeout: 60_000 });
  await pause(2000);
  await page.getByTestId("credential-edit-button").first().click();
  await page.getByTestId("editCredential-modal").waitFor();
  const tested = page.getByText("Connection tested successfully");
  if (!(await tested.isVisible({ timeout: 6000 }).catch(() => false))) {
    await page.getByTestId("credential-save-button").click();
  }
  await tested.waitFor({ timeout: 60_000 });
  await pause(4000);
  await page.getByTestId("editCredential-modal").locator("..").getByRole("button", { name: /close/i }).first().click().catch(() => page.keyboard.press("Escape"));
  await pause();

  // 4. The common action: a 4-second 480p clip with Seedance 2.0 mini.
  await page.getByTestId("parameter-input-prompt").locator("textarea").fill("A paper boat drifting on a rain puddle, close up, soft morning light");
  await pause();
  await choose("model", "Seedance 2.0 mini");
  await choose("resolution", "480p");
  const duration = page.getByTestId("parameter-input-duration").locator("input");
  await duration.fill("4");
  await duration.press("Tab");
  await pause(2000);
  if (DRY) {
    await page.screenshot({ path: `${OUT}/dry-configured.png` });
  } else {
    await page.getByTestId("node-execute-button").click();
    const output = page.getByTestId("output-panel");
    await output.getByText(/task_[A-Za-z0-9]+/).first().waitFor({ timeout: 300_000 });
    await pause(2500);
    await output.getByText("Binary", { exact: true }).click().catch(() => {});
    await pause(4000);
  }
  await page.getByTestId("ndv-close-button").click().catch(() => page.keyboard.press("Escape"));
  await pause();
  await page.keyboard.press("Control+s");
  await pause(1500);

  // 5. The node as an AI Agent tool: an agent on DeepSeek reads the task.
  const tasks = await (await fetch("https://api.haryai.com/api/v3/contents/generations/tasks?page_size=1", { headers: { Authorization: `Bearer ${KEY}` } })).json();
  const taskId = tasks.items?.[0]?.id ?? "task_example";
  const types = await ok(await api.get(`${BASE}/types/nodes.json`), "node types");
  const latest = (name) => Math.max(...types.filter((t) => t.name === name).flatMap((t) => [t.version].flat()));
  const haryai = (await ok(await api.get(`${BASE}/rest/credentials`), "credentials")).data.find((c) => c.type === "haryAiApi");
  const nodes = [
    { name: "When clicking ‘Execute workflow’", type: "n8n-nodes-base.manualTrigger", typeVersion: latest("n8n-nodes-base.manualTrigger"), position: [0, 0], parameters: {} },
    {
      name: "AI Agent", type: "@n8n/n8n-nodes-langchain.agent", typeVersion: latest("@n8n/n8n-nodes-langchain.agent"), position: [260, 0],
      parameters: { promptType: "define", text: `Check HaryAI video task ${taskId}: is it done, and what is the video link?`, options: {} },
    },
    {
      name: "DeepSeek (HaryAI)", type: "@n8n/n8n-nodes-langchain.lmChatOpenAi", typeVersion: latest("@n8n/n8n-nodes-langchain.lmChatOpenAi"), position: [180, 220],
      // Chat Completions: HaryAI's Responses replies lack annotations, which n8n's LangChain reads.
      parameters: { model: { __rl: true, mode: "id", value: "deepseek-flash" }, responsesApiEnabled: false, options: { maxTokens: 4096 } },
      credentials: { openAiApi: { id: openAi.id, name: openAi.name } },
    },
    {
      name: "HaryAI Seedance", type: `${PACKAGE}.haryAiSeedanceTool`, typeVersion: 1, position: [380, 220],
      parameters: { operation: "get", taskId: "={{ $fromAI('taskId', 'The HaryAI video task ID') }}" },
      credentials: { haryAiApi: { id: haryai.id, name: haryai.name } },
    },
  ];
  const connections = {
    [nodes[0].name]: { main: [[{ node: "AI Agent", type: "main", index: 0 }]] },
    "DeepSeek (HaryAI)": { ai_languageModel: [[{ node: "AI Agent", type: "ai_languageModel", index: 0 }]] },
    "HaryAI Seedance": { ai_tool: [[{ node: "AI Agent", type: "ai_tool", index: 0 }]] },
  };
  await page.goto(`${BASE}/workflow/new`);
  await pause(2000);
  await page.keyboard.press("Escape"); // the node panel a new workflow opens with
  await pause();
  await page.evaluate((text) => navigator.clipboard.writeText(text), JSON.stringify({ nodes, connections }));
  await page.mouse.click(500, 450);
  await page.keyboard.press("Control+v");
  await pause(1500);
  const skip = page.getByRole("button", { name: "Skip", exact: true });
  if (await skip.isVisible({ timeout: 3000 }).catch(() => false)) {
    await page.getByText("Don't show again").click().catch(() => {});
    await skip.click();
  }
  await page.locator('[data-test-id="canvas-node"][data-node-name="AI Agent"]').waitFor();
  await pause(2000);
  await page.keyboard.press("Shift+1"); // zoom to fit
  await pause(2000);
  // Show the tool's settings, then run.
  await page.locator('[data-test-id="canvas-node"][data-node-name="HaryAI Seedance"]').dblclick();
  await pause(4000);
  await page.getByTestId("ndv-close-button").click().catch(() => page.keyboard.press("Escape"));
  await pause();
  await page.getByTestId("execute-workflow-button").first().click();
  await page.locator('[data-test-id="canvas-node"][data-node-name="AI Agent"]').locator('[data-test-id="canvas-node-status-success"]').waitFor({ timeout: 120_000 })
    .catch(() => {});
  await pause(2000);
  await page.locator('[data-test-id="canvas-node"][data-node-name="AI Agent"]').dblclick();
  await pause(6000);
  await page.screenshot({ path: `${OUT}/agent.png` });
} catch (error) {
  await fail(error);
} finally {
  await context.close();
  await browser.close();
}
