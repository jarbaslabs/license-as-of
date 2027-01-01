// MongoDB (31/12 11:15): license in LICENSE-Community.txt (no root LICENSE); real texts checked on raw.githubusercontent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { licenseAsOf } from '../src/asof.js';
import { fetchLicenseAtTag, LICENSE_PATHS, rawUrl } from '../src/fetch.js';

const KEY = '0123456789abcdef0123456789abcdef';
const ENV = { ...process.env, CF_BEACON_TOKEN: 'fedcba9876543210fedcba9876543210', INDEXNOW_KEY: KEY };

// First lines of LICENSE-Community.txt at r4.0.3 / r4.1.4 (AGPL notice) and r4.0.4 / r3.6.9 (SSPL v1)
const AGPL_NOTICE = `Copyright (C) 2008-present MongoDB Inc.

This program is free software: you can redistribute it and/or  modify
it under the terms of the GNU Affero General Public License, version 3,
as published by the Free Software Foundation.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
GNU Affero General Public License for more details.
`;
const SSPL = `                     Server Side Public License
                     VERSION 1, OCTOBER 16, 2018

                    Copyright © 2018 MongoDB, Inc.

  Everyone is permitted to copy and distribute verbatim copies of this
  license document, but changing it is not allowed.
`;
const AGPL_TEXT = `                    GNU AFFERO GENERAL PUBLIC LICENSE
                       Version 3, 19 November 2007
`;

test('MongoDB texts: AGPL notice -> AGPL-3.0-only, SSPL v1 -> SSPL-1.0, no conversion', () => {
  const a = licenseAsOf({ text: AGPL_NOTICE, published: '2018-09-25', date: '2026-12-31' });
  assert.equal(a.spdx, 'AGPL-3.0-only'); assert.equal(a.converts, false);
  assert.ok(a.evidence.quotes.some((q) => /GNU Affero General Public License, version 3/.test(q)));
  const s = licenseAsOf({ text: SSPL, published: '2018-11-05', date: '2026-12-31' });
  assert.equal(s.spdx, 'SSPL-1.0'); assert.equal(s.converts, false);
  assert.equal(licenseAsOf({ text: AGPL_TEXT, published: '2018-09-10', date: '2026-12-31' }).spdx, 'AGPL-3.0-only');
});

test('LICENSE-Community.txt and GNU-AGPL-3.0.txt come last, so no repo with an earlier file changes answer', () => {
  const i = LICENSE_PATHS.indexOf('LICENSE-Community.txt'), j = LICENSE_PATHS.indexOf('GNU-AGPL-3.0.txt');
  assert.equal(i, LICENSE_PATHS.length - 2); assert.equal(j, LICENSE_PATHS.length - 1);
});

// fake fetch: only the given files exist at the tag; feeds say the tag exists
const fake = (files) => async (url) => {
  if (url.startsWith('https://github.com/')) return new Response('<feed></feed>', { status: 200 });
  return url in files ? new Response(files[url], { status: 200 }) : new Response('404: Not Found', { status: 404 });
};

test('fetchLicenseAtTag finds MongoDB files; a root LICENSE still wins over them', async () => {
  const R = 'mongodb/mongo';
  let f = await fetchLicenseAtTag(R, 'r4.0.3', [], fake({ [rawUrl(R, 'r4.0.3', 'LICENSE-Community.txt')]: AGPL_NOTICE, [rawUrl(R, 'r4.0.3', 'GNU-AGPL-3.0.txt')]: AGPL_TEXT }));
  assert.equal(f.path, 'LICENSE-Community.txt');
  f = await fetchLicenseAtTag(R, 'r4.0.4', [], fake({ [rawUrl(R, 'r4.0.4', 'LICENSE-Community.txt')]: SSPL }));
  assert.equal(licenseAsOf({ text: f.text, published: '2018-11-05', date: '2026-12-31' }).spdx, 'SSPL-1.0');
  // real r3.6.8 tag: no LICENSE-Community.txt, only the AGPL text
  f = await fetchLicenseAtTag(R, 'refs/tags/r3.6.8', [], fake({ [rawUrl(R, 'refs/tags/r3.6.8', 'GNU-AGPL-3.0.txt')]: AGPL_TEXT }));
  assert.equal(f.path, 'GNU-AGPL-3.0.txt');
  assert.ok(f.url.includes('/refs%2Ftags%2Fr3.6.8/'), 'tag ref, not the same-name branch');
  f = await fetchLicenseAtTag('x/y', 'v1', [], fake({ [rawUrl('x/y', 'v1', 'LICENSE')]: 'MIT License\n\nPermission is hereby granted, free of charge', [rawUrl('x/y', 'v1', 'LICENSE-Community.txt')]: SSPL }));
  assert.equal(f.path, 'LICENSE');
});

test('MongoDB license change page: keyword, tool prefilled, table from the real files, FAQ, links', () => {
  const d = JSON.parse(readFileSync(new URL('../site/intent-data.json', import.meta.url)));
  const p = d.projects.mongodb, r = (t) => p.rows.find((x) => x.tag === t);
  assert.equal(p.repo, 'mongodb/mongo');
  // gen-intent.mjs against GitHub on 2026-12-31 (refs/tags/<tag>; commit SHAs equal git ls-remote refs/tags/<tag>^{})
  for (const [t, lic, pub, file] of [['r3.6.8', 'AGPL-3.0-only', '2018-09-10', 'GNU-AGPL-3.0.txt'], ['r3.6.9', 'SSPL-1.0', '2018-11-05', 'LICENSE-Community.txt'],
    ['r4.0.3', 'AGPL-3.0-only', '2018-09-25', 'LICENSE-Community.txt'], ['r4.0.4', 'SSPL-1.0', '2018-11-05', 'LICENSE-Community.txt'],
    ['r4.1.4', 'AGPL-3.0-only', '2018-10-11', 'LICENSE-Community.txt'], ['r4.1.5', 'SSPL-1.0', '2018-11-07', 'LICENSE-Community.txt'], ['r4.2.0', 'SSPL-1.0', '2019-08-08', 'LICENSE-Community.txt']]) {
    assert.equal(r(t).license, lic, t); assert.equal(r(t).published, pub, t);
    assert.equal(r(t).proof, `https://raw.githubusercontent.com/mongodb/mongo/refs/tags/${t}/${file}`, t);
  }
  assert.ok(r('r3.6.8').publishedSource.endsWith('/commit/6bc9ed599c3fa164703346a22bad17e33fa913e4'), 'the tag commit, not the r3.6.8 branch');
  assert.ok(r('r4.2.0').publishedSource.endsWith('/commit/a4b751dcf51dd249c5865812b390cfd1c0129c30'), 'the tag commit, not the r4.2.0 branch');
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const slug = 'mongodb-license-change', h = readFileSync(join(out, `${slug}.html`), 'utf8');
  assert.match(h, /<title>MongoDB license change: last AGPL version 4\.0\.3, and SSPL by version \| License As-Of<\/title>/);
  assert.ok(h.includes('<h1>MongoDB license change: last AGPL version 4.0.3 (3.6.8 on 3.6), and SSPL by version</h1>'));
  assert.ok(h.includes(`<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/${slug}">`));
  assert.ok(h.includes('value="mongodb/mongo"') && h.includes('value="r4.0.3"'), 'tool prefilled');
  assert.ok(h.includes('"@type":"WebApplication"') && h.includes('"@type":"FAQPage"'));
  assert.match(h, /data-cf-beacon=/);
  assert.ok(h.indexOf('<form') < h.indexOf('<table'), 'tool above the table');
  const rows = h.match(/<tbody>([\s\S]*?)<\/tbody>/)[1].match(/<tr>/g);
  assert.equal(rows.length, p.rows.length);
  assert.ok(!/fork|percona|ferretdb|lawyer/i.test(h.replace(/legal advice/g, '')), 'no fork claims, no legal opinion');
  assert.ok(readFileSync(join(out, 'sitemap.xml'), 'utf8').includes(`/${slug}</loc>`));
  assert.ok(readFileSync(join(out, 'llms.txt'), 'utf8').includes(`/${slug})`));
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`href="/${slug}"`), 'home links to it');
  // hostile data: a changed license breaks the build instead of printing a wrong page
  const bad = structuredClone(d); bad.projects.mongodb.rows.find((x) => x.tag === 'r4.0.3').license = 'SSPL-1.0';
  return import('../site/intent.mjs').then(({ renderIntentPages }) => assert.throws(() => renderIntentPages(bad, '', ''), /MongoDB/));
});
