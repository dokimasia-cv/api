import type { Database } from "bun:sqlite";
import { parseResume, parseTemplate, PRESETS, renderPdf, templateHash, templateOf, type Template } from "@dokimasia/render";
import { findKey, sha256, type Key } from "./keys";
import { ANON, Pool, take } from "./limits";

export const MAX_BODY = 256 * 1024;

export type Config = {
  db: Database;
  /** Cloudflare adds this header; requests without it didn't come through Cloudflare. */
  originSecret: string;
  /** Salt for hashing client IPs, so raw IPs are never stored. */
  ipSalt: string;
  log?: (line: string) => void;
  render?: typeof renderPdf;
};

type Fail = "too_large" | "invalid_resume" | "invalid_template" | "rate_limited" | "unauthorized" | "busy" | "not_found" | "forbidden" | "bad_request" | "internal";

const HEADERS = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" };
const fail = (status: number, error: Fail, extra: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { ...HEADERS, ...extra } });

// Constant-time compare, so the secret can't be guessed a byte at a time.
function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

async function readBody(req: Request): Promise<string | "too_large"> {
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY) return "too_large";
  const reader = req.body?.getReader();
  if (!reader) return "";
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_BODY) {
      await reader.cancel();
      return "too_large";
    }
    parts.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(parts));
}

export function createApp(cfg: Config) {
  const global = new Pool(6);
  const anonPool = new Pool(2);
  const keyPools = new Map<string, Pool>();
  const render = cfg.render ?? renderPdf;
  const log = cfg.log ?? ((l: string) => console.log(l));

  async function handle(req: Request): Promise<{ res: Response; who: string }> {
    const url = new URL(req.url);
    if (url.pathname === "/health") return { res: new Response("ok", { headers: HEADERS }), who: "-" };

    // Only Cloudflare knows the secret, so only then is CF-Connecting-IP the real client.
    if (!same(req.headers.get("x-origin-auth") ?? "", cfg.originSecret)) return { res: fail(403, "forbidden"), who: "-" };

    if (url.pathname === "/v1/templates" && req.method === "GET") {
      const list = await Promise.all(Object.values(PRESETS).map(async (t) => ({ id: t.id, name: t.name, for: t.for, hash: await templateHash(t) })));
      return { res: Response.json(list, { headers: { ...HEADERS, "cache-control": "public, max-age=3600" } }), who: "-" };
    }
    if (url.pathname !== "/v1/render") return { res: fail(404, "not_found"), who: "-" };
    if (req.method !== "POST") return { res: fail(405, "bad_request", { allow: "POST" }), who: "-" };

    // A key, if sent, must be valid: a typo shouldn't quietly fall back to the anonymous limit.
    const auth = req.headers.get("authorization");
    let key: Key | null = null;
    if (auth) {
      const token = auth.match(/^Bearer (\S+)$/)?.[1] ?? "";
      key = await findKey(cfg.db, token);
      if (!key) return { res: fail(401, "unauthorized", { "www-authenticate": "Bearer" }), who: "bad-key" };
    }
    const ip = req.headers.get("cf-connecting-ip") ?? "unknown";
    const who = key ? `key:${key.id}` : `ip:${(await sha256(`${cfg.ipSalt}:${ip}`)).slice(0, 32)}`;
    const label = key ? key.label : "anon";
    const limit = key ? { perMinute: key.per_minute, perDay: key.per_day } : ANON;

    const { retryAfter, remaining } = take(cfg.db, who, limit);
    const rate = { "ratelimit-limit": String(limit.perMinute), "ratelimit-remaining": String(Math.max(0, remaining)) };
    if (retryAfter) return { res: fail(429, "rate_limited", { ...rate, "retry-after": String(retryAfter) }), who: label };

    const body = await readBody(req);
    if (body === "too_large") return { res: fail(413, "too_large"), who: label };
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      return { res: fail(400, "invalid_resume"), who: label };
    }
    const resume = parseResume(json);
    if (!resume) return { res: fail(400, "invalid_resume"), who: label };

    // ?template=<preset> wins; else a spec or id in the resume's meta; else the default for its type.
    const asked = url.searchParams.get("template");
    let template: Template;
    if (asked) {
      if (!Object.hasOwn(PRESETS, asked)) return { res: fail(400, "invalid_template"), who: label };
      template = PRESETS[asked];
    } else {
      const spec = resume.meta?.dokimasia?.template?.spec;
      if (spec !== undefined && !parseTemplate(spec)) return { res: fail(400, "invalid_template"), who: label };
      template = templateOf(resume);
    }

    const pool = key ? (keyPools.get(key.id) ?? keyPools.set(key.id, new Pool(4)).get(key.id)!) : anonPool;
    const out = await pool.run(() => global.run(() => render(resume, template), 5000), 5000);
    // Either pool refusing comes back as "busy".
    if (typeof out === "string") return { res: fail(503, "busy", { "retry-after": "5" }), who: label };
    const pdf = new Blob([out as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
    return {
      res: new Response(pdf, {
        headers: { ...HEADERS, ...rate, "content-type": "application/pdf", "content-disposition": 'inline; filename="resume.pdf"', "dokimasia-template-hash": await templateHash(template) },
      }),
      who: label,
    };
  }

  // Logs method, path, status, time and who (key label or "anon"). Never bodies, never IPs.
  return async function fetch(req: Request): Promise<Response> {
    const start = performance.now();
    let res: Response;
    let who = "-";
    try {
      ({ res, who } = await handle(req));
    } catch {
      res = fail(500, "internal");
    }
    log(`${req.method} ${new URL(req.url).pathname} ${res.status} ${Math.round(performance.now() - start)}ms ${who}`);
    return res;
  };
}
