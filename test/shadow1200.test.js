// 31/12 12:00: a branch named like a tag (mongodb/mongo branch r3.6.8) won the bare name on raw.githubusercontent.com
// and commits/<x>.atom, so tag=r3.6.8 answered the branch (SSPL, 2019-10-24) instead of the tag (AGPL, 2018-09-10).
import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchFacts, rawUrl } from '../src/fetch.js';

const AGPL = 'GNU AFFERO GENERAL PUBLIC LICENSE\nVersion 3, 19 November 2007\n';
const SSPL = 'Server Side Public License\nVERSION 1, OCTOBER 16, 2018\n';
const atom = (d) => `<feed><entry><updated>${d}T10:00:00Z</updated></entry></feed>`;
const R = 'mongodb/mongo';
// Fake GitHub where r3.6.8 is BOTH a tag (AGPL, 2018-09-10) and a branch (SSPL, 2019-10-24); 'dev' is only a branch.
function gh(seen = []) {
  const m = {
    [`https://raw.githubusercontent.com/${R}/refs/tags/r3.6.8/GNU-AGPL-3.0.txt`]: AGPL,
    [`https://raw.githubusercontent.com/${R}/r3.6.8/LICENSE-Community.txt`]: SSPL,
    [`https://github.com/${R}/commits/refs/tags/r3.6.8.atom`]: atom('2018-09-10'),
    [`https://github.com/${R}/commits/r3.6.8.atom`]: atom('2019-10-24'),
    [`https://raw.githubusercontent.com/${R}/dev/LICENSE-Community.txt`]: SSPL,
    [`https://github.com/${R}/commits/dev.atom`]: atom('2020-01-02'),
    [`https://github.com/${R}/commits/refs/tags/notag.atom`]: atom('2021-01-01'),
    [`https://github.com/${R}/tags.atom`]: "<feed><entry><title>r8.0.0</title><updated>2025-01-01T00:00:00Z</updated></entry></feed>",
  };
  return async (u) => { u = String(u); seen.push(u); return u in m ? new Response(m[u]) : new Response('Not Found', { status: 404 }); };
}

test('tag shadowed by a same-named branch: license and date come from the tag', async () => {
  const f = await fetchFacts({ repo: R, tag: 'r3.6.8' }, gh());
  assert.equal(f.lic.url, rawUrl(R, 'r3.6.8', 'GNU-AGPL-3.0.txt'));
  assert.match(f.lic.url, /\/refs\/tags\/r3\.6\.8\//);
  assert.match(f.lic.text, /AFFERO/);
  assert.equal(f.pub.date, '2018-09-10');
});

test('a ref that is not a tag (branch or sha) is still read by its bare name', async () => {
  const f = await fetchFacts({ repo: R, tag: 'dev' }, gh());
  assert.equal(f.lic.url, `https://raw.githubusercontent.com/${R}/dev/LICENSE-Community.txt`);
  assert.equal(f.pub.date, '2020-01-02');
});

test('an existing tag with no license file does not retry by the bare name (no branch read)', async () => {
  const seen = [];
  await assert.rejects(fetchFacts({ repo: R, tag: 'notag' }, gh(seen)), (e) => e.status === 404 && /no license file/.test(e.message));
  assert.ok(!seen.some((u) => u.includes('raw.githubusercontent.com') && !u.includes('/refs/tags/')));
});

test('missing ref: one extra feed call, then the usual 404', async () => {
  await assert.rejects(fetchFacts({ repo: R, tag: 'r9.9.9' }, gh()), (e) => e.status === 404 && /tag r9\.9\.9 not found/.test(e.message));
});
