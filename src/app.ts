/**
 * @file src/app.ts
 * @desc The whole request path: origin check, key, rate limit, body cap, template, render.
 *       Returns a fetch handler; server.ts only reads env and starts it.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import type { Database } from "bun:sqlite";
import {
  PRESETS,
  parseResume,
  parseTemplate,
  type Resume,
  renderPdf,
  type Template,
  templateHash,
  templateOf,
} from "@dokimasia/render";
import { DATES } from "./const/dates";
import { type Fail, HEADERS, MAX_BODY } from "./const/http";
import { ANON, BUSY_RETRY_S, type Limit, POOL, POOL_WAIT_MS } from "./const/limits";
import { findKey, type Key } from "./lib/keys";
import { take } from "./lib/limits";
import { Pool } from "./lib/pool";
import { readBody } from "./lib/utils/body";
import { same, sha256 } from "./lib/utils/crypto";

/** What createApp needs. */
export type Config = {
  db: Database;
  /** Cloudflare adds this header; requests without it didn't come through Cloudflare. */
  originSecret: string;
  /** Salt for hashing client IPs, so raw IPs are never stored. */
  ipSalt: string;
  /** Where log lines go; console.log by default. */
  log?: (line: string) => void;
  /** The renderer; @dokimasia/render's by default. */
  render?: typeof renderPdf;
};

/** A response and who it was for, as the log line names them. */
type Handled = { res: Response; who: string };

/** The caller of a render: the key, if any, and the limit that applies. */
type Caller = { key: Key | null; who: string; label: string; limit: Limit };

/**
 * A JSON error response.
 * @param status - the HTTP status
 * @param error - the error code
 * @param extra - more headers
 * @returns the response
 */
const fail = (status: number, error: Fail, extra: Record<string, string> = {}): Response =>
  Response.json({ error }, { status, headers: { ...HEADERS, ...extra } });

/**
 * The preset list for GET /v1/templates.
 * @returns the response, cacheable for an hour
 */
const templates = async (): Promise<Response> => {
  const list = await Promise.all(
    Object.values(PRESETS).map(async (t) => ({
      id: t.id,
      name: t.name,
      for: t.for,
      hash: await templateHash(t),
    })),
  );
  return Response.json(list, { headers: { ...HEADERS, "cache-control": "public, max-age=3600" } });
};

/**
 * Pick the template: ?template=<preset> wins, else a spec or id in the resume's meta, else the
 * default for its document type.
 * @param asked - the query parameter
 * @param resume - the parsed resume
 * @returns the template, or null when the one asked for is unknown or invalid
 */
const pickTemplate = (asked: string | null, resume: Resume): Template | null => {
  if (asked) return Object.hasOwn(PRESETS, asked) ? PRESETS[asked] : null;
  const spec = resume.meta?.dokimasia?.template?.spec;
  if (spec !== undefined && !parseTemplate(spec)) return null;
  return templateOf(resume);
};

/**
 * Build the fetch handler.
 * @param cfg - database, secrets and optional hooks
 * @returns a fetch handler for Bun.serve
 */
export const createApp = (cfg: Config): ((req: Request) => Promise<Response>) => {
  const global = new Pool(POOL.global);
  const anonPool = new Pool(POOL.anon);
  const keyPools = new Map<string, Pool>();
  const render = cfg.render ?? renderPdf;
  const log = cfg.log ?? ((line: string) => console.log(line));

  /**
   * Work out who is calling. A key, if sent, must be valid: a typo shouldn't quietly fall back
   * to the anonymous limit.
   * @param req - the request
   * @returns the caller, or null for a bad key
   */
  const identify = async (req: Request): Promise<Caller | null> => {
    const auth = req.headers.get("authorization");
    if (auth) {
      const key = await findKey(cfg.db, auth.match(/^Bearer (\S+)$/)?.[1] ?? "");
      if (!key) return null;
      const limit = { perMinute: key.per_minute, perDay: key.per_day };
      return { key, who: `key:${key.id}`, label: key.label, limit };
    }
    const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
    const hash = (await sha256(`${cfg.ipSalt}:${ip}`)).slice(0, 32);
    return { key: null, who: `ip:${hash}`, label: "anon", limit: ANON };
  };

  /**
   * The pool a caller's renders wait in: one per key, one shared by anonymous callers.
   * @param key - the caller's key
   * @returns the pool
   */
  const poolFor = (key: Key | null): Pool => {
    if (!key) return anonPool;
    let pool = keyPools.get(key.id);
    if (!pool) keyPools.set(key.id, (pool = new Pool(POOL.perKey)));
    return pool;
  };

  /**
   * POST /v1/render for a known caller.
   * @param req - the request
   * @param url - its parsed URL
   * @param caller - who is calling
   * @returns the PDF or an error
   */
  const renderRoute = async (req: Request, url: URL, caller: Caller): Promise<Response> => {
    const { retryAfter, remaining } = take(cfg.db, caller.who, caller.limit);
    const rate = {
      "ratelimit-limit": String(caller.limit.perMinute),
      "ratelimit-remaining": String(Math.max(0, remaining)),
    };
    if (retryAfter)
      return fail(429, "rate_limited", { ...rate, "retry-after": String(retryAfter) });

    const body = await readBody(req, MAX_BODY);
    if (body === "too_large") return fail(413, "too_large");
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return fail(400, "invalid_resume");
    }
    const resume = parseResume(json);
    if (!resume) return fail(400, "invalid_resume");
    const template = pickTemplate(url.searchParams.get("template"), resume);
    if (!template) return fail(400, "invalid_template");
    // Dates in the resume's language: ?lang=<code>, else the one the site recorded, else English.
    const lang = url.searchParams.get("lang") ?? resume.meta?.dokimasia?.language;
    const dates = typeof lang === "string" && Object.hasOwn(DATES, lang) ? DATES[lang] : DATES.en;

    const out = await poolFor(caller.key).run(
      () => global.run(() => render(resume, template, { dates }), POOL_WAIT_MS),
      POOL_WAIT_MS,
    );
    // Either pool refusing comes back as "busy".
    if (out === "busy") return fail(503, "busy", { "retry-after": String(BUSY_RETRY_S) });
    const pdf = new Blob([out as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
    return new Response(pdf, {
      headers: {
        ...HEADERS,
        ...rate,
        "content-type": "application/pdf",
        "content-disposition": 'inline; filename="resume.pdf"',
        "dokimasia-template-hash": await templateHash(template),
      },
    });
  };

  /**
   * Route a request.
   * @param req - the request
   * @returns the response and who it was for
   */
  const handle = async (req: Request): Promise<Handled> => {
    const url = new URL(req.url);
    if (url.pathname === "/health")
      return { res: new Response("ok", { headers: HEADERS }), who: "-" };

    // Only Cloudflare knows the secret, so only then is CF-Connecting-IP the real client.
    if (!same(req.headers.get("x-origin-auth") ?? "", cfg.originSecret))
      return { res: fail(403, "forbidden"), who: "-" };
    if (url.pathname === "/v1/templates" && req.method === "GET")
      return { res: await templates(), who: "-" };
    if (url.pathname !== "/v1/render") return { res: fail(404, "not_found"), who: "-" };
    if (req.method !== "POST")
      return { res: fail(405, "bad_request", { allow: "POST" }), who: "-" };

    const caller = await identify(req);
    if (!caller)
      return { res: fail(401, "unauthorized", { "www-authenticate": "Bearer" }), who: "bad-key" };
    return { res: await renderRoute(req, url, caller), who: caller.label };
  };

  // Logs method, path, status, time and who (key label or "anon"). Never bodies, never IPs.
  return async (req: Request): Promise<Response> => {
    const start = performance.now();
    let res: Response;
    let who = "-";
    try {
      ({ res, who } = await handle(req));
    } catch {
      res = fail(500, "internal");
    }
    const ms = Math.round(performance.now() - start);
    log(`${req.method} ${new URL(req.url).pathname} ${res.status} ${ms}ms ${who}`);
    return res;
  };
};
