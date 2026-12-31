import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDate, isRealDate } from '../src/asof.js';
import { validate } from '../worker/index.js';

test('impossible calendar dates are rejected, never rolled over', () => {
  for (const d of ['2026-02-31', '2026-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00']) {
    assert.equal(isRealDate(d), false, d);
    assert.throws(() => parseDate(d), /bad date/, d);
    assert.match(validate({ repo: 'hashicorp/terraform', date: d }), /^date must be a real calendar date/, d);
  }
});

test('real dates still pass, leap day included', () => {
  for (const d of ['2024-02-29', '2026-12-31', '2023-08-10']) {
    assert.equal(isRealDate(d), true, d);
    assert.equal(parseDate(d).toISOString().slice(0, 10), d);
    assert.equal(validate({ repo: 'hashicorp/terraform', date: d }), null, d);
  }
});
