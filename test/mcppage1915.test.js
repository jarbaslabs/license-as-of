import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handle } from '../worker/index.js';

const KEY = '0123456789abcdef0123456789abcdef';
const ENV = { ...process.env, CF_BEACON_TOKEN: 'fedcba9876543210fedcba9876543210', INDEXNOW_KEY: KEY };

const out = join(mkdtempSync(join(tmpdir(), 'lao-mcp-')), 'dist');
execFileSync('node', ['build.mjs', out], { env: ENV });
const read = (f) => readFileSync(join(out, f), 'utf8');
const html = read('mcp-server.html');
const EP = 'https://license-as-of.jarbaslabs.dev/mcp';

test('/mcp-server page: H1, title, canonical, endpoint, schema, beacon, no placeholder', () => {
  assert.ok(html.includes("<h1>License As-Of MCP server: check a repo's license at a tag or date from Claude, Cursor or VS Code</h1>"));
  assert.match(html, /<title>License As-Of MCP server/);
  assert.ok(html.includes('<link rel="canonical" href="https://license-as-of.jarbaslabs.dev/mcp-server">'));
  assert.ok(html.includes(`<code>${EP}</code>`));
  assert.ok(html.includes(`claude mcp add --transport http license-as-of ${EP}`));
  assert.ok(html.includes('Add custom connector') && html.includes('Not a developer?') && html.includes('What comes back') && html.includes('Example prompts'));
  assert.ok(!html.includes('<!--BEACON-->'));
  assert.match(html, /data-cf-beacon='\{"token":"[0-9a-f]{32}"\}'/);
  assert.match(html, /<meta name="description" content="License As-Of MCP server/);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(ld.map((x) => x['@type']), ['SoftwareApplication', 'FAQPage']);
  assert.ok(ld[1].mainEntity.length >= 3);
  assert.ok(html.includes('dev.jarbaslabs.license-as-of/license-as-of') && html.includes('https://github.com/jarbaslabs/license-as-of') && html.includes('glama.ai/mcp/connectors/'));
  assert.ok(html.includes('20 lookups per minute per IP'));
});

test('/mcp-server config snippets use each client schema', () => {
  const blocks = [...html.matchAll(/<pre id="(c-[a-z]+)"><code>([\s\S]*?)<\/code><\/pre>/g)].map(([, id, t]) => [id, t.replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')]);
  const b = Object.fromEntries(blocks);
  assert.deepEqual(JSON.parse(b['c-mcpjson']), { mcpServers: { 'license-as-of': { type: 'http', url: EP } } });
  assert.deepEqual(JSON.parse(b['c-cursor']), { mcpServers: { 'license-as-of': { url: EP } } });
  assert.deepEqual(JSON.parse(b['c-vscode']), { servers: { 'license-as-of': { type: 'http', url: EP } } });
  assert.equal(b['c-url'], EP);
  const body = JSON.parse(b['c-curl'].match(/-d '(.*)'/)[1]);
  assert.equal(body.params.name, 'license_as_of');
});

test('/mcp-server tool name and params match the live worker tools/list', async () => {
  const r = await handle(new Request(EP, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }), {});
  const [tool] = (await r.json()).result.tools;
  assert.ok(html.includes(`<code>${tool.name}</code>`));
  for (const k of Object.keys(tool.inputSchema.properties)) assert.ok(html.includes(`<td><code>${k}</code></td>`), k);
  assert.deepEqual(tool.inputSchema.required, ['repo']);
});

test('/mcp-server is in sitemap, llms.txt, home and intent cross-links', () => {
  assert.ok(read('sitemap.xml').includes('<loc>https://license-as-of.jarbaslabs.dev/mcp-server</loc>'));
  assert.ok(read('llms.txt').includes('https://license-as-of.jarbaslabs.dev/mcp-server'));
  assert.ok(read('index.html').includes('href="/mcp-server"'));
  assert.ok(read('terraform-last-mpl-version.html').includes('href="/mcp-server"'));
});

test('/mcp-server one-click install links for Cursor and VS Code carry the right config', () => {
  const hrefs = [...html.matchAll(/<a class="inst" href="([^"]+)">([^<]+)<\/a>/g)].map(([, h, t]) => [t, h.replace(/&amp;/g, '&')]);
  const m = Object.fromEntries(hrefs);
  const c = new URL(m['Add to Cursor']);
  assert.equal(c.protocol, 'cursor:');
  assert.equal(c.searchParams.get('name'), 'license-as-of');
  assert.deepEqual(JSON.parse(Buffer.from(c.searchParams.get('config'), 'base64').toString()), { url: EP });
  const v = new URL(m['Add to VS Code']);
  assert.equal(v.origin + v.pathname, 'https://vscode.dev/redirect/mcp/install');
  assert.equal(v.searchParams.get('name'), 'license-as-of');
  assert.deepEqual(JSON.parse(v.searchParams.get('config')), { type: 'http', url: EP });
  const cli = html.match(/<pre id="c-vscli"><code>([\s\S]*?)<\/code>/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&');
  assert.deepEqual(JSON.parse(cli.match(/--add-mcp '(.*)'/)[1]), { name: 'license-as-of', type: 'http', url: EP });
});
