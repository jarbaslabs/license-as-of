// Network side (not run in tests). Works in Node 20+, browsers and Cloudflare Workers (global fetch).
// raw.githubusercontent.com needs no key and does not count against the GitHub API limit;
// api.github.com is keyless at 60 requests/hour per IP: we use 1 per lookup (release date); the commit date comes from
// the github.com Atom feed, which needs no key and keeps working when the API quota is spent.
import { licenseAsOf } from './asof.js';

export const LICENSE_PATHS = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'license.md', 'licenses/bsl.md', 'LICENSE-BSL', 'COPYING'];
// Browsers set their own User-Agent; Node/Workers need one (some APIs refuse requests without it).
const UA = typeof window === 'undefined' ? { 'User-Agent': 'license-as-of (Jarbas Labs)' } : {};

export function rawUrl(repo, tag, path) {
  return `https://raw.githubusercontent.com/${repo}/${encodeURIComponent(tag)}/${path}`;
}

// License texts are small (AGPL ~34 KB); a hostile repo can point at a huge file. Read at most MAX_TEXT bytes.
export const MAX_TEXT = 256 * 1024;
export async function readCapped(r, max = MAX_TEXT) {
  if (!r.body || !r.body.getReader) return (await r.text()).slice(0, max);
  const reader = r.body.getReader(), chunks = [];
  let n = 0;
  while (n < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value); n += value.length;
  }
  if (n >= max) reader.cancel().catch(() => {});
  const all = new Uint8Array(Math.min(n, max));
  let o = 0;
  for (const c of chunks) { const k = c.subarray(0, all.length - o); all.set(k, o); o += k.length; if (o >= all.length) break; }
  return new TextDecoder().decode(all);
}

/** First license file found at the tag. extraPaths go first (e.g. EMQX apps/emqx_bridge_kafka/BSL.txt). */
export async function fetchLicenseAtTag(repo, tag, extraPaths = [], f = fetch) {
  for (const path of [...extraPaths, ...LICENSE_PATHS]) {
    const url = rawUrl(repo, tag, path);
    const r = await f(url);
    if (r.ok) return { url, path, text: await readCapped(r) };
  }
  throw new Error(`no license file found at ${repo}@${tag}`);
}

/** Committer date of the tagged commit from github.com's public Atom feed (commits/<tag>.atom): keyless and outside
 * the 60/hour api.github.com quota. Returns null if the feed is missing or unreadable. */
export async function fetchCommitDateAtom(repo, tag, f = fetch) {
  if (typeof window !== 'undefined') return null; // github.com sends no CORS headers: browsers use the API path
  const r = await f(`https://github.com/${repo}/commits/${encodeURIComponent(tag)}.atom`, { headers: UA });
  if (!r.ok) return null;
  return parseCommitAtom(await readCapped(r, 64 * 1024));
}
export function parseCommitAtom(xml) {
  const i = xml.indexOf('<entry>');
  if (i < 0) return null;
  const e = xml.slice(i, xml.indexOf('</entry>', i) > 0 ? xml.indexOf('</entry>', i) : i + 4000);
  const d = /<updated>(\d{4}-\d{2}-\d{2})T[^<]{0,40}<\/updated>/.exec(e);
  const sha = /Grit::Commit\/([0-9a-f]{40})</.exec(e);
  const link = /<link[^>]{0,200}href="(https:\/\/github\.com\/[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}\/commit\/[0-9a-f]{40})"/.exec(e);
  if (!d) return null;
  return { date: d[1], source: link ? link[1] : null, sha: sha ? sha[1] : null, kind: 'commit' };
}

/** Publish date of a tag: the EARLIEST of the GitHub release published_at and the tagged commit's committer date
 * (BUSL counts from first public distribution; e.g. Vault v1.15.0 release says 2023-09-26, commit 2023-09-22).
 * Commit date comes from the keyless Atom feed first; api.github.com/commits only if the feed fails. */
export async function fetchTagDate(repo, tag, f = fetch) {
  const api = `https://api.github.com/repos/${repo}`;
  const found = [];
  const [rel, atom] = await Promise.all([
    f(`${api}/releases/tags/${encodeURIComponent(tag)}`, { headers: UA }),
    fetchCommitDateAtom(repo, tag, f).catch(() => null),
  ]);
  if (rel.ok) {
    const j = await rel.json();
    if (j && typeof j.published_at === 'string') found.push({ date: j.published_at.slice(0, 10), source: j.html_url, kind: 'release' });
  }
  if (atom) found.push({ date: atom.date, source: atom.source || `https://github.com/${repo}/commits/${encodeURIComponent(tag)}`, kind: 'commit' });
  let status = rel.status;
  if (!atom) {
    const c = await f(`${api}/commits/${encodeURIComponent(tag)}`, { headers: UA });
    status = c.status;
    if (c.ok) {
      const j = await c.json();
      const d = j && j.commit && j.commit.committer && j.commit.committer.date;
      if (typeof d === 'string') found.push({ date: d.slice(0, 10), source: j.html_url, kind: 'commit' });
    }
  }
  if (!found.length && (status === 403 || status === 429)) throw new Error(`GitHub API rate limit reached, try again later (HTTP ${status})`);
  if (!found.length) throw new Error(`tag date not found for ${repo}@${tag} (HTTP ${status})`);
  return found.sort((a, b) => a.date.localeCompare(b.date))[0];
}

/** One call: which license did repo@tag have on date? */
export async function lookup({ repo, tag, date, published = null, paths = [] }, f = fetch) {
  return answer(await fetchFacts({ repo, tag, published, paths }, f), date);
}

/** Network part only (does not depend on the date asked about, so it can be cached per repo/tag/path). */
export async function fetchFacts({ repo, tag, published = null, paths = [] }, f = fetch) {
  const lic = await fetchLicenseAtTag(repo, tag, paths, f);
  const pub = published ? { date: published, source: 'given', kind: 'given' } : await fetchTagDate(repo, tag, f);
  return { repo, tag, lic: { url: lic.url, text: lic.text }, pub };
}

/** Offline part: the answer for one date from fetched facts. */
export function answer({ repo, tag, lic, pub }, date) {
  const ans = licenseAsOf({ text: lic.text, published: pub.date, date, source: lic.url });
  return { repo, tag, ...ans, evidence: { ...ans.evidence, license_file: lic.url, published_source: pub.source, published_kind: pub.kind } };
}

// CLI: node src/fetch.js hashicorp/terraform v1.6.0 2026-12-30 [path]
if (typeof process !== 'undefined' && process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const [repo, tag, date = new Date().toISOString().slice(0, 10), path] = process.argv.slice(2);
  lookup({ repo, tag, date, paths: path ? [path] : [] })
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => { console.error(e.message); process.exit(1); });
}
