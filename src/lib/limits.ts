/**
 * @file src/lib/limits.ts
 * @desc Fixed-window rate counting in SQLite, and the sweep that drops old windows.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import type { Database } from "bun:sqlite";
import type { Limit } from "../const/limits";

/** Milliseconds in a minute window. */
const MINUTE = 60_000;
/** Milliseconds in a day window. */
const DAY = 86_400_000;

/**
 * Count one request against the minute and day windows. A refused request isn't counted.
 * @param db - the database
 * @param who - the key id or salted IP hash
 * @param limit - the caller's limit
 * @param now - the time, for tests
 * @returns seconds to wait (0 when allowed) and requests left
 */
export const take = (
  db: Database,
  who: string,
  limit: Limit,
  now = Date.now(),
): { retryAfter: number; remaining: number } => {
  const minute = Math.floor(now / MINUTE);
  const day = Math.floor(now / DAY);
  const windows = [`m${minute}`, `d${day}`];
  const get = db.query<{ count: number }, [string, string]>(
    "SELECT count FROM counters WHERE who = ? AND window = ?",
  );
  const usedMin = get.get(who, windows[0])?.count ?? 0;
  const usedDay = get.get(who, windows[1])?.count ?? 0;
  if (usedDay >= limit.perDay)
    return { retryAfter: Math.ceil(((day + 1) * DAY - now) / 1000), remaining: 0 };
  if (usedMin >= limit.perMinute)
    return { retryAfter: Math.ceil(((minute + 1) * MINUTE - now) / 1000), remaining: 0 };
  const bump = db.query(
    "INSERT INTO counters (who, window, count) VALUES (?, ?, 1) ON CONFLICT (who, window) DO UPDATE SET count = count + 1",
  );
  db.transaction(() => {
    for (const w of windows) bump.run(who, w);
  })();
  return {
    retryAfter: 0,
    remaining: Math.min(limit.perMinute - usedMin, limit.perDay - usedDay) - 1,
  };
};

/**
 * Delete windows that can no longer count. The server runs it on a timer.
 * @param db - the database
 * @param now - the time, for tests
 */
export const sweep = (db: Database, now = Date.now()): void => {
  const minute = Math.floor(now / MINUTE);
  const day = Math.floor(now / DAY);
  db.query(
    "DELETE FROM counters WHERE (window LIKE 'm%' AND CAST(substr(window, 2) AS INTEGER) < ?) OR (window LIKE 'd%' AND CAST(substr(window, 2) AS INTEGER) < ?)",
  ).run(minute - 1, day - 1);
};
