// Builds dist/ for the Worker: page + browser modules + robots, sitemap, llms.txt, openapi.json, 404.
import { mkdirSync, rmSync, readFileSync, writeFileSync, copyFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { renderIntentPages } from './site/intent.mjs';
import { renderMcpPage, COPY_JS } from './site/mcp.mjs';
const O = 'https://license-as-of.jarbaslabs.dev';
// Optional: Cloudflare Web Analytics token and IndexNow key from the environment (empty = no beacon, no key file).
const site = { webAnalyticsToken: process.env.CF_BEACON_TOKEN || '', indexNowKey: process.env.INDEXNOW_KEY || '' };
if (site.webAnalyticsToken && !/^[0-9a-f]{32}$/.test(site.webAnalyticsToken)) throw new Error('bad CF_BEACON_TOKEN');
const beacon = site.webAnalyticsToken ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${JSON.stringify({ token: site.webAnalyticsToken })}'></script>` : '';
const out = process.argv[2] || 'dist';
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
const page = readFileSync('site/index.html', 'utf8');
if (!page.includes('<!--BEACON-->')) throw new Error('missing <!--BEACON--> placeholder');
writeFileSync(`${out}/index.html`, page.replace('<!--BEACON-->', beacon));
// SEO intent pages (offline: data comes from site/intent-data.json, made by scripts/gen-intent.mjs)
const style = page.match(/<style>[\s\S]*?<\/style>/)[0];
const intent = renderIntentPages(JSON.parse(readFileSync('site/intent-data.json', 'utf8')), style, beacon);
for (const p of intent) writeFileSync(`${out}/${p.slug}.html`, p.html);
// MCP install page (search intent "License As-Of MCP server")
const mcpPage = renderMcpPage(style, beacon);
writeFileSync(`${out}/${mcpPage.slug}.html`, mcpPage.html);
writeFileSync(`${out}/copy.js`, COPY_JS);
for (const f of ['asof.js', 'fetch.js', 'home.js']) copyFileSync(`src/${f}`, `${out}/${f}`);
const today = new Date().toISOString().slice(0, 10);
writeFileSync(`${out}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${O}/</loc><lastmod>${today}</lastmod></url><url><loc>${mcpPage.url}</loc><lastmod>${today}</lastmod></url>${intent.map((p) => `<url><loc>${p.url}</loc><lastmod>${today}</lastmod></url>`).join('')}</urlset>\n`);
writeFileSync(`${out}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${O}/sitemap.xml\n`);
writeFileSync(`${out}/llms.txt`, `# License As-Of\n\n> Which license did a GitHub repo have at a git tag on a given date, with proof. Computes BUSL-1.1, FSL and FCL Change Dates (fixed date or anniversary, whichever comes first). Free, no key. By Jarbas Labs.\n\n- [JSON API](${O}/api/asof?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30): GET /api/asof?repo=owner/name&tag=TAG&date=YYYY-MM-DD[&path=LICENSE-path]. tag is optional when date is given: then the highest-version GitHub release (not draft or prerelease) published on or before date is used, returned as tag_resolved plus tag_resolution.how (repos without releases: newest tag in the last ~10 tags). A tag that does not exist gives 404 with latest_tags (highest version first), did_you_mean when only the v prefix is missing, and an example link; 404s are kept 10 min (cached: true). converts: false means the license has no Change Date and never converts.\n- [Date-only example](${O}/api/asof?repo=hashicorp/vault&date=2023-09-01)\n- [OpenAPI](${O}/openapi.json)\n${intent.map((p) => `- [${p.slug}](${p.url})\n`).join('')}- [Remote MCP](${O}/mcp): streamable HTTP, tool license_as_of(repo, tag?, date?, path?): send tag or date\n- [MCP server install page](${mcpPage.url}): Claude, Claude Code, Cursor, VS Code and curl setup, with a real answer\n- [AI Catalog](${O}/.well-known/ai-catalog.json)\n\nLimit: 20 lookups per minute per IP (API calls and MCP tools/call together). Past it: HTTP 429 with Retry-After: 60; wait and retry.\n\nGitHub quota: date-only queries list releases through the keyless GitHub API (shared quota); release lists are cached 12 h per repo and resolutions a day per repo/date, so tag_resolution.github_api_calls is often 0. If the quota is spent: HTTP 503 with Retry-After, retry_after_seconds, latest_tags and an example tag query. Queries with tag do not need the GitHub API.\n`);
writeFileSync(`${out}/openapi.json`, JSON.stringify({ openapi: '3.1.0', info: { title: 'License As-Of', version: '0.3.1', description: 'Which license a repo had at a tag on a date (BUSL/FSL/FCL change dates). Information, not legal advice.' },
  servers: [{ url: O }], paths: { '/api/asof': { get: { operationId: 'licenseAsOf', summary: 'License of repo@tag on a date',
    parameters: [['repo', true, 'GitHub owner/name'], ['tag', false, 'git tag; optional when date is given: then the highest-version GitHub release (not draft or prerelease) published on or before date is used, returned as tag_resolved'], ['date', false, 'YYYY-MM-DD, default today; required when tag is omitted'], ['path', false, 'license file path in a subfolder']].map(([name, required, description]) => ({ name, in: 'query', required, description, schema: { type: 'string' } })),
    responses: { 200: { description: 'answer with evidence; converts is false for licenses with no Change Date (MPL, Apache, MIT...), true for BUSL/FSL/FCL, null if the text was not recognised' }, 400: { description: 'bad input, or no release on or before date (send tag)' }, 404: { description: 'repo, tag (answer lists latest_tags, highest version first, and an example) or license file not found; kept 10 min, then cached: true' }, 429: { description: 'over 20 lookups per minute per IP; retry after the Retry-After seconds' }, 503: { description: 'GitHub API quota spent upstream (date-only queries); Retry-After header, retry_after_seconds, latest_tags and an example tag query in the body; queries with tag do not need it' } } } } } }, null, 2));
if (site.indexNowKey) {
  if (!/^[0-9a-f]{32}$/.test(site.indexNowKey)) throw new Error('bad INDEXNOW_KEY');
  writeFileSync(`${out}/${site.indexNowKey}.txt`, site.indexNowKey);
}
writeFileSync(`${out}/404.html`, `<!doctype html><meta charset="utf-8"><title>Not found | License As-Of</title><p>Not found. <a href="/">License As-Of</a></p>`);
// Security headers for static assets (seguranca 31/12 20:47): Workers Static Assets reads _headers from dist/.
// Inline <script type="module"> blocks are allowed by sha256 hash only; JSON-LD data blocks never execute.
const hashes = new Set();
for (const f of readdirSync(out).filter((n) => n.endsWith('.html'))) {
  for (const m of readFileSync(`${out}/${f}`, 'utf8').matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)) {
    hashes.add(`'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  }
}
const STATIC_CSP = ["default-src 'none'", `script-src 'self' https://static.cloudflareinsights.com ${[...hashes].sort().join(' ')}`.trim(), "style-src 'unsafe-inline'",
  "connect-src 'self' https://raw.githubusercontent.com https://api.github.com https://github.com https://cloudflareinsights.com", "img-src 'self'",
  "form-action 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'"].join('; ');
writeFileSync(`${out}/_headers`, `/*\n  Content-Security-Policy: ${STATIC_CSP}\n  X-Content-Type-Options: nosniff\n  X-Frame-Options: DENY\n  Referrer-Policy: strict-origin-when-cross-origin\n  Strict-Transport-Security: max-age=31536000\n`);
console.log('built', out);
