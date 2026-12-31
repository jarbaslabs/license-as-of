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
};

const fetchedAt = new Date().toISOString().slice(0, 10);
const data = { fetchedAt, generator: 'scripts/gen-intent.mjs (src/fetch.js lookup + src/asof.js licenseAsOf)', projects: {} };
for (const [key, p] of Object.entries(PROJECTS)) {
  const latest = await cfetch(`https://api.github.com/repos/${p.repo}/releases/latest`);
  const tags = [...p.tags];
  let latestTag = null;
  if (latest.ok) { latestTag = (await latest.json()).tag_name; if (!tags.includes(latestTag)) tags.push(latestTag); }
  else console.warn(`${p.repo}: latest release not found (HTTP ${latest.status})`);
  const rows = [], missing = [];
  for (const tag of tags) {
    try {
      const r = await lookup({ repo: p.repo, tag, date: fetchedAt }, cfetch);
      const { text } = await fetchLicenseAtTag(p.repo, tag, [], cfetch); // cache hit
      const param = (name) => { const m = text.match(new RegExp(`^${name}:\\s+(.+)$`, 'm')); return m ? m[1].trim() : null; };
      rows.push({ tag, licensor: param('Licensor'), licensedWork: param('Licensed Work'), latest: tag === latestTag, published: r.published, publishedKind: r.evidence.published_kind, publishedSource: r.evidence.published_source,
        license: r.source_license, family: r.family, changeDate: r.change_date, changeLicense: r.change_license, changeDateText: r.change_date_text || null,
        rule: r.rule, licenseOnFetchDate: r.license_on_date, proof: r.evidence.license_file,
        licenses: r.licenses || null, choice: r.choice ?? null, notice: r.notice || null, exceptions: r.exceptions || null,
        quotes: (r.evidence.quotes || []).slice(0, 3) });
      console.log(p.repo, tag, r.source_license, r.published, r.change_date || '-', r.change_license || '');
    } catch (e) { missing.push({ tag, error: e.message }); console.warn(p.repo, tag, 'LEFT OUT:', e.message); }
  }
  data.projects[key] = { repo: p.repo, latestTag, rows, missing };
}
writeFileSync(new URL('../site/intent-data.json', import.meta.url), JSON.stringify(data, null, 2) + '\n');
console.log('wrote site/intent-data.json');
