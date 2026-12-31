// 31/12 14:40: n8n. Tags like n8n@1.0.0 were refused (400), Commons Clause answered plain "Apache-2.0" (wrong: the
// clause forbids selling), and the Sustainable Use License (SPDX SUL-1.0) was "not recognised". Excerpts of the real
// LICENSE.md at n8n@0.165.0, n8n@0.170.0 and n8n@1.0.0 (read 31/12 at refs/tags/n8n%40<v>).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseLicense, licenseAsOf } from '../src/asof.js';
import { bySemver, refOf } from '../src/fetch.js';
import { validate } from '../worker/index.js';

const cc = `“Commons Clause” License Condition v1.0

The Software is provided to you by the Licensor under the
License, as defined below, subject to the following condition.

Without limiting other conditions in the License, the grant
of rights under the License will not include, and the License
does not grant to you, the right to Sell the Software.

Software: n8n

License: Apache 2.0 with Commons Clause

Licensor: n8n GmbH


                                 Apache License
                           Version 2.0, January 2004
`;
const sul = `# Sustainable Use License

Version 1.0

## Acceptance

By using the software, you agree to all of the terms and conditions below.
`;
const sul1 = `# License

Portions of this software are licensed as follows:

- Content of branches other than the main branch (i.e. "master") are not licensed.
- All source code files that contain ".ee." in their filename are licensed under the
  "n8n Enterprise License" defined in "LICENSE_EE.md".
- All third party components incorporated into the n8n Software are licensed under the original license
  provided by the owner of the applicable component.
- Content outside of the above mentioned files or restrictions is available under the "Sustainable Use
  License" as defined below.

${sul.replace('# ', '## ')}`;

test('Commons Clause is not plain Apache-2.0', () => {
  const p = parseLicense(cc);
  assert.equal(p.spdx, 'Apache-2.0 AND LicenseRef-Commons-Clause');
  assert.match(p.restriction, /Sell/);
  const r = licenseAsOf({ text: cc, published: '2022-02-28', date: '2022-03-01' });
  assert.equal(r.license_on_date, 'Apache-2.0 AND LicenseRef-Commons-Clause');
  assert.match(r.restriction, /not an open-source license/);
  assert.equal(r.converts, false);
});

test('Apache without the clause stays Apache-2.0', () => {
  assert.equal(parseLicense(cc.split('Software: n8n')[1].replace('with Commons Clause', '')).spdx, 'Apache-2.0');
});

test('Sustainable Use License = SUL-1.0', () => {
  assert.equal(parseLicense(sul).spdx, 'SUL-1.0');
  const p = parseLicense(sul1);
  assert.equal(p.spdx, 'SUL-1.0');
  assert.match(p.scope, /\.ee\./);
  assert.deepEqual(p.exceptions, [{ path: '*.ee.*', licenses: ['LicenseRef-n8n-Enterprise-License'] }]);
  const r = licenseAsOf({ text: sul1, published: '2023-06-27', date: '2026-12-31' });
  assert.equal(r.license_on_date, 'SUL-1.0');
  assert.ok(r.scope && r.exceptions);
});

test('tags with @ (n8n@1.0.0) are accepted and encoded; lone @ is not', () => {
  assert.equal(validate({ repo: 'n8n-io/n8n', tag: 'n8n@1.0.0', date: '2026-12-31' }), null);
  assert.ok(validate({ repo: 'n8n-io/n8n', tag: '@', date: '2026-12-31' }));
  assert.ok(validate({ repo: 'n8n-io/n8n', tag: 'a@{1}', date: '2026-12-31' }));
  assert.equal(refOf('n8n@1.0.0'), 'refs/tags/n8n%401.0.0');
});

test('n8n@ tags sort by the version after @, not the 8 in n8n', () => {
  assert.deepEqual(bySemver(['n8n@1.9.0', 'n8n@2.0.0', 'n8n@1.10.0']), ['n8n@2.0.0', 'n8n@1.10.0', 'n8n@1.9.0']);
});

test('date-only: n8n@3.7.6 beats an older-line patch and moving tags (cético 14:40)', async () => {
  const { pickReleaseInfo } = await import('../src/fetch.js');
  const rel = (tag_name, d) => ({ tag_name, published_at: `${d}T00:00:00Z`, draft: false, prerelease: false });
  const info = pickReleaseInfo([rel('n8n@2.50.21', '2026-12-28'), rel('stable', '2026-12-28'), rel('v2', '2026-12-28'), rel('n8n@3.7.6', '2026-12-20')], '2026-12-29');
  assert.equal(info.pick.tag_name, 'n8n@3.7.6');
  assert.equal(info.latest.tag_name, 'n8n@2.50.21');
});

test('SUL evidence quotes the title, not the ".ee. files are NOT under SUL" line, without duplicates', () => {
  const t = sul1.replace('- All source code files that contain ".ee."', '- Source code files that contain ".ee." in their filename are NOT licensed under the Sustainable Use License.\n- All source code files that contain ".ee."');
  const p = parseLicense(t);
  assert.equal(p.spdx, 'SUL-1.0');
  assert.match(p.evidence[0], /^#+ Sustainable Use License$/);
  assert.equal(new Set(p.evidence).size, p.evidence.length);
});
