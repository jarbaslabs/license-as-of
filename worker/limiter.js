// Per-IP lookup counter as a SQLite-backed Durable Object (free plan): one object per ipKey, fixed 60 s window.
// The Workers Rate Limiting binding proved permissive (counts per location, with delay), so this is the real cap.
export const LIMIT = 20, WINDOW_MS = 60_000;

/** Pure window step: returns the new state and whether n more lookups fit. Over-limit attempts are not counted. */
export function step(state, n, now, limit = LIMIT, windowMs = WINDOW_MS) {
  const s = state && now - state.start < windowMs && now >= state.start ? state : { start: now, count: 0 };
  if (s.count + n > limit) return { state: s, success: false };
  return { state: { start: s.start, count: s.count + n }, success: true };
}

export class Limiter {
  constructor(ctx) { this.ctx = ctx; }
  async fetch(request) {
    const n = Math.min(Math.max(1, Number(new URL(request.url).searchParams.get('n')) || 1), 100);
    const r = step(await this.ctx.storage.get('w'), n, Date.now());
    if (r.success) await this.ctx.storage.put('w', r.state); // denied = no write (free plan: 100k rows written/day per account)
    return Response.json({ success: r.success });
  }
}
