// Security review 31/12 10:05: JSON-RPC id shapes and internal error messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, mcp, idOk, publicError } from '../worker/index.js';

const env = { ASSETS: { fetch: async () => new Response('<html><body><main></main></body></html>') } };
const post = (body, deps = { f: async () => new Response('', { status: 404 }), cache: null }) =>
  handle(new Request('https://x/mcp', { method: 'POST', body, headers: { 'content-type': 'application/json' } }), env, deps);

test('MCP: a 30k-deep id does not crash the Worker (was an uncaught RangeError: 500)', async () => {
  const deep = '['.repeat(30000) + ']'.repeat(30000);
  const r = await post(`{"jsonrpc":"2.0","id":${deep},"method":"ping"}`);
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.id, null); assert.equal(j.error.code, -32600);
});

test('MCP: ids must be string (<=256), number or null; valid ones are echoed', async () => {
  for (const id of [{ a: 1 }, [1], true, 'x'.repeat(257)]) {
    const j = await mcp({ jsonrpc: '2.0', id, method: 'ping' });
    assert.equal(j.id, null); assert.equal(j.error.code, -32600);
  }
  for (const id of [1, 'abc', null, 'x'.repeat(256)]) assert.deepEqual((await mcp({ jsonrpc: '2.0', id, method: 'ping' })).id, id);
  assert.equal(idOk(Infinity), false);
});

test('internal errors (fetch TypeError) never reach the caller: 502 generic on API, /check and MCP', async () => {
  const deps = { f: async () => { throw new TypeError('connect ECONNREFUSED 10.0.0.1:443 internal-detail'); }, cache: null };
  for (const u of ['https://x/api/asof?repo=a/b&tag=v1', 'https://x/check?repo=a/b&tag=v1']) {
    const r = await handle(new Request(u), env, deps);
    assert.equal(r.status, 502); assert.doesNotMatch(await r.text(), /ECONNREFUSED|internal-detail/);
  }
  const r = await post(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'a/b', tag: 'v1' } } }), deps);
  const t = await r.text();
  assert.match(t, /"isError": true/); assert.doesNotMatch(t, /ECONNREFUSED|internal-detail/);
  // asof.js's own license-text messages still pass, as before.
  assert.equal(publicError(new Error('FSL/FCL needs the publish date')).message, 'FSL/FCL needs the publish date');
});
