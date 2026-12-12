// A mock of HaryAI's Seed Audio endpoint for n8n-nodes-haryai's audio
// resource: GET /v1/models (two audio cards), POST /api/v3/contents/generations
// (spaces before the JSON, as the gateway sends; a prompt with FAIL gets an
// error inside a 200), and the files in <dir> under /files/. Each request body
// is appended to <dir>/requests.jsonl.
//   node mock.mjs <dir> <port>
import { appendFileSync, readFileSync } from "node:fs";
import { createServer } from "node:http";

const [dir, port] = process.argv.slice(2);
const base = `http://127.0.0.1:${port}`;
const card = (id, name) => ({ id, kind: "audio", name, bestFor: "Speech, sound effects and music.", seconds: { max: 360 }, references: { audio: 6, image: 1, video: 1 } });
createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", () => {
    if (req.method === "GET" && req.url === "/v1/models") {
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify({ data: [card("doubao-seed-audio-1-5-261128", "Seed Audio 1.5"), card("dola-seed-audio-1-5-261128", "Seed Audio 1.5 Unlock")] }));
    }
    if (req.method === "GET" && req.url.startsWith("/files/")) {
      try { return res.end(readFileSync(`${dir}/${req.url.slice(7).split("?")[0]}`)); } catch { res.statusCode = 404; return res.end(); }
    }
    if (req.method === "POST" && req.url === "/api/v3/contents/generations") {
      const body = JSON.parse(raw);
      const short = JSON.parse(JSON.stringify(body, (k, v) => (typeof v === "string" && v.startsWith("data:") ? `${v.slice(0, v.indexOf(","))},<${v.length} chars>` : v)));
      appendFileSync(`${dir}/requests.jsonl`, JSON.stringify({ auth: req.headers.authorization ? "Bearer …" : null, body: short }) + "\n");
      const roles = (body.content || []).map((c) => c.role).filter(Boolean);
      const text = (body.content || []).find((c) => c.type === "text")?.text || "";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.write("   \n  ");
      setTimeout(() => {
        if (text.includes("FAIL")) return res.end(JSON.stringify({ error: { code: "InvalidParameter", message: "The prompt was refused (mock)." } }));
        const f = (name) => `${base}/files/${name}?X-Tos-Expires=86400`;
        const content = {};
        if (roles.includes("separate_audio")) content.audios = [{ url: f("out.mp3"), type: "speaker", description: "All voices" }, { url: f("out.mp3"), type: "composite", description: "Music and effects" }];
        else content.audios = [{ url: f("out.mp3") }];
        if ((body.include || []).includes("video_url")) content.video_url = f("clip.mp4");
        if ((body.include || []).includes("subtitles.srt")) content.subtitles = [{ format: "srt", url: f("out.srt") }];
        if ((body.include || []).includes("subtitles_source.srt")) content.subtitles_source = [{ format: "srt", url: f("out.srt") }];
        res.end(JSON.stringify({ id: "021mock" + Date.now(), model: body.model, created: 1, content, output_format: body.output_format, usage: { duration_ms: 5040, final_duration_ms: 5000 } }));
      }, 1500);
      return;
    }
    res.statusCode = 404;
    res.end();
  });
}).listen(Number(port), "127.0.0.1");
