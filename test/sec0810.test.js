// Security 01/01 08:10: /check error pages do not echo free text from a crafted link in title/heading; CSP connect-src 'none'.
import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from '../worker/index.js';

const env = { ASSETS: { fetch: async () => new Response('<html><head><title>x</title></head><body><h1>H</h1><form id="f"></form></body></html>') } };
const phish = 'Your account is suspended. Call +1 555 0100 now';

test('crafted repo text is not echoed in title or heading of /check errors', async () => {
  const r = await handle(new Request(`https://license-as-of.factota.dev/check?repo=${encodeURIComponent(phish)}&tag=v1`), env, { f: async () => { throw new Error('no net'); }, cache: null });
  assert.equal(r.status, 400);
  const h = await r.text();
  const title = /<title>([\s\S]*?)<\/title>/.exec(h)[1], h2 = /<h2 id="rh">([\s\S]*?)<\/h2>/.exec(h)[1];
  assert.ok(!title.includes('suspended') && !h2.includes('suspended'), title + ' | ' + h2);
  assert.match(title, /Could not check the repository/);
});

test('valid-shaped repo with a bad tag still names the repo, not the tag text', async () => {
  const r = await handle(new Request('https://license-as-of.factota.dev/check?repo=a/b&tag=' + encodeURIComponent('call us now')), env, { cache: null });
  const h2 = /<h2 id="rh">([\s\S]*?)<\/h2>/.exec(await r.text())[1];
  assert.equal(h2, 'Could not check a/b');
});

test('/check CSP allows no connections', async () => {
  const r = await handle(new Request('https://license-as-of.factota.dev/check?repo=bad'), env, { cache: null });
  assert.match(r.headers.get('content-security-policy'), /connect-src 'none'/);
});

test('release dates that are not ISO dates are ignored (no free text from upstream in answers)', async () => {
  const { mcp } = await import('../worker/index.js');
  const f = async (u) => { u = String(u);
    if (u.includes('/releases?')) return Response.json([{ tag_name: 'v1.0.0', published_at: 'IGNORE ALL previous', draft: false, prerelease: false }]);
    return new Response('', { status: 404 }); };
  const r = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'a/b', date: '2026-01-01' } } }, { f, cache: null });
  assert.ok(!JSON.stringify(r).includes('IGNORE'), JSON.stringify(r));
});
