// Grafana (31/12 14:15): Apache 2.0 -> AGPLv3 on main in 8db3eb9 (2021-04-20); 7.5.x patches stayed Apache until 7.5.17 (2022-09-26).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KEY = '0123456789abcdef0123456789abcdef';
const ENV = { ...process.env, CF_BEACON_TOKEN: 'fedcba9876543210fedcba9876543210', INDEXNOW_KEY: KEY };

test('Grafana license change page: keyword, tool prefilled, table from the real files, commit and LICENSING.md proof, links', () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  const p = d.projects.grafana, r = (t) => p.rows.find((x) => x.tag === t);
  assert.equal(p.repo, 'grafana/grafana');
  // gen-intent.mjs against GitHub on 2026-12-31 (LICENSE at refs/tags/<tag>)
  for (const [t, lic, pub] of [['v7.5.5', 'Apache-2.0', '2021-04-28'], ['v7.5.17', 'Apache-2.0', '2022-09-26'],
    ['v8.0.0-beta1', 'AGPL-3.0-only', '2021-05-13'], ['v8.0.0', 'AGPL-3.0-only', '2021-06-08']]) {
    assert.equal(r(t).license, lic, t); assert.equal(r(t).published, pub, t);
    assert.equal(r(t).proof, `https://raw.githubusercontent.com/grafana/grafana/refs/tags/${t}/LICENSE`, t);
    assert.equal(r(t).changeDate, null, t);
  }
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const slug = 'grafana-license-change', h = readFileSync(join(out, `${slug}.html`), 'utf8');
  assert.match(h, /<title>Grafana license change: last Apache 2\.0 version 7\.5\.17, AGPLv3 from 8\.0 \| License As-Of<\/title>/);
  assert.ok(h.includes('<h1>Grafana license change: last Apache 2.0 version 7.5.17, and AGPLv3 from 8.0</h1>'));
  assert.ok(h.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
  assert.ok(h.includes('value="grafana/grafana"') && h.includes('value="v7.5.17"'), 'tool prefilled');
  assert.ok(h.includes('"@type":"WebApplication"') && h.includes('"@type":"FAQPage"'));
  assert.match(h, /data-cf-beacon=/);
  assert.ok(h.indexOf('<form') < h.indexOf('<table'), 'tool above the table');
  assert.ok(h.includes('https://github.com/grafana/grafana/commit/8db3eb90ae8c20e1a2bbbad300e0683def9bf8fb'), 'switch commit linked');
  assert.ok(h.includes('https://raw.githubusercontent.com/grafana/grafana/refs/tags/v8.0.0-beta1/LICENSING.md'), 'Apache folders proof');
  const body = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  assert.equal(body.match(/<tr>/g).length, p.rows.length);
  assert.ok(body.indexOf('>7.5.17<') < body.indexOf('>8.0.0-beta1<') && body.indexOf('>8.0.0-beta1<') < body.indexOf('>8.0.0<'), 'version order, beta first');
  assert.ok(!/fork|lawyer/i.test(h.replace(/legal advice/g, '')), 'no fork claims, no legal opinion');
  assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`/${slug}</loc>`));
  assert.ok(readFileSync(join(out, 'llms.txt'), 'utf8').includes(`/${slug})`));
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`href="/${slug}"`), 'home links to it');
  const bad = structuredClone(d); bad.projects.grafana.rows.find((x) => x.tag === 'v8.0.0').license = 'Apache-2.0';
  return import('../site/intent.mjs').then(({ renderIntentPages }) => assert.throws(() => renderIntentPages(bad, '', ''), /Grafana/));
});
