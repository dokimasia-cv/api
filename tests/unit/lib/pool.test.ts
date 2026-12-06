/**
 * @file tests/unit/lib/pool.test.ts
 * @desc The render pool hands slots over and refuses work past its wait.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import { expect, test } from "vitest";
import { Pool } from "../../../src/lib/pool";

test("the pool refuses work past its wait", async () => {
  const pool = new Pool(1);
  const slow = pool.run(() => new Promise((r) => setTimeout(() => r("done"), 100)), 0);
  expect(await pool.run(async () => "late", 10)).toBe("busy");
  expect(await slow).toBe("done");
  expect(await pool.run(async () => "free", 10)).toBe("free");
});
