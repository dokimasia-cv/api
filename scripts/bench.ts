/**
 * @file scripts/bench.ts
 * @desc Benchmarks the API: cold start, render latency, renders under load, the templates
 *       route, memory, and the test suite.
 *       Usage: bun scripts/bench.ts [--baseline] [--runs N] [--only start|render|load|tests].
 *       Results go to bench/results/<date>-<sha>.json and are compared to bench/baseline.json;
 *       --baseline saves the run as the new baseline.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createApp } from "../src/app";
import { openDb } from "../src/lib/db";
import { createKey } from "../src/lib/keys";

const { values: args } = parseArgs({
  options: {
    baseline: { type: "boolean", default: false },
    runs: { type: "string", default: "30" },
    only: { type: "string" },
  },
});
const RUNS = Number(args.runs);
const SECRET = "b".repeat(40);
const RESUME = {
  basics: { name: "Bench Person", email: "bench@example.com", summary: "Builds services." },
  work: Array.from({ length: 4 }, (_, i) => ({
    name: `Company ${i}`,
    position: "Engineer",
    startDate: `20${18 + i}-01`,
    highlights: Array.from(
      { length: 4 },
      (_, j) => `Shipped thing ${j} that cut latency by ${j}0%`,
    ),
  })),
  skills: [{ name: "Languages", keywords: ["TypeScript", "Go", "SQL"] }],
};

/** One measured number per key. */
type Result = Record<string, number>;

/**
 * Percentile of a sorted list.
 * @param sorted - ascending numbers
 * @param p - 0 to 1
 * @returns the value
 */
const pct = (sorted: number[], p: number): number =>
  sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;

/**
 * Round to one decimal.
 * @param n - the number
 * @returns it rounded
 */
const r1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * An in-process app on an in-memory database, and a key with no practical limit.
 * @returns a function that posts a resume and waits for the full body
 */
const rig = async () => {
  const db = openDb(":memory:");
  const app = createApp({ db, originSecret: SECRET, ipSalt: SECRET, log: () => {} });
  const { key } = await createKey(db, "bench", 1_000_000, 1_000_000);
  const headers = { "x-origin-auth": SECRET, authorization: `Bearer ${key}` };
  return async (path = "/v1/render", method = "POST"): Promise<number> => {
    const res = await app(
      new Request(`http://bench${path}`, {
        method,
        headers,
        body: method === "POST" ? JSON.stringify(RESUME) : undefined,
      }),
    );
    await res.arrayBuffer();
    return res.status;
  };
};

/**
 * Time from spawning the server to its first healthy answer.
 * @returns milliseconds
 */
const coldStart = async (): Promise<Result> => {
  const port = 39000 + Math.floor(Math.random() * 1000);
  const t0 = performance.now();
  const proc = Bun.spawn(["bun", "src/server.ts"], {
    env: {
      ...process.env,
      ORIGIN_SECRET: SECRET,
      IP_SALT: SECRET,
      PORT: String(port),
      DATA_DIR: "/tmp/dk-bench",
    },
    stdout: "ignore",
    stderr: "ignore",
  });
  try {
    for (;;) {
      const ok = await fetch(`http://127.0.0.1:${port}/health`).then(
        (r) => r.ok,
        () => false,
      );
      if (ok) return { cold_start_ms: r1(performance.now() - t0) };
      if (performance.now() - t0 > 15_000) throw new Error("server did not start");
      await Bun.sleep(10);
    }
  } finally {
    proc.kill();
  }
};

/**
 * Sequential render latency, after one warm-up render.
 * @returns first render, p50, p95 and mean in ms
 */
const renderLatency = async (): Promise<Result> => {
  const call = await rig();
  let t = performance.now();
  await call();
  const first = performance.now() - t;
  const times: number[] = [];
  for (let i = 0; i < RUNS; i++) {
    t = performance.now();
    if ((await call()) !== 200) throw new Error("render failed");
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  t = performance.now();
  await call("/v1/templates", "GET");
  return {
    render_first_ms: r1(first),
    render_p50_ms: r1(pct(times, 0.5)),
    render_p95_ms: r1(pct(times, 0.95)),
    render_mean_ms: r1(times.reduce((a, b) => a + b, 0) / times.length),
    templates_ms: r1(performance.now() - t),
  };
};

/**
 * Many renders at once through one key: what the pools let through, and how fast.
 * @returns throughput, busy count, wall time and peak RSS
 */
const load = async (): Promise<Result> => {
  const call = await rig();
  await call();
  const n = 24;
  const t = performance.now();
  const statuses = await Promise.all(Array.from({ length: n }, () => call()));
  const wall = (performance.now() - t) / 1000;
  return {
    load_wall_s: r1(wall),
    load_renders_per_s: r1(statuses.filter((s) => s === 200).length / wall),
    load_busy: statuses.filter((s) => s === 503).length,
    rss_mb: r1(process.memoryUsage().rss / 1048576),
  };
};

/**
 * Run the test suite.
 * @returns test count and wall time
 */
const tests = async (): Promise<Result> => {
  const t = performance.now();
  const proc = Bun.spawnSync(["bun", "--bun", "vitest", "run"], { stdout: "pipe", stderr: "pipe" });
  const out = proc.stdout.toString();
  if (proc.exitCode !== 0) throw new Error(`tests failed:\n${out}`);
  return {
    tests: Number(out.match(/Tests\s+(\d+) passed/)?.[1] ?? 0),
    tests_s: r1((performance.now() - t) / 1000),
  };
};

const STEPS = { start: coldStart, render: renderLatency, load, tests };
const result: Result = {};
for (const [name, step] of Object.entries(STEPS)) {
  if (args.only && args.only !== name) continue;
  console.log(`· ${name}`);
  Object.assign(result, await step());
}

const sha = Bun.spawnSync(["git", "rev-parse", "--short", "HEAD"]).stdout.toString().trim();
const base: Result = existsSync("bench/baseline.json")
  ? JSON.parse(readFileSync("bench/baseline.json", "utf8")).result
  : {};
for (const [k, v] of Object.entries(result)) {
  const was = base[k];
  const delta = was === undefined ? "" : `  (${v - was >= 0 ? "+" : ""}${r1(v - was)})`;
  console.log(`${k.padEnd(20)} ${v}${delta}`);
}

const record = { date: new Date().toISOString(), sha, bun: Bun.version, runs: RUNS, result };
mkdirSync("bench/results", { recursive: true });
writeFileSync(
  `bench/results/${record.date.slice(0, 10)}-${sha}.json`,
  `${JSON.stringify(record, null, 2)}\n`,
);
if (args.baseline) writeFileSync("bench/baseline.json", `${JSON.stringify(record, null, 2)}\n`);
