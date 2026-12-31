import { test } from 'node:test';
import assert from 'node:assert/strict';
import { licenseAsOf, parseLicense, addYears, parseDate, iso, nameToSpdx } from '../src/asof.js';
import * as F from './fixtures.js';

const q = (text, published, date) => licenseAsOf({ text, published, date });

test('Terraform 1.6.0: BUSL today, MPL-2.0 after 2027-10-04 (deps.dev says MPL, wrong)', () => {
  const a = q(F.terraform160, '2023-10-04', '2026-12-30');
  assert.equal(a.license_on_date, 'BUSL-1.1');
  assert.equal(a.change_date, '2027-10-04');
  assert.equal(a.change_license, 'MPL-2.0');
  assert.equal(a.rule, 'relative');
  assert.equal(a.converted, false);
  assert.equal(q(F.terraform160, '2023-10-04', '2027-10-03').spdx, 'BUSL-1.1');
  assert.equal(q(F.terraform160, '2023-10-04', '2027-10-04').spdx, 'MPL-2.0');
  assert.equal(q(F.terraform160, '2023-10-04', '2027-10-05').spdx, 'MPL-2.0');
  assert.match(a.evidence.quotes.join('\n'), /Four years from the date/);
});

test('Vault 1.15.0: BUSL 4 years -> MPL-2.0 on 2027-09-22', () => {
  const a = q(F.vault1150, '2023-09-22', '2026-12-30');
  assert.equal(a.spdx, 'BUSL-1.1');
  assert.equal(a.change_date, '2027-09-22');
  assert.equal(a.change_license, 'MPL-2.0');
});

test('Sentry 23.7.1: fixed Change Date 2026-07-25 already converted to Apache-2.0', () => {
  const a = q(F.sentry2371, '2023-07-25', '2026-12-30');
  assert.equal(a.rule, 'fixed');
  assert.equal(a.change_date, '2026-07-25');
  assert.equal(a.license_on_date, 'Apache-2.0');
  assert.equal(a.source_license, 'BUSL-1.1');
  assert.equal(a.converted, true);
  assert.equal(q(F.sentry2371, '2023-07-25', '2026-07-24').spdx, 'BUSL-1.1');
});

test('SurrealDB 1.0.0: fixed 2027-04-01 beats the 4-year rule (Finally FOSS says 2027-09-13)', () => {
  const a = q(F.surreal100, '2023-09-13', '2026-12-30');
  assert.equal(a.rule, 'fixed');
  assert.equal(a.change_date, '2027-04-01');
  assert.equal(a.spdx, 'BUSL-1.1');
  assert.equal(q(F.surreal100, '2023-09-13', '2027-04-01').spdx, 'Apache-2.0');
});

test('Directus 10.9.0: "Three years from release date" -> GPL-3.0 on 2027-02-06', () => {
  const a = q(F.directus1090, '2024-02-06', '2026-12-30');
  assert.equal(a.rule, 'relative');
  assert.equal(a.change_date, '2027-02-06');
  assert.equal(a.change_license, 'GPL-3.0-only');
  assert.equal(a.spdx, 'BUSL-1.1');
  assert.equal(q(F.directus1090, '2024-02-06', '2027-02-06').spdx, 'GPL-3.0-only');
});

test('Directus 10.1.0 already GPL-3.0 (converted 2026-05-11)', () => {
  const a = q(F.directus1090, '2023-05-11', '2026-12-30');
  assert.equal(a.change_date, '2026-05-11');
  assert.equal(a.spdx, 'GPL-3.0-only');
});

test('EMQX 5.2 Enterprise folder: fixed 2027-02-01 -> Apache-2.0', () => {
  const a = q(F.emqxKafka520, '2023-08-30', '2026-12-30');
  assert.equal(a.change_date, '2027-02-01');
  assert.equal(a.rule, 'fixed');
  assert.equal(a.spdx, 'BUSL-1.1');
  assert.equal(q(F.emqxKafka520, '2023-08-30', '2027-02-02').spdx, 'Apache-2.0');
});

test('BUSL fixed Change Date later than 4th anniversary: whichever comes first', () => {
  const text = F.surreal100.replace('2027-04-01', '2035-01-01');
  const a = q(text, '2023-09-13', '2027-09-13');
  assert.equal(a.rule, 'whichever-first');
  assert.equal(a.change_date, '2027-09-13');
  assert.equal(a.spdx, 'Apache-2.0');
});

test('FSL-1.1-Apache-2.0: two years (Sentry 23.12.0 -> Apache on 2025-12-19)', () => {
  const a = q(F.fslApache, '2023-12-19', '2026-12-30');
  assert.equal(a.source_license, 'FSL-1.1-Apache-2.0');
  assert.equal(a.change_date, '2025-12-19');
  assert.equal(a.spdx, 'Apache-2.0');
  assert.equal(q(F.fslApache, '2025-06-01', '2026-12-30').spdx, 'FSL-1.1-Apache-2.0');
});

test('FSL-1.1-MIT and FCL-1.0-ALv2', () => {
  const m = q(F.fslMit, '2025-06-01', '2027-06-01');
  assert.equal(m.source_license, 'FSL-1.1-MIT');
  assert.equal(m.spdx, 'MIT');
  const f = q(F.fcl, '2025-06-01', '2026-12-30');
  assert.equal(f.source_license, 'FCL-1.0-ALv2');
  assert.equal(f.change_date, '2027-06-01');
  assert.equal(f.spdx, 'FCL-1.0-ALv2');
});

test('plain licenses have no conversion', () => {
  for (const [t, id] of [[F.mit, 'MIT'], [F.apache, 'Apache-2.0'], [F.mpl, 'MPL-2.0'], [F.gpl3, 'GPL-3.0-only']]) {
    const a = q(t, '2024-01-01', '2026-12-30');
    assert.equal(a.spdx, id);
    assert.equal(a.change_date, null);
    assert.equal(a.converted, false);
  }
  assert.equal(parseLicense('hello').family, 'unknown');
});

test('helpers', () => {
  assert.equal(iso(addYears(parseDate('2024-02-29'), 3)), '2027-02-28');
  assert.equal(nameToSpdx('MPL 2.0'), 'MPL-2.0');
  assert.equal(nameToSpdx('Apache 2.0'), 'Apache-2.0');
  assert.equal(nameToSpdx('GPL v3'), 'GPL-3.0-only');
  assert.throws(() => q(F.directus1090, null, '2026-12-30'));
});

test('MPL-2.0 text that mentions the GNU GPL as Secondary License stays MPL-2.0 (Terraform 1.5.7)', () => {
  const mpl = 'Copyright (c) 2014 HashiCorp, Inc.\n\nMozilla Public License, version 2.0\n\n1. Definitions\n...\n1.12. "Secondary License"\n     means either the GNU General Public License, Version 2.0, the GNU Lesser\n     General Public License, Version 2.1, the GNU Affero General Public\n     License, Version 3.0, or any later versions of those licenses.\n';
  assert.equal(q(mpl, '2023-09-07', '2026-12-30').spdx, 'MPL-2.0');
});

// Multi-license notices (excerpts of the real files at the tags).
const REDIS_74 = `Starting on March 20th, 2024, Redis follows a dual-licensing model with all Redis project code
contributions under version 7.4 and subsequent releases governed by the Redis Software Grant and
Contributor License Agreement. After this date, contributions are subject to the user's choice of
the Redis Source Available License v2 (RSALv2) or the Server Side Public License v1 (SSPLv1), as
follows:


1. Redis Source Available License 2.0 (RSALv2) Agreement
========================================================
...
2. Server Side Public License (SSPL)
VERSION 1, OCTOBER 16, 2018`;
const REDIS_80 = `Starting with Redis 8, Redis Open Source is moving to a tri-licensing model with all new Redis code
contributions governed by the updated Redis Software Grant and Contributor License Agreement.
After this release, contributions are subject to your choice of: (a) the Redis Source Available License v2
(RSALv2);or (b) the Server Side Public License v1 (SSPLv1); or (c) the GNU Affero General Public License v3 (AGPLv3).
Redis Open Source 7.2 and prior releases remain subject to the BSDv3 clause license as referenced
in the REDISCONTRIBUTIONS.txt file.`;
const ES_710 = `Source code in this repository is covered by one of three licenses: (i) the
Apache License 2.0 (ii) an Apache License 2.0 compatible license (iii) the
Elastic License. The default license throughout the repository is Apache License
2.0 unless the header specifies another license. Elastic Licensed code is found
only in the x-pack directory.`;
const ES_816 = `Source code in this repository is covered by (i) a triple license under the "GNU
Affero General Public License v3.0 only", "the Server Side Public License, v 1",
and the "Elastic License 2.0", or (ii) an "Apache License 2.0" compatible
license or (iii) solely under the "Elastic License 2.0", in each case, as noted
in the applicable header. The default throughout the repository is a triple
license under the "GNU Affero General Public License v3.0 only", "the Server
Side Public License, v 1", and the "Elastic License 2.0", unless the header
specifies another license. Code that is licensed solely under the "Elastic
License 2.0" is found only in the x-pack folder.`;

test('Redis 7.4 notice is a choice of RSALv2 or SSPLv1, not just the first title', () => {
  const r = licenseAsOf({ text: REDIS_74, published: '2024-07-29', date: '2026-12-30' });
  assert.equal(r.spdx, 'LicenseRef-RSALv2 OR SSPL-1.0');
  assert.deepEqual(r.licenses, ['LicenseRef-RSALv2', 'SSPL-1.0']);
  assert.equal(r.choice, true);
  assert.equal(r.converted, false);
  assert.match(r.evidence.quotes[0], /user's choice of/);
});

test('Redis 8 notice adds AGPLv3 as a third choice and keeps the "7.2 and prior remain BSD" sentence as evidence', () => {
  const r = licenseAsOf({ text: REDIS_80, published: '2025-05-01', date: '2026-12-30' });
  assert.deepEqual(r.licenses, ['LicenseRef-RSALv2', 'SSPL-1.0', 'AGPL-3.0']);
  assert.ok(r.evidence.quotes.some((q) => /7\.2 and prior releases remain/.test(q)));
});

test('Elasticsearch root notice: repository default plus the x-pack exception', () => {
  const a = licenseAsOf({ text: ES_710, published: '2021-01-14', date: '2026-12-30' });
  assert.equal(a.spdx, 'Apache-2.0');
  assert.equal(a.choice, false);
  assert.equal(a.notice, 'default');
  assert.deepEqual(a.exceptions, [{ path: 'x-pack', licenses: ['LicenseRef-Elastic-License'] }]);
  const b = licenseAsOf({ text: ES_816, published: '2024-11-12', date: '2026-12-30' });
  assert.equal(b.spdx, 'AGPL-3.0-only OR SSPL-1.0 OR Elastic-2.0');
  assert.deepEqual(b.exceptions, [{ path: 'x-pack', licenses: ['Elastic-2.0'] }]);
});

test('hostile Change License / Change Date values stay linear (ReDoS in nameToSpdx, 31/12)', () => {
  const H = 'Business Source License 1.1\n\nChange Date: 2027-01-01\nChange License: ';
  const t0 = Date.now();
  for (const w of ['gpl ', 'agpl ', 'gnu general public license ', 'lgpl ']) {
    const r = licenseAsOf({ text: H + w.repeat(Math.ceil(256 * 1024 / w.length)), published: '2023-01-01', date: '2026-12-31' });
    assert.equal(r.family, 'BUSL');
  }
  nameToSpdx('agpl '.repeat(65536));
  assert.ok(Date.now() - t0 < 1000, `took ${Date.now() - t0} ms`);
  // Real values still parse.
  assert.equal(parseLicense(H + 'Mozilla Public License, version 2.0\n').changeLicense, 'MPL-2.0');
});

test('evidence quotes are capped (a 256 KB hostile line is not echoed back)', () => {
  const r = licenseAsOf({ text: 'Business Source License 1.1\nChange Date: 2027-01-01 ' + 'x'.repeat(256 * 1024) + '\n', published: '2023-01-01', date: '2026-12-31' });
  assert.ok(r.evidence.quotes.every((q) => q.length <= 300));
  assert.ok(JSON.stringify(r).length < 5000);
});
