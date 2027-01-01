// MinIO (31/12 13:00): Apache 2.0 -> AGPLv3 between two adjacent release tags (git ls-remote --tags, 31/12).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KEY = '0123456789abcdef0123456789abcdef';
const ENV = { ...process.env, CF_BEACON_TOKEN: 'fedcba9876543210fedcba9876543210', INDEXNOW_KEY: KEY };

test('MinIO license change page: keyword, tool prefilled, table from the real files, 2025 with proof, links', () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  const p = d.projects.minio, r = (t) => p.rows.find((x) => x.tag === t);
  assert.equal(p.repo, 'minio/minio');
  // gen-intent.mjs against GitHub on 2026-12-31 (LICENSE at refs/tags/<tag>)
  for (const [t, lic, pub] of [['RELEASE.2021-04-18T19-26-29Z', 'Apache-2.0', '2021-04-17'], ['RELEASE.2021-04-22T15-44-28Z', 'Apache-2.0', '2021-04-22'],
    ['RELEASE.2021-05-11T23-27-41Z', 'AGPL-3.0-only', '2021-05-11'], ['RELEASE.2021-05-16T05-32-34Z', 'AGPL-3.0-only', '2021-05-16'], ['RELEASE.2025-10-15T17-29-55Z', 'AGPL-3.0-only', '2025-10-15']]) {
    assert.equal(r(t).license, lic, t); assert.equal(r(t).published, pub, t);
    assert.equal(r(t).proof, `https://raw.githubusercontent.com/minio/minio/refs/tags/${t}/LICENSE`, t);
  }
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const slug = 'minio-license-change', h = readFileSync(join(out, `${slug}.html`), 'utf8');
  assert.match(h, /<title>MinIO license change: Apache 2\.0 to AGPLv3, last Apache release 2021-04-22 \| License As-Of<\/title>/);
  assert.ok(h.includes('<h1>MinIO license change: Apache 2.0 to AGPLv3, last Apache release 2021-04-22</h1>'));
  assert.ok(h.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
  assert.ok(h.includes('value="minio/minio"') && h.includes('value="RELEASE.2021-04-22T15-44-28Z"'), 'tool prefilled');
  assert.ok(h.includes('"@type":"WebApplication"') && h.includes('"@type":"FAQPage"'));
  assert.match(h, /data-cf-beacon=/);
  assert.ok(h.indexOf('<form') < h.indexOf('<table'), 'tool above the table');
  const body = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  assert.equal(body.match(/<tr>/g).length, p.rows.length);
  assert.ok(body.indexOf('2021-04-18') < body.indexOf('2021-05-11') && body.indexOf('2021-05-11') < body.indexOf('2025-10-15'), 'sorted by date');
  // every 2025 claim links to a minio/minio commit
  for (const sha of ['069432566fcfac1f1053677cc925ddafd750730a', '9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a', '27742d469462e1561c776f88ca7a1f26816d69e2'])
    assert.ok(h.includes(`https://github.com/minio/minio/commit/${sha}`), sha);
  assert.ok(!/aistor|fork|lawyer/i.test(h.replace(/legal advice/g, '')), 'no product or fork claims, no legal opinion');
  assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`/${slug}</loc>`));
  assert.ok(readFileSync(join(out, 'llms.txt'), 'utf8').includes(`/${slug})`));
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`href="/${slug}"`), 'home links to it');
  const bad = structuredClone(d); bad.projects.minio.rows.find((x) => x.tag === 'RELEASE.2021-05-11T23-27-41Z').license = 'Apache-2.0';
  return import('../site/intent.mjs').then(({ renderIntentPages }) => assert.throws(() => renderIntentPages(bad, '', ''), /MinIO/));
});
