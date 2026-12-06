/**
 * @file vitest.config.ts
 * @desc Vitest config over tests/, which mirrors src/. Runs under the Bun runtime
 *       (`bun --bun vitest`) because the code uses bun:sqlite.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
});
