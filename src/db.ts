import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";

// One SQLite file holds the keys and the rate counters. One process on one server,
// so nothing more is needed.
export function openDb(path = `${process.env.DATA_DIR ?? "./data"}/api.db`): Database {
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
}
