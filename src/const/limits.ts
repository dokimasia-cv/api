/**
 * @file src/const/limits.ts
 * @desc Rate limits, render concurrency and key defaults.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

/** Requests allowed per fixed minute and day window. */
export type Limit = { perMinute: number; perDay: number };

/** Limit for callers without a key, counted per salted IP hash. */
export const ANON: Limit = { perMinute: 5, perDay: 50 };

/** Limit a new key gets when `keys create` is given none. */
export const KEY_DEFAULT: Limit = { perMinute: 600, perDay: 20_000 };

/** Highest per-minute or per-day value the key CLI accepts. */
export const KEY_LIMIT_MAX = 1_000_000;

/** Renders at once: across the server, for all anonymous callers, and for each key. */
export const POOL = { global: 6, anon: 2, perKey: 4 };

/** How long a render waits for a free slot before the API answers 503, in ms. */
export const POOL_WAIT_MS = 5000;

/** Seconds a 503 tells the caller to wait. */
export const BUSY_RETRY_S = 5;

/** How often old rate counters are deleted, in ms. */
export const SWEEP_EVERY_MS = 10 * 60_000;

/** Shortest ORIGIN_SECRET and IP_SALT the server starts with. */
export const SECRET_MIN = 32;
