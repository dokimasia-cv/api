import type { Database } from "bun:sqlite";

export type Key = { id: string; label: string; per_minute: number; per_day: number; created_at: number; revoked_at: number | null };

export async function sha256(s: string): Promise<string> {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

const b64url = (b: Uint8Array) => Buffer.from(b).toString("base64url");

/** Makes a key. The plain key is returned once; only its hash is stored. */
export async function createKey(db: Database, label: string, perMinute: number, perDay: number): Promise<{ key: string; id: string }> {
  const key = `dk_${b64url(crypto.getRandomValues(new Uint8Array(32)))}`;
  const id = b64url(crypto.getRandomValues(new Uint8Array(6)));
  db.query("INSERT INTO keys (id, label, hash, per_minute, per_day, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(id, label, await sha256(key), perMinute, perDay, Date.now());
  return { key, id };
}

/** The live key for a bearer token, or null for an unknown or revoked one. */
export async function findKey(db: Database, token: string): Promise<Key | null> {
  if (!/^dk_[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return db.query<Key, [string]>("SELECT id, label, per_minute, per_day, created_at, revoked_at FROM keys WHERE hash = ? AND revoked_at IS NULL").get(await sha256(token));
}

export function listKeys(db: Database): Key[] {
  return db.query<Key, []>("SELECT id, label, per_minute, per_day, created_at, revoked_at FROM keys ORDER BY created_at").all();
}

export function setLimits(db: Database, id: string, perMinute?: number, perDay?: number): boolean {
  const k = db.query<Key, [string]>("SELECT * FROM keys WHERE id = ?").get(id);
  if (!k) return false;
  db.query("UPDATE keys SET per_minute = ?, per_day = ? WHERE id = ?").run(perMinute ?? k.per_minute, perDay ?? k.per_day, id);
  return true;
}

export function revokeKey(db: Database, id: string): boolean {
  return db.query("UPDATE keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(Date.now(), id).changes > 0;
}
