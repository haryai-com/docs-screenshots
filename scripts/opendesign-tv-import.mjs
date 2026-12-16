// The second half of haryai-media's references/opendesign-tv.md: a clip made
// outside OpenDesign TV's settings (as haryai.mjs saves one) put on its
// canvas with its MCP tool opentv_import_asset, through its stdio MCP server.
// Run from the OpenDesign TV checkout; argv[2] is the mp4. Nothing is charged.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const clip = process.argv[2];
const transport = new StdioClientTransport({
  command: process.execPath, args: ['--experimental-strip-types', 'mcp/index.ts'],
  env: { ...process.env }, stderr: 'inherit',
});
const client = new Client({ name: 'haryai-check', version: '1.0.0' });
await client.connect(transport);
const call = async (name, args) => {
  const res = await client.callTool({ name, arguments: args });
  const text = res.content?.map(c => c.text ?? '').join('') ?? '';
  if (res.isError) throw new Error(`${name}: ${text.slice(0, 500)}`);
  try { return res.structuredContent ?? JSON.parse(text); } catch { return { text }; }
};
const tools = (await client.listTools()).tools.map(t => t.name);
console.log('import tool present:', tools.includes('opentv_import_asset'));
const created = await call('opentv_create_project', { name: 'HaryAI import check', kind: 'short-drama' });
const projectId = created.project?.id ?? created.id ?? created.projectId;
console.log('project', projectId);
const imported = await call('opentv_import_asset', { projectId, sourcePath: clip, createNode: true, nodeLabel: 'HaryAI clip' });
console.log('imported', JSON.stringify(imported).slice(0, 400));
const canvas = await call('opentv_get_canvas', { projectId });
const nodes = canvas.canvas?.nodes ?? canvas.nodes ?? [];
const node = nodes.find(n => n.type === 'video' && JSON.stringify(n).includes('HaryAI clip'));
console.log(node ? `ok   video node on the canvas: ${node.id}` : `FAIL no video node; nodes: ${JSON.stringify(nodes).slice(0, 400)}`);
await client.close();
process.exit(node ? 0 : 1);
