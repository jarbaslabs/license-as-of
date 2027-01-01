import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, mkdtempSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const KEY = '0123456789abcdef0123456789abcdef';
const ENV = { ...process.env, CF_BEACON_TOKEN: 'fedcba9876543210fedcba9876543210', INDEXNOW_KEY: KEY };

test('build writes _headers with CSP that allows every inline module script by hash and nothing inline else', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'lao-')), 'dist');
  execFileSync('node', ['build.mjs', out], { env: ENV });
  const h = readFileSync(join(out, '_headers'), 'utf8');
  assert.match(h, /^\/\*\n/);
  assert.match(h, /X-Content-Type-Options: nosniff/);
  assert.match(h, /frame-ancestors 'none'/);
  assert.match(h, /Strict-Transport-Security: max-age=31536000\n/);
  const csp = h.match(/Content-Security-Policy: (.*)/)[1];
  const scriptSrc = csp.split('; ').find((d) => d.startsWith('script-src'));
  assert.ok(!scriptSrc.includes("'unsafe-inline'") && !scriptSrc.includes("'unsafe-eval'"));
  for (const f of readdirSync(out).filter((n) => n.endsWith('.html'))) {
    const html = readFileSync(join(out, f), 'utf8');
    for (const m of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/\bsrc=/.test(m[1]) || /application\/ld\+json/.test(m[1])) continue;
      const hash = `'sha256-${createHash('sha256').update(m[2]).digest('base64')}'`;
      assert.ok(scriptSrc.includes(hash), `${f} inline script not in CSP`);
    }
    assert.ok(!/\son[a-z]+=/i.test(html), `${f} has inline event handler`);
    for (const m of html.matchAll(/<script[^>]*\bsrc="(https?:\/\/[^/"]+)/g)) assert.ok(scriptSrc.includes(m[1]), `${f} external script ${m[1]} not allowed`);
  }
});
