/**
 * @file src/lib/pool.ts
 * @desc A concurrency gate for renders: at most N at once, the rest wait a while or are refused.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

/** At most `size` jobs run at once; others wait up to `waitMs`, then get "busy". */
export class Pool {
  private running = 0;
  private queue: (() => void)[] = [];

  /**
   * @param size - jobs allowed at once
   */
  constructor(private size: number) {}

  /**
   * Run a job when a slot is free.
   * @param fn - the job
   * @param waitMs - how long to wait for a slot
   * @returns the job's result, or "busy" when no slot came free in time
   */
  run = async <T>(fn: () => Promise<T>, waitMs: number): Promise<T | "busy"> => {
    if (this.running >= this.size) {
      const ok = await new Promise<boolean>((resolve) => {
        const go = () => {
          clearTimeout(timer);
          resolve(true);
        };
        const timer = setTimeout(() => {
          this.queue = this.queue.filter((q) => q !== go);
          resolve(false);
        }, waitMs);
        this.queue.push(go);
      });
      if (!ok) return "busy";
    } else this.running++;
    try {
      return await fn();
    } finally {
      // Hand the slot straight to the next waiter, or free it.
      const next = this.queue.shift();
      if (next) next();
      else this.running--;
    }
  };
}
