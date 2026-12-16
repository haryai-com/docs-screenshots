import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { promisify } from "node:util";
const root = new URL("../", import.meta.url);
const imp = (path) => import(new URL(path, root));
const { videoTaskBody, runVideoTask } = await imp("dsh-plugin-haryai/lib/haryai.js");
const { videoRequest, framesOnly } = await imp("chrome-extension/src/api.js");
const { profileOf } = await imp("beeftv-plugin-haryai/client/profiles.js");
const { native, extractUsage, extractUsageOnComplete } = await imp("newapi-plugin-haryai/plugin.js");
const catalog = JSON.parse(await readFile(new URL("fixtures/kling/catalog.json", root)));
assert.equal(catalog.models.length, 2);
const out = new URL("out/kling/", root);
await mkdir(out, { recursive: true });
const run = promisify(execFile);
const bodies = [];
const server = createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.url === "/models.json") res.end(JSON.stringify(catalog));
  else if (req.url === "/v1/models") res.end(JSON.stringify({ data: catalog.models }));
  else { res.statusCode = 404; res.end("{}"); }
});
try {
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const origin = "http://127.0.0.1:" + server.address().port;
  for (const model of catalog.models) {
    const r = await run("node", [new URL("plugins/skills/haryai-media/scripts/haryai.mjs", root).pathname,
      "video", "--model", model.id, "--prompt", "Paper boat on water", "--seconds", "3", "--resolution", "480p", "--dry-run"],
    { env: { ...process.env, HARYAI_KEY: "sk-local-fixture", HARYAI_CATALOG_URL: origin + "/models.json", HARYAI_BASE_URL: origin, HARYAI_POLL_SECONDS: "0.01" } });
    assert.match(r.stdout, /POST .*\/api\/v3\/contents\/generations\/tasks/);
    const cli = JSON.parse(r.stdout.slice(r.stdout.indexOf("\n{", r.stdout.indexOf("POST "))).trim());
    assert.equal(cli.model, model.id);
    assert.equal(cli.generate_audio, true);
    bodies.push({ client: "haryai-media", body: cli });
    // --ref on a model with no reference images stops before anything is sent.
    const refused = await run("node", [new URL("plugins/skills/haryai-media/scripts/haryai.mjs", root).pathname,
      "video", "--model", model.id, "--prompt", "Paper boat", "--seconds", "3", "--resolution", "480p", "--dry-run",
      "--ref", new URL("fixtures/kling/catalog.json", root).pathname],
    { env: { ...process.env, HARYAI_KEY: "sk-local-fixture", HARYAI_CATALOG_URL: origin + "/models.json", HARYAI_BASE_URL: origin } }).then(() => null, (e) => e);
    assert.ok(refused, "haryai-media --ref was accepted on " + model.id);
    assert.match(refused.stderr + refused.stdout, /takes no reference images/);
    const body = videoTaskBody({ api: model.api, model: model.id, prompt: "Paper boat on water",
      duration: 3, resolution: "1080p", ratio: "16:9", generateAudio: model.audio === "always" });
    const used = await runVideoTask({
      api: model.api, apiKey: "fixture", body, baseURL: origin, pollIntervalMs: 1,
      fetch: async (url, request) => {
        if (request.method === "POST") {
          assert.equal(new URL(url).pathname, "/api/v3/contents/generations/tasks");
          bodies.push({ client: "DeepSeek Harness", body: JSON.parse(request.body) });
          return Response.json({ id: "task_fixture" });
        }
        return Response.json({ status: "succeeded", content: { video_url: origin + "/clip.mp4" }, usage: { output_duration: "3" } });
      },
    });
    assert.equal(used.taskId, "task_fixture");
    const browser = videoRequest(model, { prompt: "Paper boat on water", image: "https://example.com/frame.png",
      width: 1920, height: 1080, seconds: 3, resolution: "1080p" });
    assert.match(browser.url, /\/api\/v3\/contents\/generations\/tasks$/);
    assert.equal(browser.body.model, model.id);
    assert.equal(browser.body.generate_audio, true);
    bodies.push({ client: "Chrome extension", body: browser.body });
    assert.equal(framesOnly(model), true);
    const asRef = videoRequest(model, { prompt: "Paper boat", image: "https://example.com/frame.png",
      width: 1920, height: 1080, seconds: 3, resolution: "480p", role: "reference_image" });
    assert.equal(asRef.body.content[1].role, "first_frame");
    const beef = profileOf(model);
    assert.equal(beef.displayName, model.name);
    assert.equal(beef.protocol, "volcengine-ark-video");
    assert.equal(beef.capabilityConfig.video.generateAudio.default, true);
    assert.equal(beef.capabilityConfig.video.generateAudio.supported, false);
    assert.equal(beef.capabilityConfig.video.references.maxImages, 2);
    assert.equal(beef.capabilityConfig.video.operations.includes("reference_to_video"), false);
    const relay = native.createTask({ body: { kind: "json", value: body } });
    const ctx = { model: model.id, upstreamModel: model.id, requestBody: relay.requestBody };
    assert.deepEqual(extractUsage(ctx), { seconds: 3, resolution: "1080P" });
    assert.deepEqual(extractUsageOnComplete(ctx, null, { status: "succeeded", usage: { output_duration: "5" } }), { seconds: 5 });
  }
  console.log("Kling request and response checks passed on both editions");
} finally {
  await writeFile(new URL("bodies.json", out), JSON.stringify(bodies, null, 2));
  server.close();
}
