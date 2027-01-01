import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, mcp, validate, ipKey } from '../worker/index.js';
import * as F from './fixtures.js';
import { step, Limiter } from '../worker/limiter.js';

// Fake Durable Object namespace: success decided by a function, or by the real Limiter class with in-memory storage.
const fakeNS = (decide) => ({ idFromName: (k) => k, get: (k) => ({ fetch: async (u) => Response.json({ success: await decide(k, Number(new URL(u).searchParams.get('n'))) }) }) });
const realNS = () => { const objs = new Map(); return { idFromName: (k) => k, get: (k) => {
  if (!objs.has(k)) { const m = new Map(); objs.set(k, new Limiter({ storage: { get: async (x) => m.get(x), put: async (x, v) => m.set(x, v) } })); }
  return { fetch: (u) => objs.get(k).fetch(new Request(u)) }; } }; };

// Fake GitHub: Terraform v1.6.0 LICENSE + release date.
const gh = async (url) => {
  const u = String(url);
  if (u === 'https://raw.githubusercontent.com/hashicorp/terraform/refs/tags/v1.6.0/LICENSE') return new Response(F.terraform160);
  if (u.endsWith('/releases/tags/v1.6.0')) return Response.json({ published_at: '2023-10-04T15:00:00Z', html_url: 'https://github.com/hashicorp/terraform/releases/tag/v1.6.0' });
  if (u.endsWith('/commits/refs/tags/v1.6.0')) return Response.json({ commit: { committer: { date: '2023-10-04T10:00:00Z' } }, html_url: 'https://github.com/x' });
  return new Response('nope', { status: 404 });
};
const deps = { f: gh, cache: null };
const env = { ASSETS: { fetch: async () => new Response('asset') } };
const req = (path, init) => new Request('https://license-as-of.jarbaslabs.dev' + path, init);

test('validate rejects bad input', () => {
  assert.equal(validate({ repo: 'hashicorp/terraform', tag: 'v1.6.0' }), null);
  assert.ok(validate({ repo: 'x', tag: 'v1' }));
  assert.ok(validate({ repo: 'a/b', tag: '../x' }));
  assert.ok(validate({ repo: 'a/b', tag: 'v1', date: '2026-13-45' }));
  assert.ok(validate({ repo: 'a/b', tag: 'v1', path: '../../etc' }));
});

test('GET /api/asof answers Terraform 1.6.0', async () => {
  const r = await handle(req('/api/asof?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30'), env, deps);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  const j = await r.json();
  assert.equal(j.license_on_date, 'BUSL-1.1');
  assert.equal(j.change_date, '2027-10-04');
  assert.equal(j.change_license, 'MPL-2.0');
});

test('GET /api/asof 400 on bad input, 404 when tag missing', async () => {
  assert.equal((await handle(req('/api/asof?repo=bad'), env, deps)).status, 400);
  assert.equal((await handle(req('/api/asof?repo=a/b&tag=v9'), env, deps)).status, 404);
});

test('MCP initialize, tools/list, tools/call, notification', async () => {
  const init = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, deps);
  assert.equal(init.result.serverInfo.name, 'license-as-of');
  const list = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, deps);
  assert.equal(list.result.tools[0].name, 'license_as_of');
  const call = await mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'hashicorp/terraform', tag: 'v1.6.0', date: '2027-10-05' } } }, deps);
  assert.equal(call.result.structuredContent.license_on_date, 'MPL-2.0');
  assert.equal(await mcp({ jsonrpc: '2.0', method: 'notifications/initialized' }, deps), null);
  const bad = await mcp({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'x' } } }, deps);
  assert.equal(bad.result.isError, true);
  assert.equal((await mcp({ jsonrpc: '2.0', id: 5, method: 'nope' }, deps)).error.code, -32601);
});

test('POST /mcp over HTTP, notification gives 202, other paths go to assets', async () => {
  const r = await handle(req('/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }), env, deps);
  assert.equal((await r.json()).result.tools.length, 1);
  const n = await handle(req('/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }), env, deps);
  assert.equal(n.status, 202);
  assert.equal(await (await handle(req('/'), env, deps)).text(), 'asset');
});

test('validate rejects dot-only repo parts; initialize negotiates a known version', async () => {
  assert.ok(validate({ repo: '../..', tag: 'v1' }));
  assert.ok(validate({ repo: 'a/.', tag: 'v1' }));
  assert.equal(validate({ repo: 'vercel/next.js', tag: 'v1' }), null);
  const i = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2099-01-01' } }, deps);
  assert.equal(i.result.protocolVersion, '2025-06-18');
});

test('serves MCP Registry HTTP auth key', async () => {
  const r = await handle(req('/.well-known/mcp-registry-auth'), env, deps);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /^v=MCPv1; k=ed25519; p=[A-Za-z0-9+\/]{43}=$/);
});

test('security: bad shapes do not crash, batch and body are capped, date does not bust the cache', async () => {
  const i = await mcp({ jsonrpc: '2.0', id: 1, method: 'initialize', params: null }, deps);
  assert.equal(i.result.serverInfo.name, 'license-as-of');
  const arr = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: ['a/b'], tag: 'v1' } } }, deps);
  assert.equal(arr.result.isError, true);
  assert.equal((await mcp([1], deps)).error.code, -32600);
  const call = (id) => ({ jsonrpc: '2.0', id, method: 'ping' });
  const big = await handle(req('/mcp', { method: 'POST', body: JSON.stringify(Array.from({ length: 11 }, (_, k) => call(k))) }), env, deps);
  assert.equal(big.status, 400);
  const ok = await handle(req('/mcp', { method: 'POST', body: JSON.stringify([call(1), { jsonrpc: '2.0', id: 2, method: 'initialize', params: null }]) }), env, deps);
  assert.equal((await ok.json()).length, 2);
  const huge = await handle(req('/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping', pad: 'x'.repeat(70000) }) }), env, deps);
  assert.equal(huge.status, 413);
  // cache keyed by repo/tag/path only: a second date is answered without new GitHub calls
  const store = new Map(); let calls = 0;
  const cache = { match: async (k) => store.get(k.url)?.clone(), put: async (k, r) => { store.set(k.url, r); } };
  const f = async (u) => { calls++; return gh(u); };
  const a = await handle(req('/api/asof?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30'), env, { f, cache });
  const n = calls;
  const b = await handle(req('/api/asof?repo=hashicorp/terraform&tag=v1.6.0&date=2027-10-05'), env, { f, cache });
  assert.equal(calls, n);
  assert.equal((await a.json()).license_on_date, 'BUSL-1.1');
  assert.equal((await b.json()).license_on_date, 'MPL-2.0');
});

test('rate limit: lookups past the per-IP limit get 429, each tools/call in a batch counts, non-lookups pass', async () => {
  let left = 2;
  const limited = { ...env, LIMITER: fakeNS((k, n) => (left -= n) >= 0) };
  const call = (id) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'bad' } } });
  const post = (b) => handle(req('/mcp', { method: 'POST', body: JSON.stringify(b) }), limited, deps);
  assert.equal((await post([call(1), call(2)])).status, 200);
  const r = await post(call(3));
  assert.equal(r.status, 429);
  assert.equal(r.headers.get('Retry-After'), '60');
  assert.equal((await r.json()).id, 3);
  assert.equal((await post({ jsonrpc: '2.0', id: 4, method: 'tools/list' })).status, 200);
  assert.equal((await handle(req('/api/asof?repo=hashicorp/terraform&tag=v1.6.0'), limited, deps)).status, 429);
  assert.equal((await handle(req('/api/asof?repo=bad'), limited, deps)).status, 400);
  assert.equal(r.headers.get('X-Content-Type-Options'), 'nosniff');
});

test('rate limit key: IPv6 grouped by /64, oversized batch rejected before counting, notifications not counted', async () => {
  assert.equal(ipKey('203.0.113.9'), '203.0.113.9');
  assert.equal(ipKey('2001:db8:1:2:aaaa::1'), ipKey('2001:0db8:0001:0002:ffff:1:2:3'));
  assert.equal(ipKey('2001:db8::1'), '2001:db8:0:0::/64');
  assert.notEqual(ipKey('2001:db8:1:2::1'), ipKey('2001:db8:1:3::1'));
  assert.equal(ipKey(null), 'unknown');
  let n = 0;
  const counting = { ...env, LIMITER: fakeNS((k, c) => { n += c; return true; }) };
  const call = (id) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'bad' } } });
  const post = (b) => handle(req('/mcp', { method: 'POST', body: JSON.stringify(b) }), counting, deps);
  assert.equal((await post(Array.from({ length: 50 }, (_, i) => call(i)))).status, 400);
  assert.equal(n, 0);
  const note = { jsonrpc: '2.0', method: 'tools/call', params: {} };
  assert.equal((await post([note, call(1)])).status, 200);
  assert.equal(n, 1);
});

test('security: huge or newline-bomb license files are capped and parse fast', async () => {
  const { readCapped, MAX_TEXT, fetchFacts, answer } = await import('../src/fetch.js');
  const big = new Response('a'.repeat(5 * 1024 * 1024));
  assert.equal((await readCapped(big)).length, MAX_TEXT);
  const bomb = async (url) => String(url).includes('raw.githubusercontent') ? new Response('x\n' + '\n'.repeat(1024 * 1024)) : Response.json({ published_at: '2023-01-01T00:00:00Z', html_url: 'https://github.com/x' });
  const t0 = Date.now();
  const facts = await fetchFacts({ repo: 'evil/repo', tag: 'v1', paths: [] }, bomb);
  assert.ok(facts.lic.text.length <= MAX_TEXT);
  answer(facts, '2026-12-30');
  assert.ok(Date.now() - t0 < 1000, `took ${Date.now() - t0} ms`);
});

test('limiter: real Limiter caps 20 per IP per minute, per key, batch counted at once, window resets; fails open on error', async () => {
  const lim = { ...env, LIMITER: realNS() };
  const q = '/api/asof?repo=hashicorp/terraform&tag=v1.6.0';
  const from = (ip) => req(q, { headers: { 'cf-connecting-ip': ip } });
  const codes = [];
  for (let i = 0; i < 22; i++) codes.push((await handle(from('203.0.113.9'), lim, deps)).status);
  assert.deepEqual(codes.slice(0, 20), Array(20).fill(200));
  assert.deepEqual(codes.slice(20), [429, 429]);
  assert.equal((await handle(from('203.0.113.10'), lim, deps)).status, 200);
  assert.equal((await handle(from('2001:db8:1:2::1'), lim, deps)).headers.get('X-RateLimit-Status'), null);
  // pure step: window, batch, no counting of refused attempts
  let r = step(undefined, 15, 1000); assert.ok(r.success);
  r = step(r.state, 10, 2000); assert.equal(r.success, false); assert.equal(r.state.count, 15);
  r = step(r.state, 5, 3000); assert.ok(r.success); assert.equal(r.state.count, 20);
  r = step(r.state, 1, 61_000); assert.ok(r.success); assert.equal(r.state.count, 1);
  r = step({ start: 9e15, count: 20 }, 1, 1000); assert.ok(r.success); // clock went back: new window
  const broken = { ...env, LIMITER: { idFromName: () => 'x', get: () => ({ fetch: async () => { throw new Error('boom'); } }) } };
  assert.equal((await handle(req(q), broken, deps)).status, 200);
});

test('MCP warns that quoted license text is untrusted', async () => {
  const list = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, deps);
  assert.match(list.result.tools[0].description, /untrusted/);
  assert.deepEqual(list.result.tools[0].annotations, { title: 'License as of a date', readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true });
  const r = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'hashicorp/terraform', tag: 'v1.6.0', date: '2026-12-30' } } }, deps);
  assert.match(r.result.content[0].text, /untrusted text from the repository/);
});

test('limiter: counts in memory, never touches DO storage (allowed or denied: no account-wide write quota burned)', async () => {
  let ops = 0;
  const lim = new Limiter({ storage: { get: async () => { ops++; }, put: async () => { ops++; } } });
  for (let i = 0; i < 20; i++) assert.ok((await (await lim.fetch(new Request('https://limiter/?n=1'))).json()).success);
  for (let i = 0; i < 50; i++) assert.equal((await (await lim.fetch(new Request('https://limiter/?n=1'))).json()).success, false);
  assert.equal(ops, 0);
  assert.equal(step({ start: 0, count: 20 }, 1, 60_001).success, true); // new window
});

test('commit date from the keyless Atom feed when api.github.com is rate limited', async () => {
  const { fetchTagDate, parseCommitAtom } = await import('../src/fetch.js');
  const sha = 'b4d07277a6c5318bb50d3b94bbd6135dccb4c601';
  const feed = `<feed><updated>2023-09-22T20:53:10Z</updated><entry><id>tag:github.com,2008:Grit::Commit/${sha}</id>
    <link type="text/html" rel="alternate" href="https://github.com/hashicorp/vault/commit/${sha}"/><updated>2023-09-22T20:53:10Z</updated></entry>
    <entry><updated>2023-09-01T00:00:00Z</updated></entry></feed>`;
  assert.deepEqual(parseCommitAtom(feed), { date: '2023-09-22', source: `https://github.com/hashicorp/vault/commit/${sha}`, sha, kind: 'commit' });
  assert.equal(parseCommitAtom('<feed></feed>'), null);
  assert.equal(parseCommitAtom('<entry><updated>' + 'x'.repeat(200000)), null);
  // hostile link shapes never reach the answer as 'source'; huge inputs stay fast
  const bad = (h) => parseCommitAtom(`<entry><updated>2024-01-01T00:00:00Z</updated><link href="${h}/commit/${sha}"/></entry>`).source;
  for (const h of ['https://github.com/\\\\evil.com/x', 'https://github.com/a/b/c', 'https://github.com/a b/c', 'https://github.com/a/b?x=<s>', 'https://evil.com/a/b']) assert.equal(bad(h), null, h);
  const t0 = Date.now();
  for (const s of ['<entry>' + '<link href="https://github.com/'.repeat(7000), '<entry>' + '<updated>2024-01-01T'.repeat(10000), '<entry>' + 'Grit::Commit/'.repeat(16000)]) parseCommitAtom(s);
  assert.ok(Date.now() - t0 < 500, 'regexes stay linear');
  const calls = [];
  const f = async (u) => { calls.push(u); return u.includes('api.github.com') ? new Response('{}', { status: 403 }) : new Response(feed); };
  const d = await fetchTagDate('hashicorp/vault', 'v1.15.0', f);
  assert.equal(d.date, '2023-09-22'); assert.equal(d.kind, 'commit');
  assert.equal(calls.filter((u) => u.includes('api.github.com')).length, 1, 'only the release call hits the API');
  // feed missing + API limited = clear rate-limit error
  const g = async (u) => new Response('{}', { status: u.includes('api.github.com') ? 403 : 404 });
  await assert.rejects(fetchTagDate('hashicorp/vault', 'v1.15.0', g), /rate limit/);
  // release earlier than commit wins
  const h = async (u) => u.includes('/releases/') ? new Response(JSON.stringify({ published_at: '2023-09-20T00:00:00Z', html_url: 'https://github.com/x/y/releases/tag/v1' })) : u.includes('api.github.com') ? new Response('{}', { status: 403 }) : new Response(feed);
  assert.equal((await fetchTagDate('x/y', 'v1', h)).kind, 'release');
});

test('MCP body without content-length is cut at 64 KB (streamed, 31/12)', async () => {
  const { readBody } = await import('../worker/index.js');
  let sent = 0;
  const stream = new ReadableStream({ pull(c) { if (sent > 5e6) return c.close(); sent += 16384; c.enqueue(new Uint8Array(16384).fill(32)); } });
  const r = new Request('https://x/mcp', { method: 'POST', body: stream, duplex: 'half' });
  await assert.rejects(readBody(r, 64 * 1024), RangeError);
  assert.ok(sent < 200000, `read ${sent} bytes`);
  assert.equal(await readBody(new Request('https://x/', { method: 'POST', body: '{"a":"é"}' }), 64 * 1024), '{"a":"é"}');
});

test('usage counter: door, method, outcome and UA token only, never the query or IP', async () => {
  const { uaToken, count } = await import('../worker/index.js');
  assert.equal(uaToken('python-httpx/0.28.1'), 'python-httpx');
  assert.equal(uaToken('Mozilla/5.0 (X11)'), 'Mozilla');
  assert.equal(uaToken('license-as-of-action/1'), 'license-as-of-action');
  assert.equal(uaToken(''), '(empty)');
  assert.equal(uaToken('<script>alert(1)</script>'), 'scriptalert');
  assert.equal(uaToken('a'.repeat(100)).length, 32);
  const pts = [];
  const e2 = { ...env, USO: { writeDataPoint: (p) => pts.push(p) } };
  const ua = { headers: { 'user-agent': 'node' } };
  await handle(req('/mcp', { method: 'POST', ...ua, body: JSON.stringify([{ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 3, method: 'evil/secret-repo' }]) }), e2, deps);
  await handle(req('/mcp', { method: 'POST', ...ua, body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'bad' } } }) }), e2, deps);
  await handle(req('/api/asof?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30', ua), e2, deps);
  await handle(req('/api/asof?repo=bad', ua), e2, deps);
  const rows = pts.map((p) => p.blobs.join(' '));
  assert.deepEqual(rows, ['mcp initialize ok node', 'mcp tools/list ok node', 'mcp notification none node', 'mcp other error node', 'mcp tools/call tool-error node', 'api lookup ok node', 'api lookup bad-input node']);
  assert.ok(!JSON.stringify(pts).includes('terraform') && !JSON.stringify(pts).includes('secret-repo'));
  // a broken binding never breaks the request
  const e3 = { ...env, USO: { writeDataPoint: () => { throw new Error('x'); } } };
  assert.equal((await handle(req('/api/asof?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30'), e3, deps)).status, 200);
});
