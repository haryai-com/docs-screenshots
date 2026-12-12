// Two mocks for the dsh-audio workflow, no cost:
// - a chat model (OpenAI chat completions, streamed or not) on <llm port>:
//   its first answer calls generate_audio with the arguments in TOOL_ARGS;
//   once a tool result comes back it answers with that result as text.
//   Every request body is written to out/dsh-audio/llm-NN.json.
// - a HaryAI gateway on <gateway port>: /v1/models with one audio model,
//   Seed Audio's synchronous POST (spaces first, then the JSON), and the
//   files it links to. The POST body goes to out/dsh-audio/gateway-NN.json.
//   node scripts/dsh/audio-mock.mjs <llm port> <gateway port>
import { createServer } from "node:http";
import { mkdirSync, writeFileSync } from "node:fs";

const [llmPort, gwPort] = process.argv.slice(2).map(Number);
const OUT = "out/dsh-audio";
mkdirSync(OUT, { recursive: true });
const toolArgs = JSON.parse(process.env.TOOL_ARGS ?? "{}");
let llmN = 0, gwN = 0;
const read = async (req) => { const c = []; for await (const x of req) c.push(x); return Buffer.concat(c).toString(); };

createServer(async (req, res) => {
  const raw = await read(req);
  const body = raw ? JSON.parse(raw) : {};
  writeFileSync(`${OUT}/llm-${String(++llmN).padStart(2, "0")}.json`, JSON.stringify({ url: req.url, body }, null, 1));
  if (!req.url.endsWith("/chat/completions")) { res.end(JSON.stringify({ data: [{ id: "mock-model", object: "model" }] })); return; }
  const tool = [...(body.messages ?? [])].reverse().find((m) => m.role === "tool");
  const text = tool ? `TOOL RESULT: ${typeof tool.content === "string" ? tool.content : JSON.stringify(tool.content)}` : undefined;
  const call = tool ? undefined : { id: "call_1", type: "function", function: { name: "generate_audio", arguments: JSON.stringify(toolArgs) } };
  if (body.stream) {
    res.writeHead(200, { "content-type": "text/event-stream" });
    const chunk = (delta, finish = null) => res.write(`data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: "mock-model", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
    chunk({ role: "assistant" });
    if (call) chunk({ tool_calls: [{ index: 0, ...call }] }); else chunk({ content: text });
    chunk({}, call ? "tool_calls" : "stop");
    res.write(`data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model: "mock-model", choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })}\n\n`);
    res.end("data: [DONE]\n\n");
  } else {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: "c", object: "chat.completion", created: 0, model: "mock-model", choices: [{ index: 0, message: { role: "assistant", content: text ?? null, ...(call ? { tool_calls: [call] } : {}) }, finish_reason: call ? "tool_calls" : "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }));
  }
}).listen(llmPort, "127.0.0.1");

createServer(async (req, res) => {
  const raw = await read(req);
  const base = `http://127.0.0.1:${gwPort}`;
  if (req.url === "/v1/models") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: [{ id: "dola-seed-audio-1-5-261128", kind: "audio", name: "Seed Audio 1.5 Unlock", references: { audio: 6, image: 1, video: 1 }, price: { perSecond: { t2a: 0.0023, dubbing: 0.0092 } } }] }));
  } else if (req.url === "/api/v3/contents/generations") {
    const body = JSON.parse(raw);
    const n = String(++gwN).padStart(2, "0");
    writeFileSync(`${OUT}/gateway-${n}.json`, JSON.stringify({ ...body, content: body.content.map((c) => JSON.parse(JSON.stringify(c).replace(/base64,[A-Za-z0-9+/=]{40,}/g, (m) => `base64,<${m.length} chars>`))) }, null, 1));
    res.writeHead(200, { "content-type": "application/json" });
    res.write("   \n");
    setTimeout(() => res.end(JSON.stringify({ id: "mock-1", content: { audios: [{ url: `${base}/f/a.mp3` }], video_url: `${base}/f/v.mp4`, subtitles: [{ format: "srt", url: `${base}/f/s.srt` }], subtitles_source: [{ format: "srt", url: `${base}/f/src.srt` }] }, usage: { duration_ms: 4086, final_duration_ms: 4086 } })), 1500);
  } else {
    res.setHeader("content-type", req.url.endsWith(".mp4") ? "video/mp4" : "application/octet-stream");
    res.end(`mock file ${req.url}\n`);
  }
}).listen(gwPort, "127.0.0.1");
