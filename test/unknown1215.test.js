// 31/12 12:15 (pedido da segurança 11:50): github.com 503/429 on the commit feed + no license file in either pass
// answered 404 'the tag exists' and stayed 10 min in the negative cache. Now 502 (not cached); hints match the ref kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchLicenseAtTag } from '../src/fetch.js';
import { validate } from '../worker/index.js';

const R = 'acme/nolicense';
const fake = (atomStatus) => async (u) => {
  u = String(u);
  if (u.startsWith('https://github.com/')) {
    if (u.includes('/commits/refs/tags/')) return new Response(atomStatus === 200 ? '<feed/>' : 'x', { status: atomStatus === 'tagmiss' ? 404 : atomStatus });
    if (u.includes('/commits/')) return new Response('<feed/>', { status: 200 }); // bare name exists (branch)
  }
  return new Response('Not Found', { status: 404 });
};

test('feed 503 and no license anywhere: 502, not a cached 404 with a wrong hint', async () => {
  await assert.rejects(fetchLicenseAtTag(R, 'v1.0.0', [], fake(503)), (e) => e.status === 502 && !/tag exists/.test(JSON.stringify(e.extra || {})));
});

test('feed 429 likewise: 502', async () => {
  await assert.rejects(fetchLicenseAtTag(R, 'v1.0.0', [], fake(429)), (e) => e.status === 502);
});

test('tag exists without license: 404 hint says the tag exists', async () => {
  await assert.rejects(fetchLicenseAtTag(R, 'v1.0.0', [], fake(200)), (e) => e.status === 404 && /the tag exists/.test(e.extra.hint));
});

test('branch without license: 404 hint says ref, not tag', async () => {
  await assert.rejects(fetchLicenseAtTag(R, 'main', [], fake('tagmiss')), (e) => e.status === 404 && /the ref exists/.test(e.extra.hint) && !/the tag exists/.test(e.extra.hint));
});

test("tag '.' or '...' is refused", () => {
  assert.match(String(validate({ repo: 'hashicorp/terraform', tag: '.' })), /git tag name/);
  assert.match(String(validate({ repo: 'hashicorp/terraform', tag: '...' })), /git tag name/);
  assert.equal(validate({ repo: 'hashicorp/terraform', tag: 'v1.6.0' }), null);
});

test('in the browser (no CORS on github.com) a miss is a 404 that claims nothing about GitHub, not a 502', async () => {
  globalThis.window = {};
  try {
    await assert.rejects(fetchLicenseAtTag(R, 'v9.9.9', [], async () => new Response('Not Found', { status: 404 })),
      (e) => e.status === 404 && /may not exist/.test(e.extra.hint) && !/unavailable|tag exists/.test(e.message + e.extra.hint));
  } finally { delete globalThis.window; }
});
