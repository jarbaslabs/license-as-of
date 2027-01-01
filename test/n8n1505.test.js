// n8n page (31/12 15:05): Apache 2.0 + Commons Clause up to n8n@0.168.2, Sustainable Use License from n8n@0.169.0 (521cf51, 2022-03-17).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KEY = '0123456789abcdef0123456789abcdef';
const ENV = { ...process.env, CF_BEACON_TOKEN: 'fedcba9876543210fedcba9876543210', INDEXNOW_KEY: KEY };

const CC = 'Apache-2.0 AND LicenseRef-Commons-Clause';

test('n8n license page: keyword, tool prefilled, table from the real LICENSE.md, %40 proof links, .ee. exception, links', async () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  const p = d.projects.n8n, r = (t) => p.rows.find((x) => x.tag === t);
  assert.equal(p.repo, 'n8n-io/n8n');
  // gen-intent.mjs against GitHub on 2026-12-31 (LICENSE.md at refs/tags/n8n%40<v>), same as live /api/asof
  for (const [t, lic, pub, ee] of [['n8n@0.168.1', CC, '2022-03-15', false], ['n8n@0.168.2', CC, '2022-03-16', false],
    ['n8n@0.169.0', 'SUL-1.0', '2022-03-20', false], ['n8n@0.192.0', 'SUL-1.0', '2022-08-24', false], ['n8n@0.193.0', 'SUL-1.0', '2022-08-31', true]]) {
    assert.equal(r(t).license, lic, t); assert.equal(r(t).published, pub, t); assert.equal(!!r(t).exceptions, ee, t);
    assert.equal(r(t).proof, `https://raw.githubusercontent.com/n8n-io/n8n/refs/tags/${t.replace('@', '%40')}/LICENSE.md`, t);
    assert.equal(r(t).changeDate, null, t);
  }
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const slug = 'n8n-sustainable-use-license', h = readFileSync(join(out, `${slug}.html`), 'utf8');
  assert.match(h, /<title>n8n license: Sustainable Use License since 0\.169\.0, Commons Clause before \| License As-Of<\/title>/);
  assert.ok(h.includes('<h1>n8n license by version: Sustainable Use License (fair-code) since 0.169.0, Commons Clause before</h1>'));
  assert.ok(h.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
  assert.ok(h.includes('value="n8n-io/n8n"') && h.includes('value="n8n@0.168.2"'), 'tool prefilled');
  assert.ok(h.includes('"@type":"WebApplication"') && h.includes('"@type":"FAQPage"'));
  assert.match(h, /data-cf-beacon=/);
  assert.ok(h.indexOf('<form') < h.indexOf('<table'), 'tool above the table');
  assert.ok(h.includes('https://github.com/n8n-io/n8n/commit/521cf51e7cfb73ad60650b72206083d4c2666d29'), 'switch commit linked');
  assert.ok(!/refs\/tags\/n8n@/.test(h), "proof links encode '@' as %40");
  const body = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  assert.equal(body.match(/<tr>/g).length, p.rows.length);
  assert.ok(body.indexOf('>0.168.2<') < body.indexOf('>0.169.0<') && body.indexOf('>0.169.0<') < body.indexOf('>1.0.0<'), 'version order');
  assert.ok(body.includes('<tr><td>0.168.2</td><td>Apache 2.0 + Commons Clause</td>'));
  assert.ok(body.includes('<tr><td>0.193.0</td><td>Sustainable Use License; .ee. files: n8n Enterprise License</td>'));
  assert.ok(body.includes('<tr><td>0.169.0</td><td>Sustainable Use License</td>'));
  const lead = h.match(/<p class="lead">([\s\S]*?)<\/p>/)[1];
  assert.ok(lead.includes('<span class="nw">2022-03-17</span>'), 'dates nowrap in the lead');
  assert.ok(!/open source license\.<\/p>/.test(h) || h.includes('Neither is an open source license.'));
  assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`/${slug}</loc>`));
  assert.ok(readFileSync(join(out, 'llms.txt'), 'utf8').includes(`/${slug})`));
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`href="/${slug}"`), 'home links to it');
  const { renderIntentPages, nwLead } = await import('../site/intent.mjs');
  const bad = structuredClone(d); bad.projects.n8n.rows.find((x) => x.tag === 'n8n@0.169.0').license = CC;
  assert.throws(() => renderIntentPages(bad, '', ''), /n8n/);
  // nowrap never touches attributes and keeps a trailing full stop outside
  assert.equal(nwLead('<p><a href="/x?date=2026-12-31">v8.0.0-beta1</a> on 2021-04-20.</p>'),
    '<p><a href="/x?date=2026-12-31"><span class="nw">v8.0.0-beta1</span></a> on <span class="nw">2021-04-20</span>.</p>');
});
