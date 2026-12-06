/**
 * @file tests/unit/app.test.ts
 * @desc The request path end to end: render, origin check, limits, keys, bad input, logs.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import { expect, test } from "vitest";
import { createApp } from "../../src/app";
import { MAX_BODY } from "../../src/const/http";
import { openDb } from "../../src/lib/db";
import { createKey, revokeKey } from "../../src/lib/keys";

const SECRET = "s".repeat(40);
const RESUME = {
  basics: { name: "Test Person", email: "test@example.com" },
  work: [{ name: "Acme", position: "Engineer", startDate: "2022-01" }],
};

/**
 * A fresh app on an in-memory database, with a helper to call it and the log lines it wrote.
 * @returns the database, the caller and the log
 */
const setup = () => {
  const db = openDb(":memory:");
  const lines: string[] = [];
  const fetch = createApp({
    db,
    originSecret: SECRET,
    ipSalt: "x".repeat(40),
    log: (l) => lines.push(l),
  });
  const call = (
    opts: {
      body?: unknown;
      headers?: Record<string, string>;
      path?: string;
      method?: string;
      ip?: string;
    } = {},
  ) =>
    fetch(
      new Request(`http://api.test${opts.path ?? "/v1/render"}`, {
        method: opts.method ?? "POST",
        headers: {
          "x-origin-auth": SECRET,
          "cf-connecting-ip": opts.ip ?? "203.0.113.5",
          "content-type": "application/json",
          ...opts.headers,
        },
        body:
          opts.method === "GET"
            ? undefined
            : typeof opts.body === "string"
              ? opts.body
              : JSON.stringify(opts.body ?? RESUME),
      }),
    );
  return { db, call, lines };
};

test("renders a PDF with the template hash", async () => {
  const { call } = setup();
  const res = await call({ path: "/v1/render?template=serif" });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("application/pdf");
  expect(res.headers.get("dokimasia-template-hash")).toMatch(/^sha256:[0-9a-f]{64}$/);
  expect(new TextDecoder().decode((await res.arrayBuffer()).slice(0, 5))).toBe("%PDF-");
});

test("a request that didn't come through Cloudflare is refused", async () => {
  const { call } = setup();
  expect((await call({ headers: { "x-origin-auth": "wrong" } })).status).toBe(403);
});

test("anonymous callers get 5 a minute, per IP", async () => {
  const { call } = setup();
  for (let i = 0; i < 5; i++) expect((await call({ body: "{}" })).status).toBe(200);
  const over = await call({ body: "{}" });
  expect(over.status).toBe(429);
  expect(Number(over.headers.get("retry-after"))).toBeGreaterThan(0);
  expect((await call({ body: "{}", ip: "203.0.113.6" })).status).toBe(200);
});

test("a key gets its own limit; bad and revoked keys get 401", async () => {
  const { db, call } = setup();
  const { key, id } = await createKey(db, "test-site", 8, 100);
  const auth = { authorization: `Bearer ${key}` };
  for (let i = 0; i < 8; i++) expect((await call({ body: "{}", headers: auth })).status).toBe(200);
  expect((await call({ body: "{}", headers: auth })).status).toBe(429);
  expect((await call({ headers: { authorization: "Bearer dk_nope" } })).status).toBe(401);
  revokeKey(db, id);
  expect((await call({ headers: auth })).status).toBe(401);
});

test("bad input gets a JSON error", async () => {
  const { call } = setup();
  const err = async (res: Response) => [
    res.status,
    ((await res.json()) as { error: string }).error,
  ];
  expect(await err(await call({ body: "x".repeat(MAX_BODY + 1) }))).toEqual([413, "too_large"]);
  expect(await err(await call({ body: "not json" }))).toEqual([400, "invalid_resume"]);
  expect(await err(await call({ body: [1, 2] }))).toEqual([400, "invalid_resume"]);
  expect(await err(await call({ path: "/v1/render?template=nope" }))).toEqual([
    400,
    "invalid_template",
  ]);
  expect(
    await err(
      await call({
        body: {
          ...RESUME,
          meta: { dokimasia: { template: { id: "custom", hash: "x", spec: { accent: "red" } } } },
        },
      }),
    ),
  ).toEqual([400, "invalid_template"]);
});

test("logs never hold the resume or the IP", async () => {
  const { call, lines } = setup();
  await call();
  expect(lines.join("\n")).not.toContain("Test Person");
  expect(lines.join("\n")).not.toContain("203.0.113.5");
  expect(lines[0]).toMatch(/^POST \/v1\/render 200 \d+ms anon$/);
});
