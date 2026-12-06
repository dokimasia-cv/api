/**
 * @file tests/unit/lib/limits.test.ts
 * @desc Fixed-window counting: the day limit outlasts the minute, refusals aren't counted, and
 *       the sweep keeps windows that still count.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import { expect, test } from "vitest";
import { openDb } from "../../../src/lib/db";
import { sweep, take } from "../../../src/lib/limits";

const LIMIT = { perMinute: 2, perDay: 3 };
const T = Date.UTC(2026, 11, 6, 12, 0, 30);

test("the minute limit resets next minute, the day limit next day", () => {
  const db = openDb(":memory:");
  expect(take(db, "a", LIMIT, T).remaining).toBe(1);
  expect(take(db, "a", LIMIT, T).remaining).toBe(0);
  expect(take(db, "a", LIMIT, T).retryAfter).toBe(30);
  expect(take(db, "a", LIMIT, T + 60_000).retryAfter).toBe(0);
  const day = take(db, "a", LIMIT, T + 120_000);
  expect(day.retryAfter).toBe(12 * 3600 - 150);
  expect(take(db, "b", LIMIT, T).retryAfter).toBe(0);
});

test("the sweep drops old windows and keeps the current ones", () => {
  const db = openDb(":memory:");
  take(db, "a", LIMIT, T);
  sweep(db, T + 5 * 60_000);
  const rows = db.query<{ window: string }, []>("SELECT window FROM counters").all();
  expect(rows.map((r) => r.window)).toEqual([expect.stringMatching(/^d/)]);
});
