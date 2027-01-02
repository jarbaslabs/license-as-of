# License As-Of

[![factotalabs/license-as-of MCP server](https://glama.ai/mcp/servers/factotalabs/license-as-of/badges/score.svg)](https://glama.ai/mcp/servers/factotalabs/license-as-of)

Which license did package X version Y have on date D, with proof. By Factota.

Live: https://license-as-of.factota.dev (free, no key)

**Install the MCP server in one click** (remote, no key, no account; all clients on [the install page](https://license-as-of.factota.dev/mcp-server)):

[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](https://cursor.com/en/install-mcp?name=license-as-of&config=eyJ1cmwiOiJodHRwczovL2xpY2Vuc2UtYXMtb2YuamFyYmFzbGFicy5kZXYvbWNwIn0%3D)
[![Add to VS Code](https://img.shields.io/badge/VS_Code-Add_MCP_server-0098FF?style=flat-square&logo=visualstudiocode&logoColor=white)](https://vscode.dev/redirect/mcp/install?name=license-as-of&config=%7B%22type%22%3A%22http%22%2C%22url%22%3A%22https%3A%2F%2Flicense-as-of.factota.dev%2Fmcp%22%7D)

- JSON API: `GET https://license-as-of.factota.dev/api/asof?repo=hashicorp/terraform&tag=v1.6.0&date=2026-12-30`
  ([OpenAPI](https://license-as-of.factota.dev/openapi.json)). Tag optional with a date:
  `GET https://license-as-of.factota.dev/api/asof?repo=hashicorp/vault&date=2023-09-01` (highest-version release
  published on or before the date, returned as `tag_resolved`; `converts: false` = the license never converts).
- No-JS form and shareable link: `https://license-as-of.factota.dev/check?repo=hashicorp/terraform&tag=v1.6.0`
  (rendered by the Worker, noindex). With JS the home page still looks up straight from your browser to GitHub.
- Remote MCP server (streamable HTTP): `https://license-as-of.factota.dev/mcp`, tool `license_as_of(repo, tag?, date?, path?)` (send tag, date or both; annotated read-only, idempotent, open-world).
  In the official MCP Registry as `dev.factota.license-as-of/license-as-of`.
- Answers: [BUSL Change Date checker](https://license-as-of.factota.dev/busl-change-date-checker),
  [Terraform last MPL version](https://license-as-of.factota.dev/terraform-last-mpl-version),
  [Vault](https://license-as-of.factota.dev/vault-last-mpl-version),
  [Redis last BSD version](https://license-as-of.factota.dev/redis-last-bsd-version),
  [Elasticsearch last Apache version](https://license-as-of.factota.dev/elasticsearch-last-apache-version),
  [CockroachDB BUSL Change Date by version](https://license-as-of.factota.dev/cockroachdb-busl-change-date),
  [Akka license change (last Apache version)](https://license-as-of.factota.dev/akka-license-change),
  [MongoDB license change (last AGPL version)](https://license-as-of.factota.dev/mongodb-license-change),
  [MinIO license change (last Apache version)](https://license-as-of.factota.dev/minio-license-change),
  [Consul license change (last MPL version)](https://license-as-of.factota.dev/consul-license-change),
  [Grafana license change (last Apache version)](https://license-as-of.factota.dev/grafana-license-change),
  [n8n Sustainable Use License (last Commons Clause version)](https://license-as-of.factota.dev/n8n-sustainable-use-license).
- AI Catalog: https://license-as-of.factota.dev/.well-known/ai-catalog.json

Limit: 20 lookups per minute per IP (HTTP 429 with Retry-After). Information, not legal advice.

Add to Claude Code: `claude mcp add --transport http license-as-of https://license-as-of.factota.dev/mcp`

## Try it on Glama

The [Glama listing](https://glama.ai/mcp/servers/factotalabs/license-as-of) lets you browse the tool, check its quality score and test it online with the [MCP Inspector](https://glama.ai/mcp/inspector).

Reads the license file at the git tag plus the tag's release date and computes the conversion:
- BUSL 1.1: Change Date = the fixed date in the parameters or the 4th anniversary of publication, whichever comes first
  (relative texts like "Four years from the date the Licensed Work is published" or "Three years from release date").
- FSL-1.0/1.1 (Apache-2.0 or MIT future) and FCL-1.0: 2nd anniversary.
- MIT, Apache-2.0, MPL-2.0, GPL/LGPL/AGPL, BSD, ISC, Unlicense, SSPL, Elastic-2.0: no conversion.
- Multi-license notices: "user's choice of A or B" (Redis 7.4+) and "the default throughout the repository is a dual license
  under A and B" (Elasticsearch) give `spdx: 'A OR B'`, `licenses`, `choice`, `notice: 'choice'|'default'` and
  `exceptions` (e.g. `[{ path: 'x-pack', licenses: ['Elastic-2.0'] }]`). RSALv2 has no SPDX id: `LicenseRef-RSALv2`.
- "Variously licensed" notices (CockroachDB): the root LICENSE points to the BSL, so the fixed paths `licenses/BSL.txt`,
  `licenses/BSL.md` or `licenses/BUSL.txt` are read and the answer carries a `scope` (only files without another license
  header) and `evidence.notice_file`. The CockroachDB Software License (v24.3+) is `LicenseRef-CockroachDB-Software-License`.
- Hostile input limits: every extracted field is cut to 1000 chars before any regex, quotes to 300 chars, and `/mcp`
  reads at most 64 KB of body (413 above, with or without `content-length`).

## GitHub Action: fail the build on a license change

Check the license of a pinned GitHub dependency (repo + tag) in CI, with proof. Fails if it is not in your allow list, and shows when a BUSL version turns open source (Change Date). No token, no account.

Privacy: the Action sends only the repo, tag, date and path you give it to https://license-as-of.factota.dev (no code, no token, no secrets). `v1` is the Action's version, separate from the API's.

A branch name or commit id instead of a release tag gives a warning: GitHub serves commits from any fork under the parent's URLs, so only a tag proves what the owner published.

`@v1` follows fixes. If your policy requires pinned third-party actions, pin the commit instead: `factotalabs/license-as-of@cc569df06d9c45a47d1250b4c373302eb77d6e9a # v1.0.3`.

```yaml
- uses: factotalabs/license-as-of@v1
  with:
    repo: hashicorp/terraform
    tag: v1.6.0
    allow: MPL-2.0, Apache-2.0   # empty = report only
```

That step fails: `hashicorp/terraform@v1.6.0 is BUSL-1.1, not in allow list (MPL-2.0, Apache-2.0). It becomes MPL-2.0 on 2027-10-04.`

| Input | Default | What |
|---|---|---|
| `repo` | required | GitHub `owner/name` |
| `tag` | | git tag you pin, e.g. `v1.6.0` |
| `date` | today | `YYYY-MM-DD`; without `tag`, the newest release on or before it |
| `path` | | license file in a subfolder (monorepos) |
| `allow` | | allowed SPDX ids, comma or line separated; empty = never fail on license |
| `fail-on-unknown` | `false` | fail when the license text is not recognised |
| `api-url` | `https://license-as-of.factota.dev` | API base URL |

Outputs: `license` (SPDX), `proof-url` (the LICENSE file at that tag), `change-date`, `change-license`. A short table goes to the job summary.

Report only, and use the Change Date later in the job:

```yaml
- id: lic
  uses: factotalabs/license-as-of@v1
  with: { repo: hashicorp/terraform, tag: v1.6.0 }
- env:
    CD: ${{ steps.lic.outputs.change-date }}
    CL: ${{ steps.lic.outputs.change-license }}
  run: echo "BUSL until $CD, then $CL"
```

Exit codes: 1 = license not allowed (or unknown with `fail-on-unknown`), 2 = bad input or repo/tag not found, 3 = API unreachable or busy after one retry.

## Run
    npm test                                     # node --test, no dependencies (Node 20+)
    node src/fetch.js hashicorp/terraform v1.6.0 2026-12-30
    node src/fetch.js emqx/emqx v5.5.0 2026-12-30 apps/emqx_bridge_kafka/BSL.txt

## API (pure)
    import { licenseAsOf } from './src/asof.js';
    licenseAsOf({ text, published: '2023-10-04', date: '2026-12-30', source: url })
    // { license_on_date, spdx, source_license, change_date, change_license, rule: 'fixed'|'relative'|'whichever-first', converted, evidence }

`src/fetch.js` (network): `lookup({ repo, tag, date, paths })` tries the license file names in `LICENSE_PATHS` (LICENSE, LICENSE.md, LICENSE.txt,
LICENSE.TXT, COPYING, ...) on raw.githubusercontent.com (no key, no API quota; a git symlink, served there as its target
path, is followed once, relative and inside the repo only) and the date from the GitHub
release (`published_at`, keyless API, 60/h per IP) or the tagged commit (public Atom feed
`github.com/<repo>/commits/<tag>.atom`, no quota), whichever is earlier.

GitHub calls per query (Worker, cache cold; cached a day after):
- repo + tag: raw LICENSE (free) + 1 API call (release date) + Atom commit feed (free). 0 extra on the happy path.
- repo + date, no tag (`resolveTag`): 1 API call per 100 releases, max 2; the release date is reused from the list, so
  no release-by-tag call. Vault 2023-09-01 = 1 call, Terraform 2023-10-10 = 2. Repos without releases: keyless
  `tags.atom` (newest ~10 tags). Nothing on or before the date in 200 releases: 400 asking for `tag`.
  Release list pages are cached 12 h per repo (only 200s, only the fields used) and each resolution a day per
  repo/date, so other dates of the same repo spend 0 calls (`tag_resolution.github_api_calls` counts only calls this
  query made; `cached: true` when the resolution came from cache). Quota spent: 503 with `Retry-After` (from GitHub's
  `x-ratelimit-reset`, 60-3600 s), `retry_after_seconds`, `latest_tags` and an `example` tag query (keyless feeds).
- tag that does not exist: after the first LICENSE miss, `commits/<tag>.atom` (free) says 404, then `tags.atom` (free)
  lists the latest tags: 404 `tag X not found in R` with `latest_tags` (highest version first), `did_you_mean` when
  only the `v` prefix is missing, and `example`. 0 API calls. 404s are cached 10 min (`cached: true`).

- Files are read at `refs/tags/<tag>`, so a branch with the same name as a tag (MongoDB `r3.6.8`) does not change the
  answer. A ref that is not a tag (branch or commit id) still answers, with `ref_kind: "not a tag"` and a `warning`:
  GitHub serves commits pushed to any fork under the parent repository's URLs, so only a release tag proves what the
  owner published. Tags with `@` (monorepos such as `n8n@1.0.0`) work.
- Apache 2.0 with the Commons Clause answers `Apache-2.0 AND LicenseRef-Commons-Clause` plus a `restriction` field;
  the n8n Sustainable Use License answers `SUL-1.0`.

## Site and Worker
`npm run build` writes `dist/`: the page with an in-browser lookup, the twelve intent pages, sitemap, robots, llms.txt,
openapi.json, the `/mcp-server` install page, `_headers` (CSP with sha256 of inline scripts, nosniff, DENY, HSTS) and
404. Optional env: `CF_BEACON_TOKEN` (Cloudflare Web Analytics, cookieless) and `INDEXNOW_KEY`.
`worker/index.js` serves `dist/` as assets plus `/api/asof`, `/mcp` (tool with `outputSchema`) and `/check`
(`worker/page.js`, the server-rendered form for browsers without JS; `src/home.js` is the in-browser lookup); `worker/limiter.js` is the per-IP limit
(a Durable Object, 20 per minute). With an Analytics Engine binding named `USO`, each call is counted as door, method
(known MCP methods, else `other`), outcome and the first User-Agent token only: no IP, repo, tag or date. No binding, no counting.

## SEO intent pages
`/busl-change-date-checker`, `/terraform-last-mpl-version`, `/vault-last-mpl-version`, `/redis-last-bsd-version`,
`/elasticsearch-last-apache-version`, `/cockroachdb-busl-change-date`, `/akka-license-change`, `/mongodb-license-change`,
`/minio-license-change`, `/consul-license-change`, `/grafana-license-change` and `/n8n-sustainable-use-license` are rendered by `site/intent.mjs` from `site/intent-data.json`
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
