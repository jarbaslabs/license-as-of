import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../worker/index.js';

const call = async (method) => {
  const points = [];
  const env = { USO: { writeDataPoint: (p) => points.push(p) } };
  const req = new Request('https://license-as-of.factota.dev/mcp', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'probe/1' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method }) });
  await handle(req, env, {});
  return points.map((p) => p.blobs[1]);
};

test('spec MCP methods outside our features are named in the counter', async () => {
  for (const m of ['resources/read', 'prompts/get', 'sampling/createMessage', 'roots/list', 'tasks/list']) assert.deepEqual(await call(m), [m]);
});

test('off-spec method names are never stored', async () => {
  assert.deepEqual(await call('hashicorp/terraform'), ['other']);
  assert.deepEqual(await call('Resources/Read'), ['other']);
});
