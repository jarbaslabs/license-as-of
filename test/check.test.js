// GET /check: the home form without JavaScript, rendered on the server (31/12 07:20).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handle, mcp } from '../worker/index.js';
import { esc } from '../worker/page.js';
import * as F from './fixtures.js';

const HOME = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
const env = { ASSETS: { fetch: async () => new Response(HOME, { headers: { 'Content-Type': 'text/html' } }) } };
const req = (p) => new Request('https://license-as-of.jarbaslabs.dev' + p);
const MPL = `Copyright (c) 2014 HashiCorp, Inc.\n\nMozilla Public License, version 2.0\n\n1. Definitions\n`;
const EVIL = `<script>alert(1)</script> "quoted" & 'x' <img src=x onerror=alert(2)>\n\nPermission is hereby granted, free of charge, to any person\n`;
const rel = (tag, published) => ({ tag_name: tag, published_at: `${published}T12:00:00Z`, created_at: `${published}T08:00:00Z`, html_url: `https://github.com/hashicorp/vault/releases/tag/${tag}`, draft: false, prerelease: false });

function fakeGh() {
  const calls = [];
  const f = async (url) => {
    const u = String(url); calls.push(u);
    if (u.startsWith('https://api.github.com/repos/hashicorp/vault/releases?per_page=100&page=1')) return Response.json([rel('v1.15.0', '2023-09-26'), rel('v1.14.2', '2023-08-30')]);
    if (u === 'https://raw.githubusercontent.com/hashicorp/vault/refs/tags/v1.14.2/LICENSE') return new Response(MPL);
    if (u === 'https://github.com/hashicorp/vault/commits/refs/tags/v1.14.2.atom') return new Response('<feed><entry><updated>2023-08-24T08:00:00Z</updated></entry></feed>');
    if (u === 'https://raw.githubusercontent.com/evil/repo/refs/tags/v1.0.0/LICENSE') return new Response(EVIL);
    if (u === 'https://github.com/evil/repo/commits/refs/tags/v1.0.0.atom') return new Response('<feed><entry><updated>2024-01-02T00:00:00Z</updated></entry></feed>');
    if (u === 'https://raw.githubusercontent.com/hashicorp/terraform/refs/tags/v1.6.0/LICENSE') return new Response(F.terraform160);
    if (u === 'https://github.com/hashicorp/terraform/commits/refs/tags/v1.6.0.atom') return new Response('<feed><entry><updated>2023-10-04T12:00:00Z</updated></entry></feed>');
    if (u === 'https://github.com/hashicorp/terraform/commits/refs/tags/v9.9.9.atom') return new Response('Not Found', { status: 404 });
    if (u === 'https://github.com/hashicorp/terraform/tags.atom') return new Response('<feed><entry><title>v1.17.3</title><updated>2026-12-07T14:06:57Z</updated></entry><entry><title>&lt;b&gt;evil&lt;/b&gt;</title><updated>2026-12-01T00:00:00Z</updated></entry></feed>');
    return new Response('nope', { status: 404 });
  };
  return { f, calls };
}
const body = async (r) => { const h = await r.text(); return { h, main: h.slice(h.indexOf('<main>')) }; };

test('GET /check without JS: 200 HTML, result above the form, form filled, noindex, canonical home, short cache, no cookie', async () => {
  const { f } = fakeGh();
  const r = await handle(req('/check?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30'), env, { f, cache: null });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/html/);
  assert.equal(r.headers.get('cache-control'), 'public, max-age=300');
  assert.equal(r.headers.get('set-cookie'), null);
  assert.match(r.headers.get('x-robots-tag'), /noindex/);
  const { h, main } = await body(r);
  assert.match(h, /<meta name="robots" content="noindex, follow">/);
  assert.match(h, /<link rel="canonical" href="https:\/\/license-as-of\.jarbaslabs\.dev\/">/);
  assert.match(h, /<title>hashicorp\/terraform@v1\.6\.0 on 2026-12-30: BUSL-1\.1 \| License As-Of<\/title>/);
  assert.match(main, /<h2 id="rh">hashicorp\/terraform@v1\.6\.0 on 2026-12-30: BUSL-1\.1<\/h2>/);
  assert.match(main, /Change Date: <strong>2027-10-04<\/strong> \(not yet\), then MPL-2\.0/);
  assert.match(main, /<a href="https:\/\/raw\.githubusercontent\.com\/hashicorp\/terraform\/refs\/tags\/v1\.6\.0\/LICENSE">License file at v1\.6\.0<\/a>/);
  assert.match(main, /<blockquote>/);
  assert.ok(main.indexOf('id="result"') < main.indexOf('<form id="f"'), 'result comes before the form');
  assert.ok(!main.includes('class="lead"'), 'lead dropped on result pages so the answer sits above the fold');
  assert.ok(main.indexOf('id="result"') < 400, 'result starts right after the H1');
  assert.match(main, /<form id="f" method="get" action="\/check">/);
  assert.match(main, /name="tag" value="v1\.6\.0"/);
  assert.match(main, /name="date" type="date" value="2026-12-30"/);
  assert.ok(!/name="tag"[^>]*required/.test(main), 'tag is optional');
  assert.match(main, /href="\/api\/asof\?repo=hashicorp%2Fterraform&amp;tag=v1\.6\.0&amp;date=2026-12-30"/);
});

test('/check escapes hostile license quotes and query values', async () => {
  const { f } = fakeGh();
  const r = await handle(req('/check?repo=evil/repo&tag=v1.0.0&date=2026-01-01'), env, { f, cache: null });
  assert.equal(r.status, 200);
  const { main } = await body(r);
  assert.ok(!main.includes('<script>alert'), 'no raw script from the quote');
  assert.ok(!main.includes('<img src=x'), 'no raw img from the quote');
  assert.ok(main.includes('&lt;script&gt;alert(1)&lt;/script&gt; &quot;quoted&quot; &amp; &#39;x&#39;'));
  // hostile query values fail validation and come back escaped in the form
  const bad = await handle(req('/check?repo=' + encodeURIComponent('"><script>x()</script>') + '&tag=' + encodeURIComponent('v1"onfocus=alert(1) x="') + '&date=' + encodeURIComponent('<b>')), env, { f, cache: null });
  assert.equal(bad.status, 400);
  const b = await body(bad);
  assert.ok(!b.h.includes('<script>x()'), 'repo escaped everywhere, title included');
  assert.ok(!b.main.includes('"onfocus='), 'tag cannot break out of the value attribute');
  assert.ok(!b.main.includes('<b>'));
  assert.match(b.main, /role="alert"/);
  assert.match(b.main, /Enter the repository as owner\/name, for example hashicorp\/terraform\./);
  assert.match(b.main, /<input name="repo" required value="[^"]*" aria-invalid="true" aria-describedby="err"/);
  assert.match(b.main, /<p id="err">/);
  assert.equal(esc(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});

test('/check: empty tag resolves by date; empty date means today (UTC, server)', async () => {
  const { f } = fakeGh();
  const r = await handle(req('/check?repo=hashicorp/vault&tag=&date=2023-09-01&path='), env, { f, cache: null });
  assert.equal(r.status, 200);
  const { main } = await body(r);
  assert.match(main, /No tag given: used <strong>v1\.14\.2<\/strong>\. How: /);
  assert.match(main, /hashicorp\/vault@v1\.14\.2 on 2023-09-01: MPL-2\.0/);
  assert.match(main, /No Change Date: this license does not convert\./);
  assert.match(main, /name="tag" value=""/);
  const today = new Date().toISOString().slice(0, 10);
  const t = await handle(req('/check?repo=hashicorp/terraform&tag=v1.6.0&date='), env, { f, cache: null });
  assert.equal(t.status, 200);
  const tb = await body(t);
  assert.ok(tb.main.includes(`hashicorp/terraform@v1.6.0 on ${today}:`));
  assert.ok(tb.main.includes(`name="date" type="date" value="${today}"`));
});

test('/check errors: 404 with tag links, 429 with Retry-After, 503 with minutes and Retry-After', async () => {
  const { f } = fakeGh();
  const r = await handle(req('/check?repo=hashicorp/terraform&tag=v9.9.9&date=2026-12-30'), env, { f, cache: null });
  assert.equal(r.status, 404);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const { main } = await body(r);
  assert.match(main, /<p id="err">Tag v9\.9\.9 was not found in hashicorp\/terraform\.<\/p>/);
  assert.match(main, /Pick one of these tags, or clear the Tag field to use the release published on or before the date\./);
  assert.ok(!/send an existing tag|omit tag|date=YYYY/.test(main), 'API hint stays in the JSON');
  assert.match(main, /<ul class="tags"><li><a href="\/check\?repo=hashicorp%2Fterraform&amp;tag=v1\.17\.3&amp;date=2026-12-30">v1\.17\.3<\/a><\/li><\/ul>/);
  assert.ok(!main.includes('<b>evil'), 'hostile tag names from the feed never render');

  const limited = { ...env, LIMITER: { idFromName: (k) => k, get: () => ({ fetch: async () => Response.json({ success: false }) }) } };
  const l = await handle(req('/check?repo=hashicorp/terraform&tag=v1.6.0'), limited, { f, cache: null });
  assert.equal(l.status, 429);
  assert.equal(l.headers.get('retry-after'), '60');
  assert.match((await body(l)).main, /Wait one minute, then press the button again/);

  const now = Math.floor(Date.now() / 1000);
  const q = async (url) => {
    const u = String(url);
    if (u.includes('/releases?')) return new Response('{}', { status: 403, headers: { 'x-ratelimit-reset': String(now + 300) } });
    if (u === 'https://github.com/hashicorp/terraform/tags.atom') return new Response('<feed><entry><title>v1.17.2</title><updated>2026-11-11T11:56:51Z</updated></entry></feed>');
    return new Response('', { status: 404 });
  };
  const s = await handle(req('/check?repo=hashicorp/terraform&date=2026-11-20'), env, { f: q, cache: null });
  assert.equal(s.status, 503);
  assert.ok(Number(s.headers.get('retry-after')) >= 290);
  const sm = (await body(s)).main;
  assert.match(sm, /Try again in about 5 minutes, or enter a tag/);
  assert.match(sm, /<a href="\/check\?repo=hashicorp%2Fterraform&amp;tag=v1\.17\.2&amp;date=2026-11-20">v1\.17\.2<\/a>/);
});

test('/check works with a broken assets binding (fallback page) and refuses POST', async () => {
  const { f } = fakeGh();
  const broken = { ASSETS: { fetch: async () => { throw new Error('down'); } } };
  const r = await handle(req('/check?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30'), broken, { f, cache: null });
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /noindex/); assert.match(h, /BUSL-1\.1/); assert.match(h, /action="\/check"/);
  assert.equal((await handle(new Request('https://license-as-of.jarbaslabs.dev/check', { method: 'POST' }), env, { f })).status, 405);
});

test('home: with JS the check runs in the browser (/home.js), /check only without JS; tag not required', () => {
  assert.match(HOME, /<form id="f" method="get" action="\/check">/);
  assert.ok(!/name="tag"[^>]*required/.test(HOME));
  assert.ok(!/name="date"[^>]*required/.test(HOME));
  assert.match(HOME, /<script type="module" src="\/home\.js"><\/script>/);
  assert.match(HOME, /<div id="out" aria-live="polite"><\/div>/);
  const js = readFileSync(new URL('../src/home.js', import.meta.url), 'utf8');
  assert.match(js, /addEventListener\('submit'/); assert.match(js, /preventDefault\(\)/);
  assert.match(js, /from '\.\/fetch\.js'/); assert.ok(!/fetch\(['`]\/(api|check)/.test(js), 'no call to our server');
  assert.ok(!/innerHTML/.test(js), 'GitHub text only through textContent');
});

test('privacy text covers both paths, and nothing more than the code does', () => {
  const how = HOME.match(/<p>Privacy\.[\s\S]*?<\/p>/)[0];
  assert.match(how, /With JavaScript on, the check runs in your browser/);
  assert.match(how, /straight from GitHub, and your query is not sent to us/);
  assert.match(how, /Without JavaScript, or when you open a shared \/check link, the query goes through our server/);
  assert.match(how, /cache for up to 1 day/);
  assert.match(how, /We do not store who asked, and there are no cookies/);
});

test('/check pages carry no analytics beacon (the query string stays out of analytics)', async () => {
  const withBeacon = HOME.replace('<!--BEACON-->', `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"x"}'></script>`);
  const env2 = { ASSETS: { fetch: async () => new Response(withBeacon) } };
  const { f } = fakeGh();
  for (const q of ['/check?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30', '/check?repo=hashicorp/terraform&tag=v9.9.9&date=2026-12-30', '/check?repo=bad']) {
    const r = await handle(req(q), env2, { f, cache: null });
    const h = await r.text();
    assert.ok(!/cloudflareinsights/.test(h), q);
    assert.ok(!/cloudflareinsights/.test(r.headers.get('content-security-policy')), q);
    assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  }
});

test('MCP tool has an outputSchema; structuredContent still repeated as JSON in the text', async () => {
  const { f } = fakeGh();
  const list = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, { f, cache: null });
  const s = list.result.tools[0].outputSchema;
  assert.equal(s.type, 'object');
  assert.deepEqual(s.required, ['repo', 'tag', 'query_date', 'license_on_date']);
  const call = await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: 'hashicorp/terraform', tag: 'v1.6.0', date: '2026-12-30' } } }, { f, cache: null });
  const sc = call.result.structuredContent;
  for (const k of s.required) assert.ok(k in sc, k);
  for (const [k, v] of Object.entries(s.properties)) {
    if (!(k in sc)) continue;
    const types = [].concat(v.type), t = sc[k] === null ? 'null' : Array.isArray(sc[k]) ? 'array' : Number.isInteger(sc[k]) ? 'integer' : typeof sc[k];
    assert.ok(types.includes(t), `${k}: ${t} not in ${types}`);
  }
  assert.ok(call.result.content[0].text.endsWith(JSON.stringify(sc)));
});

test('design r2: code wraps at 390 px, and home.js clears the server result and syncs the /check URL', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  assert.match(html, /code\s*\{\s*overflow-wrap:\s*anywhere/);
  const js = readFileSync(new URL('../src/home.js', import.meta.url), 'utf8');
  assert.match(js, /getElementById\('result'\)\?\.remove\(\)/);
  assert.match(js, /location\.pathname === '\/check'\) history\.replaceState/);
});

test('design r4: JS result has proof links (GitHub only), quotes, JSON in <details>; errors sync URL and offer /check on quota', async () => {
  const { readFileSync } = await import('node:fs');
  const js = readFileSync(new URL('../src/home.js', import.meta.url), 'utf8');
  assert.match(js, /el\('details'\)/);
  assert.match(js, /el\('blockquote', s\)/);
  assert.match(js, /GH\.test\(url\)/);
  assert.match(js, /catch \(err\)[\s\S]*history\.replaceState\(null, '', `\/check\?\$\{asked\}`\)/);
  assert.match(js, /rate limit[\s\S]*Run this check on our server instead/);
  assert.ok(!/innerHTML/.test(js));
});
