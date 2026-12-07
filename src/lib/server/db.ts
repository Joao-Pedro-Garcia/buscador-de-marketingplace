import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync as DB } from "node:sqlite";

/**
 * SQLite embutido do Node (node:sqlite, Node ≥ 22.5) — sem dependência nativa.
 * Carregado via process.getBuiltinModule para não passar pelo bundler.
 */
type SqliteModule = typeof import("node:sqlite");

let db: DB | null = null;

export function getDb(): DB {
  if (db) return db;
  const sqlite = (process as unknown as { getBuiltinModule(id: string): unknown }).getBuiltinModule(
    "node:sqlite",
  ) as SqliteModule;
  const file = process.env.DATABASE_PATH || path.join(process.cwd(), "data", "pricehunter.db");
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new sqlite.DatabaseSync(file);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS cache (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS cache_exp ON cache(expires_at);
    CREATE TABLE IF NOT EXISTS usage (
      source TEXT NOT NULL,
      day TEXT NOT NULL,
      requests INTEGER NOT NULL DEFAULT 0,
      cache_hits INTEGER NOT NULL DEFAULT 0,
      errors INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (source, day)
    );
    CREATE TABLE IF NOT EXISTS price_snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      offer_key TEXT NOT NULL,
      source TEXT NOT NULL,
      title TEXT NOT NULL,
      price REAL NOT NULL,
      total_price REAL,
      url TEXT NOT NULL,
      observed_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS snap_key ON price_snapshots(offer_key, observed_at);
    CREATE TABLE IF NOT EXISTS searches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      query TEXT NOT NULL,
      source TEXT NOT NULL,
      page INTEGER NOT NULL,
      returned INTEGER NOT NULL,
      total_available INTEGER,
      state TEXT NOT NULL,
      cached INTEGER NOT NULL,
      duration_ms INTEGER,
      limitations TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS source_status (
      source TEXT PRIMARY KEY,
      last_ok_at INTEGER,
      last_error_at INTEGER,
      last_error TEXT,
      last_duration_ms INTEGER
    );
    CREATE TABLE IF NOT EXISTS kv (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  return db;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
