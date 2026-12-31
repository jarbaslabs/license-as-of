// Generates site/intent-data.json for the intent pages by running the product's own code (src/fetch.js + src/asof.js)
// against the real LICENSE file at each tag. Network only here; build.mjs stays offline.
// Usage: node scripts/gen-intent.mjs   (caches HTTP responses in scripts/.cache/ to stay under 60 GitHub API calls/hour)
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { lookup, fetchLicenseAtTag } from '../src/fetch.js';

const CACHE = new URL('./.cache/', import.meta.url);
mkdirSync(CACHE, { recursive: true });
const UA = { 'User-Agent': 'license-as-of (Jarbas Labs)' };

// fetch with a disk cache (only 200 and 404 are cached; rate-limit answers are not)
async function cfetch(url, opts = {}) {
  const file = new URL(createHash('sha1').update(url).digest('hex') + '.json', CACHE);
  if (existsSync(file)) {
    const c = JSON.parse(readFileSync(file, 'utf8'));
    return { ok: c.status === 200, status: c.status, text: async () => c.body, json: async () => JSON.parse(c.body) };
  }
  const r = await fetch(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) } });
  const body = await r.text();
  if (r.status === 200 || r.status === 404) writeFileSync(file, JSON.stringify({ status: r.status, body }));
  return { ok: r.ok, status: r.status, text: async () => body, json: async () => JSON.parse(body) };
}

const PROJECTS = {
  terraform: { repo: 'hashicorp/terraform', tags: ['v1.3.10', 'v1.4.7', 'v1.5.5', 'v1.5.6', 'v1.5.7', 'v1.6.0', 'v1.6.6', 'v1.7.0', 'v1.8.0', 'v1.9.0', 'v1.10.0'] },
  vault: { repo: 'hashicorp/vault', tags: ['v1.13.12', 'v1.13.13', 'v1.14.0', 'v1.14.8', 'v1.14.9', 'v1.14.10', 'v1.15.0', 'v1.16.0', 'v1.17.0', 'v1.18.0'] },
  redis: { repo: 'redis/redis', tags: ['7.2.0', '7.2.4', '7.2.5', '7.2.17', '7.4.0', '7.4.12', '8.0.0'] },
  elasticsearch: { repo: 'elastic/elasticsearch', tags: ['v6.8.23', 'v7.10.2', 'v7.11.0', 'v7.17.29', 'v8.15.5', 'v8.16.0'] },
  // /busl-change-date-checker: BUSL releases of other projects (no latest-release call, to save the 60/h quota)
  consul: { repo: 'hashicorp/consul', tags: ['v1.17.0', 'v1.20.0'], noLatest: true },
  nomad: { repo: 'hashicorp/nomad', tags: ['v1.7.0', 'v1.9.0'], noLatest: true },
  packer: { repo: 'hashicorp/packer', tags: ['v1.10.0'], noLatest: true },
  boundary: { repo: 'hashicorp/boundary', tags: ['v0.14.0'], noLatest: true },
  // /cockroachdb-busl-change-date: GitHub has no releases for this repo, so the newest tag is listed by hand (tags.atom, 31/12)
  cockroach: { repo: 'cockroachdb/cockroach', tags: ['v19.2.0', 'v20.1.0', 'v21.2.0', 'v22.1.0', 'v22.2.0', 'v23.1.0', 'v23.1.28', 'v23.1.29', 'v23.2.0', 'v23.2.15', 'v23.2.16', 'v24.1.0', 'v24.1.6', 'v24.1.7', 'v24.2.0', 'v24.2.4', 'v24.2.5', 'v24.3.0', 'v25.2.0', 'v26.2.15'], noLatest: true },
  // /akka-license-change: akka/akka redirects to akka/akka-core (canonical, 31/12); latest release added by the script
  akka: { repo: 'akka/akka-core', tags: ['v2.6.19', 'v2.6.20', 'v2.6.21', 'v2.7.0', 'v2.7.1', 'v2.8.0', 'v2.8.10', 'v2.9.0', 'v2.9.9', 'v2.10.0', 'v2.10.24', 'v2.11.0'] },
  maxscale: { repo: 'mariadb-corporation/MaxScale', tags: ['maxscale-23.08.1', 'maxscale-24.02.8'], noLatest: true,
    // LICENSE.TXT at these tags is a git symlink (its raw text is just the target path), so read the target file
    tagPaths: { 'maxscale-23.08.1': ['LICENSE2308.TXT'], 'maxscale-24.02.8': ['licenses/LICENSE2402.TXT'] } },
};

// node scripts/gen-intent.mjs consul nomad  -> refetch only these projects, keep the others from the current file
const ONLY = process.argv.slice(2);
const OUT = new URL('../site/intent-data.json', import.meta.url);
const old = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : { projects: {} };
const fetchedAt = ONLY.length && old.fetchedAt ? old.fetchedAt : new Date().toISOString().slice(0, 10);
const data = { fetchedAt, generator: 'scripts/gen-intent.mjs (src/fetch.js lookup + src/asof.js licenseAsOf)', projects: {} };
for (const [key, p] of Object.entries(PROJECTS)) {
  if (ONLY.length && !ONLY.includes(key)) { if (old.projects[key]) data.projects[key] = old.projects[key]; continue; }
  const latest = p.noLatest ? { ok: false, status: 'skipped' } : await cfetch(`https://api.github.com/repos/${p.repo}/releases/latest`);
  const tags = [...p.tags];
  let latestTag = null;
  if (latest.ok) { latestTag = (await latest.json()).tag_name; if (!tags.includes(latestTag)) tags.push(latestTag); }
  else if (!p.noLatest) console.warn(`${p.repo}: latest release not found (HTTP ${latest.status})`);
  const rows = [], missing = [];
  for (const tag of tags) {
    try {
      const paths = p.tagPaths?.[tag] || [];
      const r = await lookup({ repo: p.repo, tag, date: fetchedAt, paths }, cfetch);
      const { text } = await fetchLicenseAtTag(p.repo, tag, paths, cfetch); // cache hit
      const param = (name) => { const m = text.match(new RegExp(`^${name}:\\s+(.+)$`, 'm')); return m ? m[1].trim() : null; };
      const alt = text.match(/alternative licensing arrangements for the Software,\s*please visit:\s*(https:\/\/\S+?)\/?\s/);
      rows.push({ tag, licensor: param('Licensor'), licensedWork: param('Licensed Work'), altLicensing: alt ? alt[1] : null, latest: tag === latestTag, published: r.published, publishedKind: r.evidence.published_kind, publishedSource: r.evidence.published_source,
        license: r.source_license, family: r.family, changeDate: r.change_date, changeLicense: r.change_license, changeDateText: r.change_date_text || null,
        rule: r.rule, licenseOnFetchDate: r.license_on_date, proof: r.evidence.license_file,
        scope: r.scope || null, noticeFile: r.evidence.notice_file || null,
        licenses: r.licenses || null, choice: r.choice ?? null, notice: r.notice || null, exceptions: r.exceptions || null,
        quotes: (r.evidence.quotes || []).slice(0, 3) });
      console.log(p.repo, tag, r.source_license, r.published, r.change_date || '-', r.change_license || '');
    } catch (e) { missing.push({ tag, error: e.message }); console.warn(p.repo, tag, 'LEFT OUT:', e.message); }
  }
  data.projects[key] = { repo: p.repo, latestTag, rows, missing };
}
writeFileSync(OUT, JSON.stringify(data, null, 2) + '\n');
console.log('wrote site/intent-data.json');
