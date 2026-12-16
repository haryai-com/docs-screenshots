// n8n-nodes-haryai's video node against stubbed HTTP: what it sends for Kling.
// Run from the cloned package directory after npm run build.
const assert = require('node:assert/strict');
const { executeVideo, videoProperties } = require(process.cwd() + '/dist/nodes/HaryAi/video.js');
async function run(params) {
  const sent = [];
  const ctx = {
    getInputData: () => [{ json: {} }],
    getNodeParameter: (n, i, d) => (n in params ? params[n] : d),
    getCredentials: async () => ({ baseUrl: 'https://api.haryai.com/api/v3' }),
    getNode: () => ({ name: 'x', type: 'x', typeVersion: 1, parameters: {} }),
    continueOnFail: () => true,
    helpers: { httpRequestWithAuthentication: async (_c, req) => {
      if (req.url.endsWith('/v1/models')) return { data: [] };
      if (req.method === 'GET') return { status: 'failed', error: 'stub' };
      sent.push(req.body); return { id: 't1' };
    } },
  };
  const out = await executeVideo.call(ctx);
  return { sent, out: out[0].map((o) => o.json) };
}
(async () => {
  const base = { maxWait: 1, operation: 'submit', prompt: 'a', ratio: '16:9', resolution: '480p', duration: 3, generateAudio: false, returnLastFrame: true, images: {}, media: {} };
  for (const model of ['kling-4.5-preview-cn', 'kling-4.5-preview']) {
    const gen = await run({ ...base, model });
    assert.equal(gen.sent.length, 1);
    assert.equal(gen.sent[0].duration, 3);
    assert.equal(gen.sent[0].generate_audio, true);
    assert.equal('return_last_frame' in gen.sent[0], false);
    const fin = await run({ ...base, model, operation: 'final', taskId: 'd1' });
    assert.deepEqual(fin.sent[0], { model, content: [{ type: 'draft_task', draft_task: { id: 'd1' } }] });
    const ref = await run({ ...base, model, images: { image: [{ url: 'https://x/y.png', role: 'reference_image' }] } });
    assert.equal(ref.sent.length, 0);
    assert.match(ref.out[0].error, /takes no reference images/);
    const frames = await run({ ...base, model, images: { image: [{ url: 'https://x/a.png', role: 'first_frame' }, { url: 'https://x/b.png', role: 'last_frame' }] } });
    assert.deepEqual(frames.sent[0].content.slice(1).map((c) => c.role), ['first_frame', 'last_frame']);
  }
  const seedance = await run({ ...base, model: 'full', duration: 4 });
  assert.equal(seedance.sent[0].return_last_frame, true);
  const p = Object.fromEntries(videoProperties.map((x) => [x.name, x]));
  assert.equal(p.duration.typeOptions.minValue <= 3, true);
  assert.deepEqual(p.returnLastFrame.displayOptions.hide.model, ['kling-4.5-preview-cn', 'kling-4.5-preview']);
  console.log('n8n Kling checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
