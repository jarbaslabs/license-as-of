// Per-IP lookup counter as a Durable Object (free plan: SQLite class, storage unused): one object per ipKey, fixed 60 s window.
// The Workers Rate Limiting binding proved permissive (counts per location, with delay), so this is the real cap.
export const LIMIT = 20, WINDOW_MS = 60_000;

/** Pure window step: returns the new state and whether n more lookups fit. Over-limit attempts are not counted. */
export function step(state, n, now, limit = LIMIT, windowMs = WINDOW_MS) {
  const s = state && now - state.start < windowMs && now >= state.start ? state : { start: now, count: 0 };
  if (s.count + n > limit) return { state: s, success: false };
  return { state: { start: s.start, count: s.count + n }, success: true };
}

export class Limiter {
  // Window kept in memory only: zero storage reads/writes, so an IP pool cannot burn the account-wide DO quota
  // (free plan: 100k rows written/day shared by every product). An eviction (idle object, deploy) only resets the window.
  constructor(ctx) { this.ctx = ctx; this.w = null; }
  async fetch(request) {
    const n = Math.min(Math.max(1, Number(new URL(request.url).searchParams.get('n')) || 1), 100);
    const r = step(this.w, n, Date.now());
    if (r.success) this.w = r.state;
    return Response.json({ success: r.success });
  }
}
