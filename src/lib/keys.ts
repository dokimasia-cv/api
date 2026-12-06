/**
 * @file src/lib/keys.ts
 * @desc API keys: create, look up, list, change limits, revoke. Only a key's hash is stored.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import type { Database } from "bun:sqlite";
import { randomId, sha256 } from "./utils/crypto";

/** A key row, without its hash. */
export type Key = {
  id: string;
  label: string;
  per_minute: number;
  per_day: number;
  created_at: number;
  revoked_at: number | null;
};

/** Shape of a key: the prefix and 32 random bytes in base64url. */
const KEY_SHAPE = /^dk_[A-Za-z0-9_-]{43}$/;

/** Columns of a Key. */
const COLUMNS = "id, label, per_minute, per_day, created_at, revoked_at";

/**
 * Make a key. The plain key is returned once; only its hash is stored.
 * @param db - the database
 * @param label - who the key is for
 * @param perMinute - requests a minute
 * @param perDay - requests a day
 * @returns the plain key and its id
 */
export const createKey = async (
  db: Database,
  label: string,
  perMinute: number,
  perDay: number,
): Promise<{ key: string; id: string }> => {
  const key = `dk_${randomId(32)}`;
  const id = randomId(6);
  db.query(
    "INSERT INTO keys (id, label, hash, per_minute, per_day, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(id, label, await sha256(key), perMinute, perDay, Date.now());
  return { key, id };
};

/**
 * Find the live key for a bearer token.
 * @param db - the database
 * @param token - the token as sent
 * @returns the key, or null for a malformed, unknown or revoked one
 */
export const findKey = async (db: Database, token: string): Promise<Key | null> => {
  if (!KEY_SHAPE.test(token)) return null;
  return db
    .query<Key, [string]>(`SELECT ${COLUMNS} FROM keys WHERE hash = ? AND revoked_at IS NULL`)
    .get(await sha256(token));
};

/**
 * List every key, revoked ones included, oldest first.
 * @param db - the database
 * @returns the keys
 */
export const listKeys = (db: Database): Key[] =>
  db.query<Key, []>(`SELECT ${COLUMNS} FROM keys ORDER BY created_at`).all();

/**
 * Change a key's limits. A limit left out keeps its value.
 * @param db - the database
 * @param id - the key id
 * @param perMinute - new requests a minute
 * @param perDay - new requests a day
 * @returns whether the key exists
 */
export const setLimits = (
  db: Database,
  id: string,
  perMinute?: number,
  perDay?: number,
): boolean => {
  const k = db.query<Key, [string]>(`SELECT ${COLUMNS} FROM keys WHERE id = ?`).get(id);
  if (!k) return false;
  db.query("UPDATE keys SET per_minute = ?, per_day = ? WHERE id = ?").run(
    perMinute ?? k.per_minute,
    perDay ?? k.per_day,
    id,
  );
  return true;
};

/**
 * Revoke a key. It then gets 401.
 * @param db - the database
 * @param id - the key id
 * @returns whether a live key was revoked
 */
export const revokeKey = (db: Database, id: string): boolean =>
  db.query("UPDATE keys SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL").run(Date.now(), id)
    .changes > 0;
