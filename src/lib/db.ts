/**
 * @file src/lib/db.ts
 * @desc Opens the SQLite file that holds the keys and the rate counters. One process on one\n *       server, so nothing more is needed.
 * @author David @dvhsh (https://dvh.sh)
 * @created Sun Dec 6, 2026
 * @modified Sun Dec 6, 2026
 */

import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";

/**
 * Open the database, creating the file, its folder and the tables when missing.
 * @param path - the file, or ":memory:"; defaults to $DATA_DIR/api.db
 * @returns the open database
 */
export const openDb = (path = `${process.env.DATA_DIR ?? "./data"}/api.db`): Database => {
  if (path !== ":memory:") mkdirSync(path.replace(/\/[^/]+$/, ""), { recursive: true });
  const db = new Database(path, { create: true, strict: true });
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 2000;
    CREATE TABLE IF NOT EXISTS keys (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      hash TEXT NOT NULL UNIQUE,
      per_minute INTEGER NOT NULL,
      per_day INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      revoked_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS counters (
      who TEXT NOT NULL,
      window TEXT NOT NULL,
      count INTEGER NOT NULL,
      PRIMARY KEY (who, window)
    );
  `);
  return db;
};
