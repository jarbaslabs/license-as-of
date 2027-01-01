import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcp } from '../worker/index.js';

test('probe list methods return empty lists, not method not found', async () => {
  assert.deepEqual((await mcp({ jsonrpc: '2.0', id: 1, method: 'resources/list' })).result, { resources: [] });
  assert.deepEqual((await mcp({ jsonrpc: '2.0', id: 2, method: 'resources/templates/list' })).result, { resourceTemplates: [] });
  assert.deepEqual((await mcp({ jsonrpc: '2.0', id: 3, method: 'prompts/list' })).result, { prompts: [] });
  assert.equal((await mcp({ jsonrpc: '2.0', id: 4, method: 'resources/read', params: { uri: 'x' } })).error.code, -32601);
  const init = await mcp({ jsonrpc: '2.0', id: 5, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.deepEqual(init.result.capabilities, { tools: {} });
});
