// A stand-in for api.haryai.com on the runner (the workflow points the name at
// 127.0.0.1 and trusts this certificate): /v1/models from the plugin's own
// model list, DashScope's create and task replies in the gateway's shape, and
// a short clip as the result. Every request is written to <out>/NNN-*.json.
// No key is checked and nothing reaches HaryAI.
import { createServer } from "node:https";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export async function startMock({ key, cert, out, models, clip }) {
  mkdirSync(out, { recursive: true });
  const polls = new Map();
  const records = [];
  let n = 0;
  let tasks = 0;
  const server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      let body = raw;
      try { body = raw ? JSON.parse(raw) : undefined; } catch {}
      const headers = { ...req.headers };
      if (headers.authorization) headers.authorization = headers.authorization.replace(/^(Bearer )?.+$/, "$1<present>");
      const url = new URL(req.url, "https://api.haryai.com");
      const record = { n: ++n, method: req.method, path: url.pathname, headers, body };
      records.push(record);
      writeFileSync(join(out, `${String(n).padStart(3, "0")}-${req.method}-${url.pathname.replace(/[^a-z0-9]+/gi, "_").slice(0, 60)}.json`), JSON.stringify(record, null, 2));
      // The gateway answers browsers' preflights (the plugin's /v1/models call
      // runs in BeefTV's webview).
      const cors = { "access-control-allow-origin": req.headers.origin || "*", "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, OPTIONS" };
      if (req.method === "OPTIONS") { res.writeHead(204, cors); return res.end(); }
      const json = (status, value) => { res.writeHead(status, { "content-type": "application/json", ...cors }); res.end(JSON.stringify(value)); };
      if (req.method === "GET" && url.pathname === "/v1/models") return json(200, { object: "list", data: models });
      if (req.method === "POST" && url.pathname === "/api/v1/services/aigc/video-generation/video-synthesis") {
        const id = `mock-${++tasks}`;
        polls.set(id, 0);
        return json(200, { request_id: `req-${id}`, output: { task_id: id, task_status: "PENDING" } });
      }
      const task = url.pathname.match(/^\/api\/v1\/tasks\/([^/]+)$/);
      if (req.method === "GET" && task) {
        const id = task[1];
        if (!polls.has(id)) return json(200, { request_id: "r", output: { task_id: id, task_status: "UNKNOWN" } });
        const count = polls.get(id) + 1;
        polls.set(id, count);
        if (count < 2) return json(200, { request_id: `req-${id}`, output: { task_id: id, task_status: "RUNNING" } });
        return json(200, {
          request_id: `req-${id}`,
          output: { task_id: id, task_status: "SUCCEEDED", video_url: `https://api.haryai.com/mock/video/${id}.mp4` },
          usage: { input_video_duration: 0, output_video_duration: 3, duration: 3, SR: 720 },
        });
      }
      if (req.method === "GET" && url.pathname.startsWith("/mock/video/")) {
        const data = readFileSync(clip);
        res.writeHead(200, { "content-type": "video/mp4", "content-length": data.length });
        return res.end(data);
      }
      json(404, { code: "NotFound", message: `mock has no ${req.method} ${url.pathname}` });
    });
  });
  await new Promise((resolve, reject) => server.listen(443, "127.0.0.1", resolve).on("error", reject));
  return { server, records };
}
