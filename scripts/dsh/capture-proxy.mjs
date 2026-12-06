// A recording proxy for one probe: forwards /v1/* to api.haryai.com and
// writes each request body (no headers, so no key) to out/capture/NN.json,
// with the upstream status. node scripts/dsh/capture-proxy.mjs [port]
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";
const port = Number(process.argv[2] ?? 8787);
mkdirSync("out/capture", { recursive: true });
let n = 0;
createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const id = String(++n).padStart(2, "0");
  const up = await fetch(`https://api.haryai.com${req.url}`, { method: req.method, headers: { authorization: req.headers.authorization ?? "", "content-type": req.headers["content-type"] ?? "application/json", accept: req.headers.accept ?? "*/*" }, body: req.method === "GET" ? undefined : body });
  writeFileSync(`out/capture/${id}.json`, JSON.stringify({ url: req.url, status: up.status, body: body.length ? JSON.parse(body.toString()) : null }, null, 1));
  res.writeHead(up.status, { "content-type": up.headers.get("content-type") ?? "application/json" });
  const reader = up.body.getReader();
  let tail = "";
  for (;;) { const { done, value } = await reader.read(); if (done) break; res.write(value); tail = (tail + Buffer.from(value).toString()).slice(-2000); }
  writeFileSync(`out/capture/${id}.tail.txt`, tail);
  res.end();
}).listen(port, "127.0.0.1");
