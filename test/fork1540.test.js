// 31/12 15:40 (security): GitHub serves commits pushed to ANY fork under the parent repo's URLs (Cross Fork Object
// Reference). tag=<sha of a stranger's fork commit> read raw.githubusercontent.com/<parent>/<sha>/LICENSE and answered
// "<parent>@<sha>: MIT" with a parent-looking evidence URL, same as a real tag. Non-tag refs must be flagged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchFacts, answer, REF_WARNING } from '../src/fetch.js';
import { mcp } from '../worker/index.js';
import { resultHtml } from '../worker/page.js';

const R = 'hashicorp/terraform', SHA = 'a'.repeat(40);
const MIT = 'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\n';
const atom = (d) => `<feed><entry><updated>${d}T10:00:00Z</updated></entry></feed>`;
const m = {
  // fork commit, reachable only by bare sha (no tag of that name)
  [`https://raw.githubusercontent.com/${R}/${SHA}/LICENSE`]: MIT,
  [`https://github.com/${R}/commits/${SHA}.atom`]: atom('2015-01-01'),
  [`https://raw.githubusercontent.com/${R}/refs/tags/v1.0.0/LICENSE`]: MIT,
  [`https://github.com/${R}/commits/refs/tags/v1.0.0.atom`]: atom('2021-06-08'),
};
const f = async (u) => (m[u] != null ? new Response(m[u]) : new Response('nf', { status: 404 }));

test('a non-tag ref (fork commit sha) is flagged, a real tag is not', async () => {
  const bad = answer(await fetchFacts({ repo: R, tag: SHA }, f), '2026-12-31');
  assert.equal(bad.license_on_date, 'MIT');
  assert.equal(bad.ref_kind, 'not a tag');
  assert.equal(bad.warning, REF_WARNING);
  const good = answer(await fetchFacts({ repo: R, tag: 'v1.0.0' }, f), '2026-12-31');
  assert.equal(good.ref_kind, 'tag');
  assert.equal(good.warning, undefined);
});

test('MCP text and /check page carry the warning', async () => {
  const r = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'license_as_of', arguments: { repo: R, tag: SHA, date: '2026-12-31' } } }, { f, cache: null });
  const line = r.result.content[0].text.split('\n')[0];
  assert.match(line, /WARNING: not a tag/);
  assert.equal(r.result.structuredContent.ref_kind, 'not a tag');
  const bad = answer(await fetchFacts({ repo: R, tag: SHA }, f), '2026-12-31');
  assert.match(resultHtml(bad, { repo: R, tag: SHA }), /<strong>Warning<\/strong>: Not a tag/);
  const good = answer(await fetchFacts({ repo: R, tag: 'v1.0.0' }, f), '2026-12-31');
  assert.doesNotMatch(resultHtml(good, { repo: R, tag: 'v1.0.0' }), /Warning/);
});
