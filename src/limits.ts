import type { Database } from "bun:sqlite";

export type Limit = { perMinute: number; perDay: number };
export const ANON: Limit = { perMinute: 5, perDay: 50 };

/**
 * Counts one request against fixed minute and day windows. Returns the seconds to
 * wait when over either limit, or 0 when allowed. A refused request isn't counted.
 */
export function take(db: Database, who: string, limit: Limit, now = Date.now()): { retryAfter: number; remaining: number } {
  const minute = Math.floor(now / 60_000);
  const day = Math.floor(now / 86_400_000);
  const windows = [`m${minute}`, `d${day}`];
  const get = db.query<{ count: number }, [string, string]>("SELECT count FROM counters WHERE who = ? AND window = ?");
  const usedMin = get.get(who, windows[0])?.count ?? 0;
  const usedDay = get.get(who, windows[1])?.count ?? 0;
  if (usedDay >= limit.perDay) return { retryAfter: Math.ceil(((day + 1) * 86_400_000 - now) / 1000), remaining: 0 };
  if (usedMin >= limit.perMinute) return { retryAfter: Math.ceil(((minute + 1) * 60_000 - now) / 1000), remaining: 0 };
  const bump = db.query("INSERT INTO counters (who, window, count) VALUES (?, ?, 1) ON CONFLICT (who, window) DO UPDATE SET count = count + 1");
  db.transaction(() => windows.forEach((w) => bump.run(who, w)))();
  return { retryAfter: 0, remaining: Math.min(limit.perMinute - usedMin, limit.perDay - usedDay) - 1 };
}

/** Drops windows older than a day. Run now and then. */
export function sweep(db: Database, now = Date.now()) {
  const minute = Math.floor(now / 60_000);
  const day = Math.floor(now / 86_400_000);
  db.query("DELETE FROM counters WHERE (window LIKE 'm%' AND CAST(substr(window, 2) AS INTEGER) < ?) OR (window LIKE 'd%' AND CAST(substr(window, 2) AS INTEGER) < ?)").run(minute - 1, day - 1);
}

/** At most `size` renders at once; others wait up to `waitMs`, then get refused. */
export class Pool {
  private running = 0;
  private queue: (() => void)[] = [];
  constructor(private size: number) {}
  async run<T>(fn: () => Promise<T>, waitMs: number): Promise<T | "busy"> {
    if (this.running >= this.size) {
      const ok = await new Promise<boolean>((resolve) => {
        const go = () => { clearTimeout(t); resolve(true); };
        const t = setTimeout(() => { this.queue = this.queue.filter((q) => q !== go); resolve(false); }, waitMs);
        this.queue.push(go);
      });
      if (!ok) return "busy";
    } else this.running++;
    try {
      return await fn();
    } finally {
      const next = this.queue.shift();
      if (next) next(); // hands the slot over
      else this.running--;
    }
  }
}
