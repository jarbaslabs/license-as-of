import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KEY = '0123456789abcdef0123456789abcdef';
const ENV = { ...process.env, CF_BEACON_TOKEN: 'fedcba9876543210fedcba9876543210', INDEXNOW_KEY: KEY };

test('build writes the IndexNow key file and an active analytics beacon', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const key = KEY;
  assert.equal(readFileSync(join(out, `${key}.txt`), 'utf8'), key);
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.match(html, /data-cf-beacon='\{"token":"[0-9a-f]{32}"\}'/);
  assert.ok(!html.includes('<!--BEACON-->'));
});

test('build writes the two SEO intent pages with tool, proof table, FAQ schema, beacon and sitemap entries', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const sitemap = readFileSync(join(out, 'sitemap.xml'), 'utf8');
  const index = readFileSync(join(out, 'index.html'), 'utf8');
  const pages = {
    'terraform-last-mpl-version': ['Terraform last MPL version: 1.5.7, and when each BUSL version turns MPL 2.0', 'hashicorp/terraform', 'vault-last-mpl-version'],
    'vault-last-mpl-version': ['Vault last MPL version, and when each BUSL version turns MPL 2.0', 'hashicorp/vault', 'terraform-last-mpl-version'],
  };
  for (const [slug, [h1, repo, other]] of Object.entries(pages)) {
    const html = readFileSync(join(out, `${slug}.html`), 'utf8');
    const kw = slug.split('-').slice(0, 1)[0];
    assert.match(html, new RegExp(`<title>${kw[0].toUpperCase() + kw.slice(1)} last MPL version`));
    assert.ok(html.includes(`<h1>${h1}</h1>`), `${slug} H1`);
    assert.ok(html.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
    assert.match(html, /data-cf-beacon='\{"token":"[0-9a-f]{32}"\}'/);
    assert.ok(html.includes(`value="${repo}"`), 'tool prefilled');
    assert.ok(html.indexOf('<form id="f">') < html.indexOf('<table>'), 'tool above the table');
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
    assert.deepEqual(ld.map((x) => x['@type']), ['WebApplication', 'FAQPage']);
    assert.ok(ld[1].mainEntity.length >= 3);
    const rows = html.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>[\s\S]*?<\/tr>/g);
    assert.ok(rows.length >= 8);
    for (const r of rows) assert.match(r, new RegExp(`<a class="proof" href="https://raw\\.githubusercontent\\.com/${repo}/v[0-9.]+/LICENSE">`));
    assert.ok(html.includes('href="/"') && html.includes(`href="/${other}"`), 'links to index and the other page');
    assert.ok(index.includes(`href="/${slug}"`), 'index links here');
    assert.ok(sitemap.includes(`<loc>https://license-as-of.jarbaslabs.dev/${slug}</loc>`));
  }
});

test('intent data says what the LICENSE files say (1.5.7 MPL, 1.6.0 BUSL to 2027-10-04, Vault 1.14.8 MPL, 1.14.9 BUSL)', () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  const get = (k, t) => d.projects[k].rows.find((r) => r.tag === t);
  assert.equal(get('terraform', 'v1.5.7').license, 'MPL-2.0');
  assert.equal(get('terraform', 'v1.6.0').license, 'BUSL-1.1');
  assert.equal(get('terraform', 'v1.6.0').changeDate, '2027-10-04');
  assert.equal(get('vault', 'v1.14.8').license, 'MPL-2.0');
  assert.equal(get('vault', 'v1.14.9').license, 'BUSL-1.1');
  assert.equal(get('vault', 'v1.15.0').changeDate, '2027-09-22');
});

test('Redis and Elasticsearch intent pages: multi-license rows, by-date FAQ, cross links, sitemap', () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  const r = (k, t) => d.projects[k].rows.find((x) => x.tag === t);
  assert.equal(r('redis', '7.2.0').license, 'BSD-3-Clause');
  assert.deepEqual(r('redis', '7.4.0').licenses, ['LicenseRef-RSALv2', 'SSPL-1.0']);
  assert.ok(r('redis', '8.0.0').licenses.includes('AGPL-3.0'));
  assert.equal(r('elasticsearch', 'v7.10.2').license, 'Apache-2.0');
  assert.equal(r('elasticsearch', 'v7.11.0').license, 'SSPL-1.0 OR Elastic-2.0');
  assert.ok(r('elasticsearch', 'v8.16.0').licenses.includes('AGPL-3.0-only'));
  const out = mkdtempSync(join(tmpdir(), 'lao-')); execFileSync('node', ['build.mjs', out], { env: ENV });
  const dir = new URL(`file://${out}/`);
  for (const slug of ['redis-last-bsd-version', 'elasticsearch-last-apache-version']) {
    const h = readFileSync(new URL(`${slug}.html`, dir), 'utf8');
    assert.match(h, /"@type":"FAQPage"/);
    assert.match(h, /cloudflareinsights/);
    for (const o of ['terraform-last-mpl-version', 'vault-last-mpl-version', 'redis-last-bsd-version', 'elasticsearch-last-apache-version'].filter((x) => x !== slug))
      assert.ok(h.includes(`href="/${o}"`), `${slug} links ${o}`);
    assert.ok(readFileSync(new URL('sitemap.xml', dir), 'utf8').includes(slug));
    assert.ok(readFileSync(new URL('llms.txt', dir), 'utf8').includes(slug));
  }
  const red = readFileSync(new URL('redis-last-bsd-version.html', dir), 'utf8');
  assert.match(red, /<h1>Redis last BSD version/);
  assert.match(red, /RSALv2 or SSPLv1 \(your choice\)/);
  assert.match(red, /value="redis\/redis"/);
  const es = readFileSync(new URL('elasticsearch-last-apache-version.html', dir), 'utf8');
  assert.match(es, /SSPLv1 \+ Elastic License 2\.0 \(dual license, repository default\); x-pack\/: Elastic License 2\.0/);
});

test('BUSL Change Date checker page: keyword in URL/title/H1, generated Change Date table, rule explainer, API/MCP, links', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const slug = 'busl-change-date-checker', h = readFileSync(join(out, `${slug}.html`), 'utf8');
  assert.match(h, /<title>BUSL Change Date checker: when does a Business Source License version convert\? \| License As-Of<\/title>/);
  assert.ok(h.includes('<h1>BUSL Change Date checker: when does a Business Source License version convert?</h1>'));
  assert.ok(h.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
  assert.match(h, /data-cf-beacon='\{"token":"[0-9a-f]{32}"\}'/);
  assert.ok(h.includes('value="hashicorp/terraform"') && h.includes('value="v1.6.0"'), 'tool prefilled with a BUSL case');
  assert.ok(h.indexOf('<form id="f">') < h.indexOf('<table>'), 'tool above the fold');
  assert.ok(h.includes('<h2>Change Dates of popular BUSL releases</h2>'));
  const rows = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>[\s\S]*?<\/tr>/g);
  assert.ok(rows.length >= 8);
  // values come from intent-data.json (generated by the tool), checked against the LICENSE texts on 2026-12-31
  assert.ok(rows.some((r) => r.startsWith('<tr><td>Vault 1.15.0</td><td>2027-09-22</td><td>MPL 2.0</td>')));
  assert.ok(rows.some((r) => r.includes('MaxScale</abbr> 24.02.8</td><td>2027-04-10</td><td>GPL 2.0 or later</td><td>fixed date in LICENSE</td>')));
  for (const r of rows) assert.match(r, /<a class="proof" href="https:\/\/raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/[\w.-]+\/[\w./-]+">/);
  assert.ok(h.includes('href="https://mariadb.com/bsl11/"') && h.includes('whichever comes first'), 'rule explained with source');
  assert.ok(h.includes('href="/api/asof?repo=hashicorp/terraform') && h.includes('/mcp</code>'), 'API and MCP');
  const ld = JSON.parse(h.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(ld.map((x) => x['@type']), ['WebApplication', 'FAQPage']);
  assert.ok(ld[1].mainEntity.length >= 4);
  for (const o of ['terraform-last-mpl-version', 'vault-last-mpl-version', 'redis-last-bsd-version', 'elasticsearch-last-apache-version']) {
    assert.ok(h.includes(`href="/${o}"`), `links ${o}`);
    assert.ok(readFileSync(join(out, `${o}.html`), 'utf8').includes(`href="/${slug}"`), `${o} links back`);
  }
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`href="/${slug}"`), 'home links here');
  assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`<loc>https://license-as-of.jarbaslabs.dev/${slug}</loc>`));
  assert.ok(readFileSync(join(out, 'llms.txt'), 'utf8').includes(`${slug}`));
});

test('intent pages: hostile values in intent-data.json are escaped and non-GitHub links are refused', async () => {
  const { renderIntentPages } = await import('../site/intent.mjs');
  const clean = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url), 'utf8'));
  const bad = '"><img src=x onerror=alert(1)></script><script>alert(2)</script>';
  const d = structuredClone(clean);
  for (const p of Object.values(d.projects)) for (const r of p.rows) { r.changeDateText = bad; r.changeLicense = r.changeLicense && bad; r.licensor = bad; r.licensedWork = bad; r.quotes = [bad, bad, bad]; if (r.altLicensing) r.altLicensing = bad; }
  for (const { html } of renderIntentPages(d, '', '')) {
    assert.ok(!html.includes('<img'), 'raw tag injected');
    assert.equal((html.match(/<script/g) || []).length, 2, 'extra script element');
  }
  const d2 = structuredClone(clean);
  d2.projects.vault.rows.find((r) => r.tag === 'v1.15.0').proof = 'javascript:alert(1)';
  assert.throws(() => renderIntentPages(d2, '', ''), /unexpected link/);
  const d3 = structuredClone(clean);
  d3.projects.maxscale.rows[0].changeDate = bad;
  assert.throws(() => renderIntentPages(d3, '', ''), /bad date/);
});

test('CockroachDB BUSL Change Date page: keyword in URL/title/H1, canonical, table from intent-data with scope, sitemap, llms.txt, links', () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  const r = (t) => d.projects.cockroach.rows.find((x) => x.tag === t);
  // values produced by gen-intent.mjs (src/fetch.js + src/asof.js) against the real files on 2026-12-31
  assert.equal(r('v23.2.0').changeDate, '2026-10-01');
  assert.equal(r('v24.1.0').changeDate, '2027-04-01');
  assert.equal(r('v24.2.0').changeDate, '2027-10-01');
  assert.match(r('v24.1.0').proof, /\/v24\.1\.0\/licenses\/BSL\.txt$/);
  assert.match(r('v24.1.0').scope, /CCL, MIT, BSD/);
  assert.equal(r('v24.3.0').license, 'LicenseRef-CockroachDB-Software-License');
  // late patch tags of the BUSL lines are already the CockroachDB Software License
  assert.equal(r('v23.2.15').license, 'BUSL-1.1');
  assert.equal(r('v23.2.16').license, 'LicenseRef-CockroachDB-Software-License');
  assert.equal(r('v24.1.6').license, 'BUSL-1.1');
  assert.equal(r('v24.1.7').license, 'LicenseRef-CockroachDB-Software-License');
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const slug = 'cockroachdb-busl-change-date', h = readFileSync(join(out, `${slug}.html`), 'utf8');
  assert.match(h, /<title>CockroachDB license change date: BUSL Change Date by version and last Apache version \| License As-Of<\/title>/);
  assert.ok(h.includes('<h1>CockroachDB BUSL Change Date by version, and the last Apache version</h1>'));
  assert.ok(h.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
  assert.match(h, /data-cf-beacon='\{"token":"[0-9a-f]{32}"\}'/);
  assert.ok(h.includes('value="cockroachdb/cockroach"') && h.includes('value="v24.1.0"'), 'tool prefilled');
  assert.ok(h.indexOf('<form id="f">') < h.indexOf('<table>'), 'tool above the table');
  assert.ok(h.includes('<div class="table-wrap"><table>'));
  assert.ok(h.includes('<th scope="col">Version</th><th scope="col">Change Date</th><th scope="col">License after</th><th scope="col">License at tag</th><th scope="col">Released</th><th scope="col">Proof</th>'));
  const heads = h.match(/<thead>([\s\S]*?)<\/thead>/)[1].match(/<th scope="col">([^<]+)<\/th>/g).map((x) => x.replace(/<[^>]+>/g, ''));
  assert.equal(heads[1], 'Change Date', 'Change Date is the 2nd column (answer visible on a phone)');
  const rows = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>[\s\S]*?<\/tr>/g);
  assert.equal(rows.length, d.projects.cockroach.rows.length);
  assert.ok(rows.some((x) => x.startsWith('<tr><td>24.1.0</td><td>2027-04-01</td><td>Apache 2.0</td><td>BUSL 1.1 *</td>')));
  assert.ok(rows.some((x) => x.startsWith('<tr><td>23.2.0</td><td>2026-10-01 (passed)</td><td>Apache 2.0</td><td>BUSL 1.1 *</td>')));
  assert.ok(rows.some((x) => x.startsWith('<tr><td>24.3.0</td><td>none</td><td>no change</td><td><abbr title="CockroachDB Software License">CockroachDB SL</abbr></td>')));
  assert.ok(rows.some((x) => x.startsWith('<tr><td>24.1.7</td><td>none</td><td>no change</td><td><abbr')), 'v24.1.7 patch row is CSL');
  assert.ok(rows.some((x) => x.startsWith('<tr><td>23.2.15</td><td>2026-10-01 (passed)</td>')), 'v23.2.15 patch row is BUSL');
  assert.ok(!/version line/.test(h), 'speaks of tags, not version lines');
  const lead = h.match(/<p class="lead">([\s\S]*?)<\/p>/)[1];
  const leadText = lead.replace(/<[^>]+>/g, '');
  assert.match(leadText, /^Each CockroachDB BUSL tag names its own fixed Change Date in licenses\/BSL\.txt, after which it turns Apache 2\.0: v23\.2\.0 and older have passed theirs \(v23\.2\.0 on 2026-10-01\), v24\.1\.0 converts on 2027-04-01 and v24\.2\.0 on 2027-10-01\./);
  // the "v23.2.0 and older" claim comes with the CSL patch caveat in the same lead
  assert.match(leadText, /v24\.3\.0 and newer, and the patch tags v23\.1\.29, v23\.2\.16, v24\.1\.7 and v24\.2\.5 onward, are the CockroachDB Software License \(CSL\), with no Change Date \(checked 2026-12-31\)\. Check your exact tag\.$/);
  assert.ok(lead.includes('<a href="https://raw.githubusercontent.com/cockroachdb/cockroach/v24.3.0/'), 'lead links the v24.3.0 proof');
  // the still-BUSL patch list moved from the lead to the FAQ
  const faqHtml = h.slice(h.indexOf('<h2>FAQ</h2>'));
  assert.match(faqHtml, /Later patch tags of the BUSL lines carry the CockroachDB Software License too: v23\.1\.29, v23\.2\.16, v24\.1\.7 and v24\.2\.5 onward/);
  assert.match(faqHtml, /while v23\.1\.28, v23\.2\.15, v24\.1\.6 and v24\.2\.4 are still BUSL at the tag/);
  // later patch tags (GitHub raw, 2026-12-31): v23.1.29 and v24.2.5 LICENSE = CockroachDB Software License, licenses/BSL.txt 404
  assert.ok(rows.some((x) => x.startsWith('<tr><td>24.2.5</td><td>none</td><td>no change</td><td><abbr')), 'v24.2.5 patch row is CSL');
  assert.ok(rows.some((x) => x.startsWith('<tr><td>23.1.29</td><td>none</td><td>no change</td><td><abbr')), 'v23.1.29 patch row is CSL');
  assert.ok(rows.some((x) => x.startsWith('<tr><td>24.2.4</td><td>2027-10-01</td>')), 'v24.2.4 patch row is BUSL');
  assert.ok(rows.some((x) => x.startsWith('<tr><td>23.1.28</td><td>2026-04-01 (passed)</td>')), 'v23.1.28 patch row is BUSL');
  assert.ok(h.includes('23.2.0 tag (patches up to v23.2.15)'));
  for (const x of rows) assert.match(x, /<a class="proof" href="https:\/\/raw\.githubusercontent\.com\/cockroachdb\/cockroach\/v[0-9.]+\/(LICENSE">LICENSE|licenses\/BSL\.txt">BSL\.txt)<\/a>/);
  assert.ok(h.includes('* Scope of the BUSL rows, as the tool reports it: only source files without another license header'));
  assert.ok(h.includes('href="/api/asof?repo=cockroachdb/cockroach') && h.includes('/mcp</code>'), 'API and MCP');
  const ld = JSON.parse(h.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(ld.map((x) => x['@type']), ['WebApplication', 'FAQPage']);
  assert.ok(ld[1].mainEntity.some((q) => /last Apache version/.test(q.name)));
  assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`<loc>https://license-as-of.jarbaslabs.dev/${slug}</loc>`));
  assert.ok(readFileSync(join(out, 'llms.txt'), 'utf8').includes(`(https://license-as-of.jarbaslabs.dev/${slug})`));
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`href="/${slug}"`), 'home links here');
  const busl = readFileSync(join(out, 'busl-change-date-checker.html'), 'utf8');
  assert.ok(busl.includes(`href="/${slug}"`) && h.includes('href="/busl-change-date-checker"'), 'BUSL checker <-> CockroachDB');
  assert.ok(busl.includes('<td>CockroachDB 24.1.0</td>'), 'BUSL table has the CockroachDB row');
  const crow = busl.match(/<tr><td>CockroachDB 24\.1\.0<\/td>[\s\S]*?<\/tr>/)[0];
  assert.ok(crow.includes('fixed date in BSL.txt') && crow.includes('href="https://raw.githubusercontent.com/cockroachdb/cockroach/v24.1.0/licenses/BSL.txt">BSL.txt</a>'), 'CockroachDB row points to licenses/BSL.txt');
});

// Design review 2026-12-31: the answer (Change Date) is the 2nd column on both BUSL pages, and the table fits its
// .table-wrap at 1440 px (736 px). Measured in headless Chrome at 736 px; here a text-width proxy keeps it from growing:
// sum over columns of the longest cell text, in characters (busl 83, crdb 78 when measured to fit; busl was 99 when it overflowed at 807 px).
test('BUSL tables: Change Date is the 2nd column and the widest cells stay within the measured fit', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const txt = (x) => x.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim();
  for (const [page, cols, max] of [
    ['busl-change-date-checker', ['Version', 'Change Date', 'Change License', 'Why that date', 'Released', 'Proof'], 83],
    ['cockroachdb-busl-change-date', ['Version', 'Change Date', 'License after', 'License at tag', 'Released', 'Proof'], 78],
    ['akka-license-change', ['Version', 'Change Date', 'License after', 'License at tag', 'Released', 'Proof'], 78]]) {
    const h = readFileSync(join(out, `${page}.html`), 'utf8');
    const heads = h.match(/<thead>([\s\S]*?)<\/thead>/)[1].match(/<th scope="col">([^<]+)<\/th>/g).map(txt);
    assert.deepEqual(heads, cols, `${page} column order`);
    assert.equal(heads[1], 'Change Date', `${page}: Change Date is the 2nd column`);
    const rows = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>[\s\S]*?<\/tr>/g).map((r) => r.match(/<td>[\s\S]*?<\/td>/g).map(txt));
    const width = cols.reduce((n, c, i) => n + Math.max(c.length, ...rows.map((r) => r[i].length)), 0);
    assert.ok(width <= max, `${page}: widest cells add up to ${width} characters (max ${max}); recheck scrollWidth <= 736 at 1440 px`);
  }
});

test('every intent page lead stays short enough to keep the button above the fold on a phone', () => {
  // design review 2026-12-31: a 474-character lead leaves the button at 759 of 844 px on a 390 px iPhone; 754 pushed it to 933
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const pages = readFileSync(join(out, 'sitemap.xml'), 'utf8').match(/<loc>[^<]+<\/loc>/g).map((x) => x.replace(/<\/?loc>/g, '').split('/').pop()).filter(Boolean);
  assert.ok(pages.length >= 6, 'intent pages in the sitemap');
  for (const slug of pages) {
    const h = readFileSync(join(out, `${slug}.html`), 'utf8'), m = h.match(/<p class="lead">([\s\S]*?)<\/p>/);
    assert.ok(m, `${slug}: has a lead`);
    const len = m[1].replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, 'x').length;
    assert.ok(len <= 500, `${slug}: lead is ${len} characters (max 500)`);
  }
});

test('Akka license change page: keyword in URL/title/H1, tool prefilled, table locked to the real LICENSE files, FAQ, links', () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  assert.equal(d.projects.akka.repo, 'akka/akka-core', 'canonical repo (akka/akka redirects)');
  const r = (t) => d.projects.akka.rows.find((x) => x.tag === t);
  // values produced by gen-intent.mjs against the real LICENSE at each tag on 2026-12-31
  for (const t of ['v2.6.19', 'v2.6.20', 'v2.6.21']) assert.equal(r(t).license, 'Apache-2.0', t);
  assert.equal(r('v2.7.0').license, 'BUSL-1.1');
  assert.equal(r('v2.7.0').changeDateText, 'TBD ( 3 years after 2.7.0 release )');
  assert.equal(r('v2.7.0').published, '2022-10-19');
  assert.equal(r('v2.7.0').changeDate, '2025-10-19');
  assert.equal(r('v2.7.0').licenseOnFetchDate, 'Apache-2.0');
  for (const [t, cd] of [['v2.7.1', '2027-10-01'], ['v2.8.0', '2026-03-16'], ['v2.9.0', '2026-10-23'], ['v2.10.0', '2027-10-16'], ['v2.11.0', '2029-11-12']]) {
    assert.equal(r(t).license, 'BUSL-1.1', t); assert.equal(r(t).rule, 'fixed', t); assert.equal(r(t).changeDate, cd, t); assert.equal(r(t).changeLicense, 'Apache-2.0', t);
  }
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const slug = 'akka-license-change', h = readFileSync(join(out, `${slug}.html`), 'utf8');
  assert.match(h, /<title>Akka license change: BUSL Change Date by version and last Apache 2\.0 version \| License As-Of<\/title>/);
  assert.ok(h.includes('<h1>Akka license change: BUSL Change Date by version, and the last Apache 2.0 version</h1>'));
  assert.ok(h.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
  assert.match(h, /data-cf-beacon='\{"token":"[0-9a-f]{32}"\}'/);
  assert.ok(h.includes('action="/check"') && h.includes('value="akka/akka-core"') && h.includes('value="v2.7.0"'), 'tool prefilled');
  assert.ok(h.indexOf('<form id="f"') < h.indexOf('<table>'), 'tool above the table');
  assert.ok(h.includes('<div class="table-wrap"><table>'));
  const rows = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>[\s\S]*?<\/tr>/g);
  assert.equal(rows.length, d.projects.akka.rows.length);
  assert.ok(rows.some((x) => x.startsWith('<tr><td>2.6.21</td><td>none</td><td>no change</td><td>Apache 2.0</td>')));
  assert.ok(rows.some((x) => x.startsWith('<tr><td>2.7.0</td><td>2025-10-19 (passed) *</td><td>Apache 2.0</td><td>BUSL 1.1</td>')));
  assert.ok(rows.some((x) => x.startsWith('<tr><td>2.7.1</td><td>2027-10-01</td><td>Apache 2.0</td><td>BUSL 1.1</td>')));
  for (const x of rows) assert.match(x, /<a class="proof" href="https:\/\/raw\.githubusercontent\.com\/akka\/akka-core\/v[0-9.]+\/LICENSE">LICENSE<\/a>/);
  const lead = h.match(/<p class="lead">([\s\S]*?)<\/p>/)[1].replace(/<[^>]+>/g, '');
  assert.match(lead, /^Akka switched from Apache 2\.0 to BUSL 1\.1 at v2\.7\.0 \(released 2022-10-19\)\. The last Apache 2\.0 tags are v2\.6\.20 and v2\.6\.21\./);
  const ld = JSON.parse(h.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(ld.map((x) => x['@type']), ['WebApplication', 'FAQPage']);
  const qs = ld[1].mainEntity.map((x) => x.name);
  for (const want of ['What is the last Apache 2.0 version of Akka?', 'Is Akka 2.7 Apache 2.0 now?', 'When does Akka 2.x become Apache 2.0?', 'Is Akka.NET under the same license?']) assert.ok(qs.includes(want), want);
  assert.ok(!/legal advice\./.test(h) || h.includes('information, not legal advice'), 'no legal advice tone');
  assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`<loc>https://license-as-of.jarbaslabs.dev/${slug}</loc>`));
  assert.ok(readFileSync(join(out, 'llms.txt'), 'utf8').includes(`(https://license-as-of.jarbaslabs.dev/${slug})`));
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`href="/${slug}"`), 'home links here');
  const busl = readFileSync(join(out, 'busl-change-date-checker.html'), 'utf8');
  assert.ok(busl.includes(`href="/${slug}"`) && h.includes('href="/busl-change-date-checker"'), 'BUSL checker <-> Akka');
  const arow = busl.match(/<tr><td>Akka 2\.10\.0<\/td>[\s\S]*?<\/tr>/)[0];
  assert.ok(arow.includes('<td>2027-10-16</td>') && arow.includes('fixed date in LICENSE') && arow.includes('href="https://raw.githubusercontent.com/akka/akka-core/v2.10.0/LICENSE"'), 'BUSL table has the Akka row');
});

test('Akka page check() refuses data that no longer matches the LICENSE files', async () => {
  const { renderIntentPages } = await import('../site/intent.mjs');
  const clean = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  for (const [tag, field, value] of [['v2.6.21', 'license', 'BUSL-1.1'], ['v2.7.0', 'rule', 'fixed'], ['v2.8.0', 'changeDate', '2028-03-16'], ['v2.10.0', 'license', 'Apache-2.0']]) {
    const d = structuredClone(clean);
    d.projects.akka.rows.find((x) => x.tag === tag)[field] = value;
    assert.throws(() => renderIntentPages(d, '', ''), /akka/i, `${tag} ${field}`);
  }
});

test('build without env vars: no beacon, no key file, no placeholder left', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  const env = { ...process.env }; delete env.CF_BEACON_TOKEN; delete env.INDEXNOW_KEY;
  execFileSync('node', ['build.mjs', out], { env });
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  assert.ok(!html.includes('cloudflareinsights') && !html.includes('<!--BEACON-->'));
  assert.deepEqual(readdirSync(out).filter((f) => /^[0-9a-f]{32}\.txt$/.test(f)), [], 'no IndexNow key file');
});
