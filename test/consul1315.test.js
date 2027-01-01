// Consul (31/12 13:15): MPL 2.0 -> BUSL 1.1 on main in 5fb9df1 (2023-08-11); 1.15/1.16 patches stayed MPL until 1.15.8/1.16.4.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KEY = '0123456789abcdef0123456789abcdef';
const ENV = { ...process.env, CF_BEACON_TOKEN: 'fedcba9876543210fedcba9876543210', INDEXNOW_KEY: KEY };

test('Consul license change page: keyword, tool prefilled, table from the real files, commit proof, links', () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  const p = d.projects.consul, r = (t) => p.rows.find((x) => x.tag === t);
  assert.equal(p.repo, 'hashicorp/consul');
  // gen-intent.mjs against GitHub on 2026-12-31 (LICENSE at refs/tags/<tag>), matches /api/asof live
  for (const [t, lic, pub] of [['v1.14.11', 'MPL-2.0', '2023-10-31'], ['v1.15.8', 'MPL-2.0', '2023-12-12'], ['v1.15.9', 'BUSL-1.1', '2024-01-22'],
    ['v1.16.4', 'MPL-2.0', '2023-12-12'], ['v1.16.5', 'BUSL-1.1', '2024-01-18'], ['v1.17.0', 'BUSL-1.1', '2023-11-03']]) {
    assert.equal(r(t).license, lic, t); assert.equal(r(t).published, pub, t);
    assert.equal(r(t).proof, `https://raw.githubusercontent.com/hashicorp/consul/refs/tags/${t}/LICENSE`, t);
  }
  assert.equal(r('v1.17.0').changeDate, '2027-11-03');
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const slug = 'consul-license-change', h = readFileSync(join(out, `${slug}.html`), 'utf8');
  assert.match(h, /<title>Consul license change: last MPL version 1\.16\.4, and BUSL dates by version \| License As-Of<\/title>/);
  assert.ok(h.includes('<h1>Consul license change: last MPL version 1.16.4, and when each BUSL version turns MPL 2.0</h1>'));
  assert.ok(h.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
  assert.ok(h.includes('value="hashicorp/consul"') && h.includes('value="v1.16.4"'), 'tool prefilled');
  assert.ok(h.includes('"@type":"WebApplication"') && h.includes('"@type":"FAQPage"'));
  assert.match(h, /data-cf-beacon=/);
  assert.ok(h.indexOf('<form') < h.indexOf('<table'), 'tool above the table');
  assert.ok(h.includes('https://github.com/hashicorp/consul/commit/5fb9df1640cfa1aaf96228da1f44b31ecd6b825a'), 'switch commit linked');
  const body = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  assert.equal(body.match(/<tr>/g).length, p.rows.length);
  assert.ok(!/fork|lawyer/i.test(h.replace(/legal advice/g, '')), 'no fork claims, no legal opinion');
  assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`/${slug}</loc>`));
  assert.ok(readFileSync(join(out, 'llms.txt'), 'utf8').includes(`/${slug})`));
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`href="/${slug}"`), 'home links to it');
  const bad = structuredClone(d); bad.projects.consul.rows.find((x) => x.tag === 'v1.16.5').license = 'MPL-2.0';
  return import('../site/intent.mjs').then(({ renderIntentPages }) => assert.throws(() => renderIntentPages(bad, '', ''), /Consul/));
});
