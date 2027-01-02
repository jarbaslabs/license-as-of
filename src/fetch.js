// Network side (not run in tests). Works in Node 20+, browsers and Cloudflare Workers (global fetch).
// raw.githubusercontent.com needs no key and does not count against the GitHub API limit;
// api.github.com is keyless at 60 requests/hour per IP: we use 1 per lookup (release date); the commit date comes from
// the github.com Atom feed, which needs no key and keeps working when the API quota is spent.
import { licenseAsOf } from './asof.js';

export const LICENSE_PATHS = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENSE.TXT', 'license', 'license.md', 'licenses/bsl.md', 'LICENSE-BSL', 'COPYING', 'LICENSE-Community.txt', 'GNU-AGPL-3.0.txt'];
// LICENSE-Community.txt last: only MongoDB uses it (no root LICENSE there, checked 31/12), so no repo that already
// worked changes answer; at r4.0.3 it is a short AGPL v3 notice (GNU-AGPL-3.0.txt next to it), from r4.0.4 the SSPL v1 text.
// GNU-AGPL-3.0.txt after it: MongoDB tags before LICENSE-Community.txt existed (r3.6.8 tag, 2018-09-10) carry only that file.
// Browsers set their own User-Agent; Node/Workers need one (some APIs refuse requests without it).
const UA = typeof window === 'undefined' ? { 'User-Agent': 'license-as-of (Factota)' } : {};

// Ref for a tag: refs/tags/<tag>, not the bare name. A branch named like a tag wins the bare name on
// raw.githubusercontent.com and commits/<x>.atom (mongodb/mongo has branches r3.6.8, r4.2.0...: bare r3.6.8 = the
// branch, SSPL 2019-10-24; refs/tags/r3.6.8 = the tag, AGPL 2018-09-10, checked 31/12). plain = bare name, only for
// refs that are not tags (a branch or commit sha a client sends as tag).
export const refOf = (tag, plain = false) => (plain ? '' : 'refs/tags/') + encodeURIComponent(tag);
export function rawUrl(repo, tag, path, plain = false) {
  return `https://raw.githubusercontent.com/${repo}/${refOf(tag, plain)}/${path}`;
}
const commitAtom = (repo, tag, plain = false) => `https://github.com/${repo}/commits/${refOf(tag, plain)}.atom`;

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

/** Error with an HTTP status and extra JSON fields for the API answer (e.g. latest tags). */
export class LookupError extends Error {
  constructor(message, status, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

/** Newest tags from github.com's public tags feed (keyless, outside the API quota; newest ~10, with dates).
 * Returns null when the repo is missing (404) or in browsers (no CORS on github.com). */
export async function fetchTagFeed(repo, f = fetch) {
  if (typeof window !== 'undefined') return null;
  const r = await f(`https://github.com/${repo}/tags.atom`, { headers: UA });
  if (!r.ok) return r.status === 404 ? { missing: true, tags: [] } : null;
  return { missing: false, tags: parseTagAtom(await readCapped(r, 64 * 1024)) };
}
export function parseTagAtom(xml) {
  const out = [];
  for (const e of String(xml).split('<entry>').slice(1, 21)) {
    const t = /<title>([^<]{1,120})<\/title>/.exec(e), d = /<updated>(\d{4}-\d{2}-\d{2})T/.exec(e);
    if (t && d) out.push({ tag: t[1].trim(), date: d[1] });
  }
  return out;
}

const example = (repo, tag) => `https://license-as-of.factota.dev/api/asof?repo=${repo}&tag=${encodeURIComponent(tag)}`;

/** Called only after the first license path misses (so the happy path spends nothing): does the tag exist?
 * Keyless github.com calls: commits/refs/tags/<tag>.atom ('tag'); if 404, commits/<tag>.atom ('other': a branch or
 * sha, read by its bare name); tags.atom only when neither exists (throws 404). 'unknown' when github.com failed. */
export async function checkTag(repo, tag, f = fetch) {
  if (typeof window !== 'undefined') return 'browser'; // no CORS on github.com feeds: existence cannot be checked here
  const r = await f(commitAtom(repo, tag), { headers: UA }).catch(() => null);
  if (r && r.ok) return 'tag';
  if (!r || r.status !== 404) return 'unknown'; // unknown: keep looking for the license file
  const p = await f(commitAtom(repo, tag, true), { headers: UA }).catch(() => null);
  if (!p || p.status !== 404) return 'other';
  const feed = await fetchTagFeed(repo, f).catch(() => null);
  if (feed && feed.missing) throw new LookupError(`repo ${repo} not found on GitHub`, 404, { hint: 'repo must be an existing public GitHub owner/name, e.g. hashicorp/terraform' });
  // Tag names from the feed are untrusted (they reach MCP text): keep only plain git tag names.
  const latest = feed ? bySemver(feed.tags.map((t) => t.tag).filter((t) => TAG_OK.test(t) && !t.includes('..'))).slice(0, 5) : [];
  // '1.6.0' for a repo tagging 'v1.6.0': suggest it (no extra call; the client resends).
  const vTag = /^\d+(\.\d+)+$/.test(tag) && latest.some((t) => /^v\d/.test(t)) ? `v${tag}` : null;
  throw new LookupError(`tag ${tag} not found in ${repo}${vTag ? `; did you mean ${vTag}?` : ''}`, 404, {
    ...(vTag ? { did_you_mean: vTag, did_you_mean_example: example(repo, vTag) } : {}),
    latest_tags: latest,
    hint: 'send an existing tag, or omit tag and send date=YYYY-MM-DD to use the highest-version release published on or before that date',
    ...(latest.length ? { example: example(repo, latest[0]) } : {}),
  });
}

const SEG = /^[A-Za-z0-9_+-][A-Za-z0-9_.+-]{0,99}$/;
/** If text is a git symlink body (one relative path, nothing else), the target resolved against path's folder;
 * else null. Repo content is untrusted: only plain segments, no absolute paths, no climbing above the repo root. */
export function symlinkTarget(path, text) {
  const t = String(text).trim();
  if (t.length > 200 || !/^[A-Za-z0-9_.\/+-]+$/.test(t) || t.startsWith('/')) return null;
  const out = path.split('/').slice(0, -1);
  for (const seg of t.split('/')) {
    if (seg === '.' || seg === '') continue;
    if (seg === '..') { if (!out.length) return null; out.pop(); continue; }
    if (!SEG.test(seg)) return null;
    out.push(seg);
  }
  return out.length ? out.join('/') : null;
}

// Root LICENSE that is only a notice pointing at a BUSL text in licenses/ (CockroachDB up to v24.2, checked 31/12:
// v24.1/v24.2 drop the 'licenses directory' sentence, so the marker is 'variously licensed'. "Source code in a given file is licensed under the BSL ... unless otherwise noted"). Fixed candidate paths only:
// nothing from the (untrusted) notice text becomes a path.
const POINTER_PATHS = ['licenses/BSL.txt', 'licenses/BSL.md', 'licenses/BUSL.txt'];
export function bslPointer(text) {
  const t = String(text || '');
  // No nested/adjacent quantifiers here (repo text is hostile): the old [^.]*...[^.]* and \s*\n\s*\n?\s* forms took
  // 20 s of CPU on a crafted 4000-char LICENSE. One sentence at a time, single-quantifier searches only.
  if (t.length > 4000) return null;
  const flat = t.replace(/\s+/g, ' ');
  if (/business source license 1\.1 parameters/i.test(flat) || !/\bvariously licensed\b/i.test(flat)) return null;
  const parts = flat.split('.');
  for (let i = 0; i < parts.length - 1; i++) { // the last part has no closing period
    const s = parts[i], at = s.search(/\blicensed under the (?:BSL|BUSL|Business Source License)\b/i);
    if (at >= 0 && /\bunless otherwise noted/i.test(s.slice(at))) return (s + '.').trim().slice(0, 300);
  }
  return null;
}

async function followPointer(repo, tag, found, f, plain = false) {
  const quote = bslPointer(found.text);
  if (!quote) return found;
  for (const path of POINTER_PATHS) {
    const url = rawUrl(repo, tag, path, plain);
    const r = await f(url);
    if (!r.ok) continue;
    const text = await readCapped(r);
    if (/business source license/i.test(text.slice(0, 4000))) return { url, path, text, pointer: { url: found.url, path: found.path, quote } };
  }
  return found;
}

/** First license file found at the tag (read at refs/tags/<tag>). extraPaths go first (e.g. EMQX
 * apps/emqx_bridge_kafka/BSL.txt). Not a tag but a branch or sha: read again by the bare name (result has plain: true). */
export async function fetchLicenseAtTag(repo, tag, extraPaths = [], f = fetch) {
  let kind = null, transient = 0;
  for (const plain of [false, true]) {
    if (plain && kind === 'tag') break; // the tag exists and has no license file at these paths
    for (const path of [...extraPaths, ...LICENSE_PATHS]) {
      const url = rawUrl(repo, tag, path, plain);
      const r = await f(url);
      if (r.status === 429 || r.status >= 500) transient = r.status;
      if (r.ok) {
        const mark = plain ? { plain: true } : {};
        const text = await readCapped(r);
        const target = symlinkTarget(path, text);
        if (!target) return { ...(await followPointer(repo, tag, { url, path, text }, f, plain)), ...mark };
        // A git symlink comes out of raw.githubusercontent.com as its target path (MaxScale LICENSE.TXT ->
        // licenses/LICENSE2402.TXT, checked 31/12). Follow it once; a link to another link is not followed.
        const turl = rawUrl(repo, tag, target, plain);
        const t = await f(turl);
        if (t.ok) {
          const ttext = await readCapped(t);
          if (!symlinkTarget(target, ttext)) return { url: turl, path: target, text: ttext, symlink: path, ...mark };
        }
        // Target missing (or a link again): it was not a symlink after all (a LICENSE whose whole text is 'MIT').
        return { url, path, text, ...mark };
      }
      if (kind === null) kind = await checkTag(repo, tag, f);
      if (kind === 'other' && !plain) break; // not a tag: go straight to the bare-name pass
    }
  }
  // A 429/5xx on any path means "not found" is not proven: 502, so it is not kept in the 10-min negative cache.
  if (transient) throw new LookupError(`could not read the license files of ${repo}@${tag} (HTTP ${transient}); try again later`, 502);
  // github.com failed while checking the tag ('unknown'): its existence is not proven either, so 502 (not cached), not 404.
  if (kind === 'browser') throw new LookupError(`no license file found at ${repo}@${tag}`, 404, { hint: 'the tag may not exist, or the license lives in a subfolder (send path=<file path>)' });
  if (kind !== 'tag' && kind !== 'other') throw new LookupError(`could not confirm ${repo}@${tag} on GitHub (github.com unavailable); try again later`, 502);
  const what = kind === 'tag' ? 'the tag exists' : 'the ref exists (a branch or commit, read by its name)';
  throw new LookupError(`no license file found at ${repo}@${tag}`, 404, { hint: `${what}; if the license lives in a subfolder, send path=<file path>` });
}

const PRE = /[-.+_](rc|alpha|beta|pre|preview|dev|snapshot|nightly)[-.]?\d*/i;
const TAG_OK = /^[A-Za-z0-9_.+\/@-]{1,120}$/;
// A release counts from published_at (when it became downloadable), not created_at: GitHub sets created_at from the
// tagged commit, and Vault's ent-changelog-* releases even carry a created_at weeks after published_at (checked 31/12).
// Only an ISO date counts (a hostile repo's API mirror or a bad cache entry must not put free text in answers).
const ISO_DAY = /^\d{4}-\d{2}-\d{2}/;
const relDate = (r) => { const d = (typeof r.published_at === 'string' ? r.published_at : typeof r.created_at === 'string' ? r.created_at : '').slice(0, 10); return ISO_DAY.test(d) ? d : null; };
// Version-like tags (v1.2.3, 7.2.4, release-1.2): when a page has any, non-version releases (ent-changelog-1.15.8) are skipped.
const VER = /^([A-Za-z0-9_.\/-]*@)?(v|release-|rel-)?\d+(\.\d+)+$/i; // n8n@3.7.6 counts as a version (31/12)
// n8n@1.0.0 (monorepo-style tags): the version is after the last '@', or 'n8n' would read as version 8.
const verKey = (t) => (/\d+(\.\d+)*/.exec(t.slice(t.lastIndexOf('@') + 1)) || ['0'])[0].split('.').map(Number);
const verCmp = (a, b) => { const x = verKey(a), y = verKey(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
/** Tags for latest_tags: version-like ones first, highest version first (the feed is by date, so v1.16.7 could come
 * before v1.17.0); other tags after them, in feed order. Prereleases sort just below their release. */
export function bySemver(tags) {
  const v = (t) => /\d+(\.\d+)+/.test(t);
  const ver = tags.filter(v).map((t, i) => ({ t, i })).sort((a, b) => verCmp(b.t, a.t) || (PRE.test(a.t) - PRE.test(b.t)) || a.i - b.i).map((x) => x.t);
  return [...ver, ...tags.filter((t) => !v(t))];
}

/** Pick the release a date-only query means: among releases published on or before date (drafts, prereleases and
 * -rc/-beta/... tags skipped; if the list has version-like tags, only those count), the HIGHEST version, so a late
 * backport of an old line (Terraform v1.4.7 published 2023-09-13, after v1.5.7 on 2023-09-07) does not shadow the
 * main line. Without version-like tags: the latest published (same day: higher version). pickRelease.latest holds
 * the latest-published one when it differs, so the answer can say so. */
export function pickReleaseInfo(releases, date) {
  const ok = (releases || []).filter((r) => r && !r.draft && !r.prerelease && typeof r.tag_name === 'string' && TAG_OK.test(r.tag_name) && !r.tag_name.includes('..') && !PRE.test(r.tag_name));
  const vers = ok.some((r) => VER.test(r.tag_name));
  const pool = vers ? ok.filter((r) => VER.test(r.tag_name)) : ok;
  let best = null, high = null;
  for (const r of pool) {
    const d = relDate(r);
    if (!d || d > date) continue;
    if (!best || d > best.d || (d === best.d && verCmp(r.tag_name, best.r.tag_name) > 0)) best = { r, d };
    if (!high || verCmp(r.tag_name, high.tag_name) > 0) high = r;
  }
  if (!best) return { pick: null, latest: null, vers };
  const pick = vers ? high : best.r;
  return { pick, latest: pick === best.r ? null : best.r, vers };
}
/** pickRelease kept for callers/tests; .latest mirrors the last call (always reset, also when nothing matches). */
export function pickRelease(releases, date) {
  const { pick, latest } = pickReleaseInfo(releases, date);
  pickRelease.latest = latest;
  return pick;
}

const daysBetween = (a, b) => Math.abs(Date.parse(b) - Date.parse(a)) / 864e5;
/** Date-only query: which tag was the highest-version release on date? GitHub API: 1 call per page of 100 releases
 * (newest first), at most maxPages (default 2: a busy repo like Vault reaches back ~3.5 years on page 1).
 * Repos with no releases fall back to the keyless tags feed (newest ~10 tags only). */
export async function resolveTag(repo, date, f = fetch, maxPages = 2) {
  const api = `https://api.github.com/repos/${repo}/releases?per_page=100`;
  let calls = 0, seen = 0, oldest = null, all = [], done = null;
  for (let page = 1; page <= maxPages; page++) {
    const r = await f(`${api}&page=${page}`, { headers: UA });
    if (!(r.status === 200 && r.headers && r.headers.get && r.headers.get('x-lao-cache') === 'hit')) calls++; // page served from our cache (only ever a 200): no API call; upstream errors pass through with their own headers
    if (done && r.status !== 200) return { ...done, partial: true }; // extra page past the cut failed: keep the answer we already have (not cached for a day)
    if (r.status === 403 || r.status === 429) throw await quotaError(repo, date, r, f);
    if (r.status === 404) throw new LookupError(`repo ${repo} not found on GitHub`, 404, { hint: 'repo must be an existing public GitHub owner/name, e.g. hashicorp/terraform' });
    if (!r.ok) throw new LookupError(`could not list releases of ${repo} (HTTP ${r.status}); send tag instead`, 502);
    const list = await r.json();
    if (!Array.isArray(list)) { if (done) return { ...done, partial: true }; break; }
    seen += list.length;
    all = all.concat(list);
    let pageOldest = null;
    for (const x of list) { const d = relDate(x); if (d && (!oldest || d < oldest)) oldest = d; if (d && (!pageOldest || d < pageOldest)) pageOldest = d; }
    const { pick: hit, latest, vers } = pickReleaseInfo(all, date);
    // Newest first (GitHub sorts by created_at, close to published_at): a later page holds older releases. But with
    // version tags the highest version on date can sit just past the page cut (a main-line release a few weeks older
    // than the old-line patches at the end of this page): if the pick is near the cut, read the next page too.
    const nearCut = vers && hit && list.length === 100 && page < maxPages && pageOldest && relDate(hit) && daysBetween(pageOldest, relDate(hit)) <= 90;
    if (hit) {
      const how = latest
        ? `highest version among GitHub releases (not draft or prerelease) published on or before ${date}; the latest one published by then was ${latest.tag_name} (${relDate(latest)}), a patch of an older line: send tag=${latest.tag_name} for that one`
        : vers ? `latest GitHub release (not draft or prerelease) published on or before ${date}, also the highest version by then`
          : `latest GitHub release (not draft or prerelease) published on or before ${date} (tags are not version numbers, so no version ordering)`;
      done = { ...resolved(hit, how, calls, seen), ...(latest ? { latest_published: latest.tag_name } : {}) };
      if (!nearCut) return done;
    }
    if (list.length < 100) break;
  }
  if (done) return done;
  if (!seen) {
    const feed = await fetchTagFeed(repo, f).catch(() => null);
    const t = feed && feed.tags.filter((x) => x.date <= date && TAG_OK.test(x.tag) && !x.tag.includes('..') && !PRE.test(x.tag)).sort((a, b) => b.date.localeCompare(a.date))[0];
    if (t) return { tag: t.tag, how: `repo has no GitHub releases; newest tag (from the tags feed, newest ~10 only) dated on or before ${date}`, github_api_calls: calls, release: null };
  }
  throw new LookupError(`no release of ${repo} published on or before ${date} found${seen ? ` in the newest ${seen} releases` : ''}; send tag`, 400, {
    hint: 'send tag=<git tag> (e.g. v1.6.0) with date', ...(oldest ? { oldest_release_seen: oldest } : {}) });
}
/** Seconds until GitHub's keyless quota resets (x-ratelimit-reset, epoch seconds), clamped to 60..3600; 600 if unknown. */
export function retryAfter(r, now = Date.now()) {
  const reset = Number(r && r.headers && r.headers.get && r.headers.get('x-ratelimit-reset'));
  if (!Number.isFinite(reset) || reset <= 0) return 600;
  return Math.min(3600, Math.max(60, Math.ceil(reset - now / 1000)));
}
/** Date-only query hit the shared API quota: say when to retry, and offer the tag query, which reads the license and
 * commit date from keyless github.com sources and works without the API. Example tag from the keyless tags feed. */
async function quotaError(repo, date, r, f) {
  const feed = await fetchTagFeed(repo, f).catch(() => null);
  const tags = feed ? feed.tags.filter((x) => TAG_OK.test(x.tag) && !x.tag.includes('..') && !PRE.test(x.tag)) : [];
  // Same preference as pickRelease: version-like tags only when any (Vault's sdk/v0.26.0 is not a Vault release),
  // same day -> higher version. Feed dates are commit dates, so this is a suggestion, not the date-only resolution.
  const vers = tags.filter((x) => VER.test(x.tag));
  const near = (vers.length ? vers : tags).filter((x) => x.date <= date)
    .sort((a, b) => b.date.localeCompare(a.date) || verCmp(b.tag, a.tag))[0];
  const secs = retryAfter(r);
  return new LookupError(`GitHub API rate limit reached (HTTP ${r.status}): retry in ${secs} s, or send tag (tag lookups do not need the GitHub API)`, 503, {
    retry_after_seconds: secs,
    hint: 'send tag=<git tag> with date; tag lookups read the LICENSE and the commit date from keyless github.com sources. example uses the newest tag in the tags feed dated on or before date (commit date): check it is the release you mean',
    ...(tags.length ? { latest_tags: bySemver(tags.map((x) => x.tag)).slice(0, 5) } : {}),
    ...(near ? { example: `${example(repo, near.tag)}&date=${date}` } : {}),
  });
}
function resolved(rel, how, calls, seen) {
  return { tag: rel.tag_name, how, github_api_calls: calls, releases_seen: seen,
    release: { published_at: rel.published_at, html_url: rel.html_url } };
}

/** Committer date of the tagged commit from github.com's public Atom feed (commits/<tag>.atom): keyless and outside
 * the 60/hour api.github.com quota. Returns null if the feed is missing or unreadable. */
export async function fetchCommitDateAtom(repo, tag, f = fetch, plain = false) {
  if (typeof window !== 'undefined') return null; // github.com sends no CORS headers: browsers use the API path
  const r = await f(commitAtom(repo, tag, plain), { headers: UA });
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
export async function fetchTagDate(repo, tag, f = fetch, release = null, plain = false) {
  const api = `https://api.github.com/repos/${repo}`;
  const found = [];
  const [rel, atom] = await Promise.all([
    release ? Response.json(release) : f(`${api}/releases/tags/${encodeURIComponent(tag)}`, { headers: UA }),
    fetchCommitDateAtom(repo, tag, f, plain).catch(() => null),
  ]);
  if (rel.ok) {
    const j = await rel.json();
    if (j && typeof j.published_at === 'string' && ISO_DAY.test(j.published_at)) found.push({ date: j.published_at.slice(0, 10), source: j.html_url, kind: 'release' });
  }
  if (atom) found.push({ date: atom.date, source: atom.source || `https://github.com/${repo}/commits/${refOf(tag, plain)}`, kind: 'commit' });
  let status = rel.status;
  if (!atom) {
    // API fallback (feed failed): refs/tags/<tag> too, so a same-named branch cannot win here either.
    const c = await f(`${api}/commits/${refOf(tag, plain)}`, { headers: UA });
    status = c.status;
    if (c.ok) {
      const j = await c.json();
      const d = j && j.commit && j.commit.committer && j.commit.committer.date;
      if (typeof d === 'string') found.push({ date: d.slice(0, 10), source: j.html_url, kind: 'commit' });
    }
  }
  if (!found.length && (status === 403 || status === 429)) throw new LookupError(`GitHub API rate limit reached, try again later (HTTP ${status})`, 503);
  if (!found.length) throw new LookupError(`tag date not found for ${repo}@${tag} (HTTP ${status})`, status >= 500 ? 502 : 404);
  return found.sort((a, b) => a.date.localeCompare(b.date))[0];
}

/** One call: which license did repo@tag have on date? */
export async function lookup({ repo, tag, date, published = null, paths = [] }, f = fetch) {
  return answer(await fetchFacts({ repo, tag, published, paths }, f), date);
}

/** Network part only (does not depend on the date asked about, so it can be cached per repo/tag/path). */
export async function fetchFacts({ repo, tag, published = null, paths = [], release = null }, f = fetch) {
  const lic = await fetchLicenseAtTag(repo, tag, paths, f);
  const pub = published ? { date: published, source: 'given', kind: 'given' } : await fetchTagDate(repo, tag, f, release, !!lic.plain);
  return { repo, tag, lic: { url: lic.url, text: lic.text, ...(lic.plain ? { plain: true } : {}), ...(lic.pointer ? { pointer: lic.pointer } : {}) }, pub };
}

export const REF_WARNING = 'not a tag: read as a branch or commit by its name. GitHub serves commits pushed to any fork under the parent repository\'s URLs, so a branch or commit id is not proof the repository owner published this license; use a release tag';
/** Offline part: the answer for one date from fetched facts. */
export function answer({ repo, tag, lic, pub }, date) {
  const ans = licenseAsOf({ text: lic.text, published: pub.date, date, source: lic.url });
  const ev = { ...ans.evidence, license_file: lic.url, published_source: pub.source, published_kind: pub.kind };
  // Not a tag (read by its bare name: a branch or a commit sha). GitHub serves commits pushed to ANY fork under the
  // parent repo's URLs (raw.githubusercontent.com/<parent>/<sha>/LICENSE, commits/<sha>.atom), so a sha proves
  // nothing about what the owner published: a stranger's fork commit would read as "<parent>@<sha>: MIT". Say so.
  const ref = lic.plain ? { ref_kind: 'not a tag', warning: REF_WARNING } : { ref_kind: 'tag' };
  if (!lic.pointer) return { repo, tag, ...ans, ...ref, evidence: ev };
  // The answer covers the repository default the root notice names; files marked otherwise (e.g. CCL) differ.
  return { repo, tag, ...ans, ...ref, scope: 'only source files without another license header: the root LICENSE notice names this as the per-file default and also names other licenses (e.g. CCL, MIT, BSD); official binaries may include code under those',
    evidence: { ...ev, notice_file: lic.pointer.url, quotes: [lic.pointer.quote, ...ev.quotes] } };
}

// CLI: node src/fetch.js hashicorp/terraform v1.6.0 2026-12-30 [path]
if (typeof process !== 'undefined' && process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const [repo, tag, date = new Date().toISOString().slice(0, 10), path] = process.argv.slice(2);
  lookup({ repo, tag, date, paths: path ? [path] : [] })
    .then((r) => console.log(JSON.stringify(r, null, 2)))
    .catch((e) => { console.error(e.message); process.exit(1); });
}
