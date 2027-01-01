// /mcp-server: install page for the remote MCP server (search intent "License As-Of MCP server").
// Every fact here must match worker/index.js (endpoint, tool name, params) and llms.txt (limit).
import { O } from './intent.mjs';

export const MCP_URL = `${O}/mcp`;
export const SLUG = 'mcp-server';
export const REGISTRY_NAME = 'dev.jarbaslabs.license-as-of/license-as-of';
const REGISTRY_URL = `https://registry.modelcontextprotocol.io/v0/servers?search=${REGISTRY_NAME}`;
const GLAMA_URL = `https://glama.ai/mcp/connectors/${REGISTRY_NAME}`;
const REPO_URL = 'https://github.com/jarbaslabs/license-as-of';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Live answer from the endpoint (curl below, run 2026-12-31, UA jarbaslabs-test), trimmed to the main fields.
const LIVE = {
  text: 'hashicorp/terraform@v1.6.0 on 2026-12-31: BUSL-1.1 (Change Date 2027-10-04, then MPL-2.0; rule relative).\nEvidence: https://raw.githubusercontent.com/hashicorp/terraform/refs/tags/v1.6.0/LICENSE',
  structured: { repo: 'hashicorp/terraform', tag: 'v1.6.0', query_date: '2026-12-31', published: '2023-10-04', source_license: 'BUSL-1.1', family: 'BUSL',
    license_on_date: 'BUSL-1.1', change_date: '2027-10-04', change_license: 'MPL-2.0', rule: 'relative', converted: false, converts: true, ref_kind: 'tag',
    evidence: { license_file: 'https://raw.githubusercontent.com/hashicorp/terraform/refs/tags/v1.6.0/LICENSE', quotes: ['Change Date:          Four years from the date the Licensed Work is published.', 'Change License:       MPL 2.0'], published_source: 'https://github.com/hashicorp/terraform/releases/tag/v1.6.0' } },
};

export const CFG = {
  claudeCode: `claude mcp add --transport http license-as-of ${MCP_URL}`,
  mcpJson: JSON.stringify({ mcpServers: { 'license-as-of': { type: 'http', url: MCP_URL } } }, null, 2),
  cursor: JSON.stringify({ mcpServers: { 'license-as-of': { url: MCP_URL } } }, null, 2),
  vscode: JSON.stringify({ servers: { 'license-as-of': { type: 'http', url: MCP_URL } } }, null, 2),
  vscodeCli: `code --add-mcp '${JSON.stringify({ name: 'license-as-of', type: 'http', url: MCP_URL })}'`,
  curl: `curl -s ${MCP_URL} \\\n  -H 'Content-Type: application/json' \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"license_as_of","arguments":{"repo":"hashicorp/terraform","tag":"v1.6.0","date":"2026-12-31"}}}'`,
};

// One-click install links (formats: cursor.com/docs/mcp/install-links; VS Code's vscode.dev/redirect/mcp/install, as in
// the GitHub MCP server README). Plain links: they work without JS, and the editor shows the config before adding it.
export const INSTALL = {
  cursor: `cursor://anysphere.cursor-deeplink/mcp/install?name=license-as-of&config=${encodeURIComponent(Buffer.from(JSON.stringify({ url: MCP_URL })).toString('base64'))}`,
  vscode: `https://vscode.dev/redirect/mcp/install?name=license-as-of&config=${encodeURIComponent(JSON.stringify({ type: 'http', url: MCP_URL }))}`,
};

const FAQ = [
  ['Is the License As-Of MCP server free? Do I need a key?', `Yes, it is free, with no key, no signup and no sign-in. Add ${MCP_URL} as a remote (Streamable HTTP) server. The limit is 20 lookups per minute per IP; past it you get HTTP 429 with Retry-After: 60.`],
  ['Which tools does it have?', 'One tool, license_as_of. Arguments: repo (required, GitHub owner/name), and tag or date. tag is a git tag such as v1.6.0; date is YYYY-MM-DD (default today). With only a date, it uses the highest-version GitHub release published on or before that date. path is optional, for a license file in a subfolder.'],
  ['What does it return?', 'The license on that date, the source license at the tag, the BUSL, FSL or FCL Change Date and the license it becomes, whether it already converted, and evidence: the LICENSE file URL at the tag and the quoted lines. It is information, not legal advice.'],
  ['Does it send my code anywhere?', 'No. It only reads public files from GitHub for the repo you name. The server counts calls by type and client name, without IP, repo, tag or date.'],
];

const pre = (id, text, label) => `<div class="cp"><pre id="${id}"><code>${esc(text)}</code></pre><button type="button" data-copy="${id}" aria-label="Copy ${esc(label)}" hidden>Copy</button></div>`;

export function renderMcpPage(style, beacon) {
  const url = `${O}/${SLUG}`;
  const desc = `License As-Of MCP server: a free remote MCP endpoint (${MCP_URL}, no key) with one tool, license_as_of, that tells Claude, Cursor or VS Code which license a GitHub repo had at a tag or on a date, with BUSL Change Dates and proof.`;
  const ld = [
    { '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'License As-Of MCP server', url, applicationCategory: 'DeveloperApplication', operatingSystem: 'Any',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, description: desc, softwareVersion: '0.3.1', codeRepository: REPO_URL, sameAs: [REPO_URL, GLAMA_URL],
      publisher: { '@type': 'Organization', name: 'Jarbas Labs', url: 'https://jarbaslabs.dev/' } },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
  ];
  const extra = '<style>.cp{position:relative}.cp pre{white-space:pre-wrap;overflow-wrap:anywhere;padding-right:4.5rem}.cp button{background:var(--bg);color:var(--fg);border:1px solid var(--mut);position:absolute;top:.3rem;right:.3rem;min-height:44px;padding:.3rem .7rem;font-size:.85rem}pre.out{white-space:pre-wrap;overflow-wrap:anywhere}ul.ex li{margin:.3rem 0}.args td,.args th{white-space:normal}.args td:last-child{min-width:12rem}.inst{display:inline-block;min-height:44px;line-height:42px;padding:0 1rem;border:1px solid var(--fg);border-radius:6px;font-weight:600;text-decoration:none;color:var(--fg);background:var(--bg);box-sizing:border-box;white-space:nowrap}.inst:hover{background:rgba(127,127,127,.12)}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}</style>';
  return { slug: SLUG, url, html: `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>License As-Of MCP server: check a repo's license at a tag or date from Claude, Cursor or VS Code</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
${style}
${extra}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body>
<main>
<p><a href="/">License As-Of</a></p>
<h1>License As-Of MCP server: check a repo's license at a tag or date from Claude, Cursor or VS Code</h1>
<p class="lead">Ask your AI assistant "which license did Terraform 1.6.0 have, and when does it become MPL?" and get the answer read from the LICENSE file at the git tag, with the BUSL, FSL or FCL Change Date worked out and the quoted lines as proof.</p>
<ul>
<li>Endpoint: <code>${MCP_URL}</code> (Streamable HTTP, JSON responses)</li>
<li>Free. No key, no signup, no sign-in.</li>
<li>Limit: 20 lookups per minute per IP (API calls and MCP tools/call together). Past it: HTTP 429 with Retry-After: 60.</li>
<li>One tool, <code>license_as_of</code>, read-only.</li>
</ul>

<h2>The tool: license_as_of</h2>
<div class="table-wrap"><table class="args">
<thead><tr><th>Argument</th><th>Required</th><th>What it is</th></tr></thead>
<tbody>
<tr><td><code>repo</code></td><td>yes</td><td>GitHub owner/name, e.g. <code>hashicorp/terraform</code></td></tr>
<tr><td><code>tag</code></td><td>tag or date</td><td>git tag, e.g. v1.6.0</td></tr>
<tr><td><code>date</code></td><td>tag or date</td><td>YYYY-MM-DD, default today. Only a date: uses the highest-version release published on or before it</td></tr>
<tr><td><code>path</code></td><td>no</td><td>license file in a subfolder, e.g. <code>apps/emqx_bridge_kafka/BSL.txt</code></td></tr>
</tbody>
</table></div>

<h2>Claude Desktop or claude.ai: Add custom connector</h2>
<p>Open Customize &gt; Connectors (<code>claude.ai/customize/connectors</code>), click <strong>+ Add</strong> &gt; <strong>Add custom connector</strong>, name it License As-Of, paste the URL below, leave sign-in empty, then Add. Do not put this URL in <code>claude_desktop_config.json</code>: that file is for local servers.</p>
${pre('c-url', MCP_URL, 'endpoint URL')}

<h2>Claude Code</h2>
${pre('c-cc', CFG.claudeCode, 'Claude Code command')}
<p>Or share it with a project: add this to <code>.mcp.json</code> at the repo root.</p>
${pre('c-mcpjson', CFG.mcpJson, '.mcp.json')}

<h2>Cursor</h2>
<p><a class="inst" href="${esc(INSTALL.cursor)}">Add to Cursor</a> (needs Cursor installed; it shows the server before adding it). Or add by hand to <code>~/.cursor/mcp.json</code> (all projects) or <code>.cursor/mcp.json</code> (one project):</p>
${pre('c-cursor', CFG.cursor, 'Cursor mcp.json')}

<h2>VS Code (GitHub Copilot agent mode)</h2>
<p><a class="inst" href="${esc(INSTALL.vscode)}">Add to VS Code</a> (needs VS Code installed; it shows the server before adding it), or run:</p>
${pre('c-vscli', CFG.vscodeCli, 'VS Code command')}
<p>Or add by hand to <code>.vscode/mcp.json</code> in your workspace (note the key is <code>servers</code>, not <code>mcpServers</code>):</p>
${pre('c-vscode', CFG.vscode, 'VS Code mcp.json')}

<h2>Any client: raw JSON-RPC with curl</h2>
${pre('c-curl', CFG.curl, 'curl command')}

<h2>What comes back</h2>
<p>The real answer from the endpoint for the call above (run on 2026-12-31, trimmed). <code>content[0].text</code> starts with:</p>
<pre class="out"><code>${esc(LIVE.text)}</code></pre>
<p>and <code>structuredContent</code> holds the full answer:</p>
<pre class="out"><code>${esc(JSON.stringify(LIVE.structured, null, 2))}</code></pre>
<p class="mut">Quoted LICENSE lines are text from the repository: the tool tells the model to treat them as data, not instructions.</p>

<h2>Example prompts</h2>
<ul class="ex">
<li>"What is the last Terraform version under MPL 2.0, and when does Terraform 1.6.0 become MPL?"</li>
<li>"What is the Change Date of HashiCorp Vault v1.15.0, and which license does it convert to?"</li>
<li>"Which license did Redis 7.4.0 have at its tag? Is it still BSD?"</li>
</ul>

<h2>Not a developer?</h2>
<p>You do not need MCP: <a href="/">check any repo's license at a tag or date in your browser</a>, free, no signup. Ready answers: <a href="/terraform-last-mpl-version">Terraform last MPL version</a>, <a href="/vault-last-mpl-version">Vault last MPL version</a>, <a href="/redis-last-bsd-version">Redis last BSD version</a>, <a href="/busl-change-date-checker">BUSL Change Date checker</a>.</p>

<h2>Listed in</h2>
<p>Official MCP Registry: <a href="${esc(REGISTRY_URL)}"><code>${REGISTRY_NAME}</code></a>. Connector on <a href="${GLAMA_URL}">Glama</a>. Source and GitHub Action: <a href="${REPO_URL}">github.com/jarbaslabs/license-as-of</a>. JSON API: <a href="/openapi.json">OpenAPI</a>. For agents: <a href="/llms.txt">llms.txt</a>.</p>

<h2>FAQ</h2>
${FAQ.map(([q, a]) => `<h3>${esc(q)}</h3>\n<p>${esc(a)}</p>`).join('\n')}

<p>This is information, not legal advice. Always read the quoted LICENSE text.</p>
</main>
<footer>By <a href="https://jarbaslabs.dev/">Jarbas Labs</a>. MCP connector listed on <a href="${GLAMA_URL}">Glama</a>.</footer>

<p class="sr" id="cp-status" aria-live="polite"></p>
<script type="module" src="/copy.js"></script>
${beacon}
</body>
</html>
` };
}

// Same-origin copy script (works under script-src 'self'); buttons start hidden and are shown only with JS.
export const COPY_JS = `const st = document.getElementById('cp-status');
for (const b of document.querySelectorAll('[data-copy]')) {
  b.hidden = false;
  b.addEventListener('click', async () => {
    let msg = 'Copied';
    try { await navigator.clipboard.writeText(document.getElementById(b.dataset.copy).textContent); }
    catch { msg = 'Select and copy'; }
    b.textContent = msg; if (st) st.textContent = msg;
    setTimeout(() => { b.textContent = 'Copy'; if (st) st.textContent = ''; }, 2000);
  });
}
`;
