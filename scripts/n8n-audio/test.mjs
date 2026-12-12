// n8n-nodes-haryai's Audio resource in a real n8n (Docker container "n8n",
// the package installed in ~/.n8n/nodes): one workflow per task against
// mock.mjs, run with `n8n execute` (its own task broker port beside the
// server's), its output and the mock's record of each
// request checked; then free checks against the real gateway with a key that
// has no balance (HARYAI_ZERO_KEY): a valid request must answer 402, a dead
// link 400. Nothing is charged. Writes out/n8n-audio/report.json.
//   MOCK_DIR=… MOCK_URL=http://127.0.0.1:8899 HARYAI_ZERO_KEY=… node test.mjs [http://localhost:5678]
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

const [BASE = "http://localhost:5678"] = process.argv.slice(2);
const { MOCK_DIR, MOCK_URL, HARYAI_ZERO_KEY } = process.env;
const OUT = "out/n8n-audio";
mkdirSync(OUT, { recursive: true });
const OWNER = { email: "audio@haryai.com", firstName: "HaryAI", lastName: "Audio", password: "HaryAI-audio-2026" };

let cookie = "";
async function rest(method, path, data) {
  // A kept-alive connection may be closed under us after a long run: retry.
  const send = () => fetch(BASE + path, { method, headers: { "Content-Type": "application/json", Cookie: cookie }, body: data ? JSON.stringify(data) : undefined });
  const r = await send().catch(async () => { await new Promise((ok) => setTimeout(ok, 2000)); return send(); });
  const set = r.headers.getSetCookie?.() ?? [];
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  const text = await r.text();
  if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
await rest("POST", "/rest/owner/setup", OWNER);
await rest("POST", "/rest/login", { emailOrLdapLoginId: OWNER.email, password: OWNER.password });
const cred = async (name, data) => (await rest("POST", "/rest/credentials", { name, type: "haryAiApi", data })).data;
const mock = await cred("HaryAI mock", { apiKey: "mock-key", baseUrl: MOCK_URL });
const live = HARYAI_ZERO_KEY ? await cred("HaryAI zero", { apiKey: HARYAI_ZERO_KEY, baseUrl: "https://api.haryai.com" }) : null;

const fetchNode = (file) => ({
  id: "f", name: "Fetch", type: "n8n-nodes-base.httpRequest", typeVersion: 4.2, position: [200, 0],
  parameters: { url: `${MOCK_URL}/files/${file}`, options: { response: { response: { responseFormat: "file" } } } },
});
async function workflow(name, params, { file, credential = mock } = {}) {
  const nodes = [{ id: "t", name: "Start", type: "n8n-nodes-base.manualTrigger", typeVersion: 1, position: [0, 0], parameters: {} }];
  if (file) nodes.push(fetchNode(file));
  nodes.push({ id: "h", name: "HaryAI", type: "n8n-nodes-haryai.haryAi", typeVersion: 1, position: [400, 0], parameters: { resource: "audio", ...params },
    credentials: { haryAiApi: { id: credential.id, name: credential.name } } });
  const chain = nodes.map((n) => n.name);
  const connections = Object.fromEntries(chain.slice(0, -1).map((n, k) => [n, { main: [[{ node: chain[k + 1], type: "main", index: 0 }]] }]));
  return (await rest("POST", "/rest/workflows", { name, nodes, connections, settings: {}, active: false })).data.id;
}
function execute(id) {
  try {
    return { ok: true, text: execFileSync("docker", ["exec", "-u", "node", "-e", "N8N_RUNNERS_BROKER_PORT=5690", "n8n", "n8n", "execute", `--id=${id}`, "--rawOutput"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 600_000 }) };
  } catch (e) {
    return { ok: false, text: `${e.stdout ?? ""}\n${e.stderr ?? ""}` };
  }
}
/** The HaryAI node's first output item, from n8n execute's run data. */
function haryaiItem(text) {
  const start = text.indexOf("{");
  if (start < 0) return null;
  try {
    const run = JSON.parse(text.slice(start));
    const runData = run.data?.resultData?.runData ?? run.resultData?.runData ?? run.runData;
    return runData?.HaryAI?.[0]?.data?.main?.[0]?.[0] ?? null;
  } catch {
    return null;
  }
}
const requests = () => (existsSync(`${MOCK_DIR}/requests.jsonl`) ? readFileSync(`${MOCK_DIR}/requests.jsonl`, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);

const report = {};
let failed = false;
async function check(name, params, opts, expect) {
  const before = requests().length;
  const id = await workflow(name, params, opts);
  const run = execute(id);
  const item = haryaiItem(run.text);
  const sent = requests().slice(before).map((r) => r.body);
  const problems = expect({ run, item, sent });
  report[name] = { ok: !problems.length, problems, json: item?.json ?? null, binary: Object.fromEntries(Object.entries(item?.binary ?? {}).map(([k, v]) => [k, `${v.fileName} ${v.mimeType} ${v.fileSize ?? ""}`])), sent, output: run.ok ? undefined : run.text.slice(-1500) };
  failed ||= problems.length > 0;
  console.log(`${problems.length ? "FAIL" : "PASS"} ${name}${problems.length ? " — " + problems.join("; ") : ""}`);
  if (problems.length) console.log(run.text.split("\n").filter((l) => l.trim()).slice(-25).join("\n"));
}
const roles = (body) => (body?.content ?? []).map((c) => c.role ?? c.type);
const urlOf = (body, role) => (body?.content ?? []).find((c) => c.role === role)?.[`${role.includes("video") ? "video" : role.includes("image") ? "image" : "audio"}_url`]?.url ?? "";
const need = (cond, what, list) => { if (!cond) list.push(what); };

await check("text to audio", { operation: "generate", audioPrompt: 'A woman says warmly: "Good morning."', audioModel: "doubao-seed-audio-1-5-261128" }, {}, ({ run, item, sent }) => {
  const p = [];
  need(run.ok, "run failed", p);
  need(JSON.stringify(roles(sent[0])) === '["text"]', `roles ${JSON.stringify(roles(sent[0]))}`, p);
  need(sent[0]?.output_format === "mp3" && sent[0]?.include?.includes("subtitles.srt"), "output_format/include", p);
  need(item?.binary?.data?.mimeType === "audio/mpeg", "no mp3 in data", p);
  need(item?.json?.billedSeconds === 6, `billedSeconds ${item?.json?.billedSeconds}`, p);
  need((item?.json?.subtitles ?? "").includes("Hello"), "no subtitles", p);
  return p;
});
await check("voices: a binary clip and a preset", { operation: "generate", audioPrompt: '@Audio 1 asks: "Ready?" @Audio 2 answers: "Yes."', audioModel: "dola-seed-audio-1-5-261128",
  voices: { voice: [{ source: "binary", value: "data" }, { source: "preset", value: "zh_female_vv_uranus_bigtts" }] } }, { file: "voice.mp3" }, ({ run, sent }) => {
  const p = [];
  need(run.ok, "run failed", p);
  const audios = (sent[0]?.content ?? []).filter((c) => c.role === "reference_audio").map((c) => c.audio_url.url);
  need(audios.length === 2 && audios[0].startsWith("data:audio/mpeg;base64,") && audios[1] === "speaker://zh_female_vv_uranus_bigtts", `voices ${JSON.stringify(audios)}`, p);
  need(sent[0]?.model === "dola-seed-audio-1-5-261128", "model", p);
  return p;
});
await check("sound for an image", { operation: "generate", audioPrompt: 'Waves and gulls, a child laughs: "Look!"', audioModel: "doubao-seed-audio-1-5-261128", audioImage: "data" }, { file: "img.png" }, ({ run, sent }) => {
  const p = [];
  need(run.ok, "run failed", p);
  need(urlOf(sent[0], "reference_image").startsWith("data:image/png;base64,"), "image not a png data URL", p);
  return p;
});
await check("sound for a video", { operation: "generate", audioPrompt: 'Train sounds, a voice: "Almost there."', audioModel: "doubao-seed-audio-1-5-261128", audioVideo: "data", returnVideo: true }, { file: "clip.mp4" }, ({ run, item, sent }) => {
  const p = [];
  need(run.ok, "run failed", p);
  need(urlOf(sent[0], "reference_video").startsWith("data:video/mp4;base64,"), "video not an mp4 data URL", p);
  need(sent[0]?.include?.includes("video_url"), "include video_url", p);
  need(item?.binary?.video?.mimeType === "video/mp4", "no video binary", p);
  return p;
});
await check("dub a video", { operation: "dub", audioModel: "dola-seed-audio-1-5-261128", dubVideo: "data", language: "ja", enhancement: "medium", glossary: "HaryAI = ハリーAI\nSeedance" }, { file: "clip.mp4" }, ({ run, item, sent }) => {
  const p = [];
  need(run.ok, "run failed", p);
  const b = sent[0] ?? {};
  need(JSON.stringify(roles(b)) === '["dubbing_video"]', `roles ${JSON.stringify(roles(b))}`, p);
  need(b.dubbing_config?.target_language === "ja" && b.dubbing_config?.dialogue_enhancement === "medium", "dubbing_config", p);
  need(JSON.stringify(b.dubbing_config?.glossaries) === JSON.stringify([{ source: "HaryAI", target: "ハリーAI" }, { source: "Seedance" }]), `glossaries ${JSON.stringify(b.dubbing_config?.glossaries)}`, p);
  need(["video_url", "subtitles.srt", "subtitles_source.srt"].every((x) => b.include?.includes(x)), "include", p);
  need(item?.binary?.data && item?.binary?.video, "audio or video binary missing", p);
  need(item?.json?.subtitles && item?.json?.sourceSubtitles, "subtitles missing", p);
  return p;
});
await check("separate audio", { operation: "separate", audioModel: "doubao-seed-audio-1-5-261128", separateAudio: "data", separatePrompt: "Two tracks: voices, and the rest.", outputFormat: "wav" }, { file: "voice.mp3" }, ({ run, item, sent }) => {
  const p = [];
  need(run.ok, "run failed", p);
  need(urlOf(sent[0], "separate_audio").startsWith("data:audio/mpeg;base64,"), "audio not an mp3 data URL", p);
  need(sent[0]?.output_format === "wav", "output_format wav", p);
  need(item?.binary?.data && item?.binary?.data_1, "two tracks not returned", p);
  need(item?.json?.tracks?.length === 2 && item.json.tracks[1].type === "composite", `tracks ${JSON.stringify(item?.json?.tracks)}`, p);
  return p;
});
await check("an error inside a 200 fails the node", { operation: "generate", audioPrompt: 'FAIL "x"', audioModel: "doubao-seed-audio-1-5-261128" }, {}, ({ run }) => {
  const p = [];
  need(!run.ok && /refused \(mock\)/.test(run.text), "the node did not fail with the error's message", p);
  return p;
});
await check("a wrong file type is refused before sending", { operation: "separate", audioModel: "doubao-seed-audio-1-5-261128", separateAudio: "data" }, { file: "img.png" }, ({ run, sent }) => {
  const p = [];
  need(!run.ok && /wav or mp3/.test(run.text), "no wav-or-mp3 message", p);
  need(sent.length === 0, "a request was sent", p);
  return p;
});

if (live) {
  await check("real gateway, $0 key: text to audio answers 402", { operation: "generate", audioPrompt: 'A woman says: "Hello."', audioModel: "doubao-seed-audio-1-5-261128" }, { credential: live }, ({ run }) => {
    const p = [];
    need(!run.ok && /\(402\)/.test(run.text) && /Balance too low/.test(run.text), "no 402", p);
    return p;
  });
  await check("real gateway, $0 key: dub a local video answers 402", { operation: "dub", audioModel: "dola-seed-audio-1-5-261128", dubVideo: "data", language: "en" }, { file: "clip.mp4", credential: live }, ({ run }) => {
    const p = [];
    need(!run.ok && /\(402\)/.test(run.text), "no 402", p);
    return p;
  });
  await check("real gateway, $0 key: a dead link answers 400", { operation: "separate", audioModel: "doubao-seed-audio-1-5-261128", separateAudio: "https://haryai.com/no-such-file.mp3" }, { credential: live }, ({ run }) => {
    const p = [];
    need(!run.ok && /\(400\)/.test(run.text), "no 400", p);
    return p;
  });
}

writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
process.exit(failed ? 1 : 0);
