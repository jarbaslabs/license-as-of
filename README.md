# License As-Of

Which license did package X version Y have on date D, with proof. By Jarbas Labs.

Live: https://license-as-of.jarbaslabs.dev (free, no key)
- JSON API: `GET https://license-as-of.jarbaslabs.dev/api/asof?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30`
  ([OpenAPI](https://license-as-of.jarbaslabs.dev/openapi.json))
- Remote MCP server (streamable HTTP): `https://license-as-of.jarbaslabs.dev/mcp`, tool `license_as_of(repo, tag, date?, path?)`.
  In the official MCP Registry as `dev.jarbaslabs.license-as-of/license-as-of`.
- Answers: [Terraform last MPL version](https://license-as-of.jarbaslabs.dev/terraform-last-mpl-version),
  [Vault](https://license-as-of.jarbaslabs.dev/vault-last-mpl-version),
  [Redis last BSD version](https://license-as-of.jarbaslabs.dev/redis-last-bsd-version),
  [Elasticsearch last Apache version](https://license-as-of.jarbaslabs.dev/elasticsearch-last-apache-version).

Limit: 20 lookups per minute per IP (HTTP 429 with Retry-After). Information, not legal advice.

Add to Claude Code: `claude mcp add --transport http license-as-of https://license-as-of.jarbaslabs.dev/mcp`

Reads the license file at the git tag plus the tag's release date and computes the conversion:
- BUSL 1.1: Change Date = the fixed date in the parameters or the 4th anniversary of publication, whichever comes first
  (relative texts like "Four years from the date the Licensed Work is published" or "Three years from release date").
- FSL-1.0/1.1 (Apache-2.0 or MIT future) and FCL-1.0: 2nd anniversary.
- MIT, Apache-2.0, MPL-2.0, GPL/LGPL/AGPL, BSD, ISC, Unlicense, SSPL, Elastic-2.0: no conversion.
- Multi-license notices: "user's choice of A or B" (Redis 7.4+) and "the default throughout the repository is a dual license
  under A and B" (Elasticsearch) give `spdx: 'A OR B'`, `licenses`, `choice`, `notice: 'choice'|'default'` and
  `exceptions` (e.g. `[{ path: 'x-pack', licenses: ['Elastic-2.0'] }]`). RSALv2 has no SPDX id: `LicenseRef-RSALv2`.

## Run
    npm test                                     # node --test, no dependencies (Node 20+)
    node src/fetch.js hashicorp/terraform v1.6.0 2026-12-30
    node src/fetch.js emqx/emqx v5.5.0 2026-12-30 apps/emqx_bridge_kafka/BSL.txt

## API (pure)
    import { licenseAsOf } from './src/asof.js';
    licenseAsOf({ text, published: '2023-10-04', date: '2026-12-30', source: url })
    // { license_on_date, spdx, source_license, change_date, change_license, rule: 'fixed'|'relative'|'whichever-first', converted, evidence }

`src/fetch.js` (network): `lookup({ repo, tag, date, paths })` tries LICENSE, LICENSE.md, LICENSE.txt, license, license.md,
licenses/bsl.md, LICENSE-BSL, COPYING on raw.githubusercontent.com (no key, no API quota) and the date from the GitHub
release (`published_at`, keyless API, 60/h per IP) or the tagged commit (public Atom feed
`github.com/<repo>/commits/<tag>.atom`, no quota), whichever is earlier.

## Site and Worker
`npm run build` writes `dist/`: the page with an in-browser lookup, the four intent pages, sitemap, robots, llms.txt,
openapi.json and 404. Optional env: `CF_BEACON_TOKEN` (Cloudflare Web Analytics, cookieless) and `INDEXNOW_KEY`.
`worker/index.js` serves `dist/` as assets plus `/api/asof` and `/mcp`; `worker/limiter.js` is the per-IP limit
(a Durable Object, 20 per minute).

## SEO intent pages
`/terraform-last-mpl-version`, `/vault-last-mpl-version`, `/redis-last-bsd-version` and
`/elasticsearch-last-apache-version` are rendered by `site/intent.mjs` from `site/intent-data.json`
(build stays offline). Refresh the data with the product's own code against the real LICENSE at each tag:

    node scripts/gen-intent.mjs   # ~2 GitHub API calls per tag (60/h keyless); responses cached in scripts/.cache/
    npm run build && npm test

The build throws if the data stops matching a page's claim (e.g. Terraform 1.5.7 no longer MPL). Add a tag in
`scripts/gen-intent.mjs`, a page in `PAGES` of `site/intent.mjs`; the sitemap and llms.txt pick it up.

## Known gaps
- Registry name -> repo/tag (npm, PyPI, crates, Go) is not resolved yet: input is GitHub repo + tag.
- Mixed repos (EMQX core Apache + BUSL Enterprise folders) need the folder path; only one file is read.
- BUSL texts that say "N years" larger than 4 are capped at 4 (as the license does).
- Custom licenses (Directus MSCL-1.0) are reported as unknown.

## License
MIT
