import "server-only";
import { getDb } from "./db";

/** Cache persistente (SQLite) + coalescência de requisições idênticas em andamento. */
const inflight = new Map<string, Promise<unknown>>();

export function cacheGet<T>(key: string): { value: T; createdAt: number } | null {
  const row = getDb()
    .prepare("SELECT value, created_at, expires_at FROM cache WHERE key = ?")
    .get(key) as { value: string; created_at: number; expires_at: number } | undefined;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    getDb().prepare("DELETE FROM cache WHERE key = ?").run(key);
    return null;
  }
  return { value: JSON.parse(row.value) as T, createdAt: row.created_at };
}

export function cacheSet(key: string, value: unknown, ttlSeconds: number): void {
  const now = Date.now();
  getDb()
    .prepare("INSERT OR REPLACE INTO cache (key, value, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(key, JSON.stringify(value), now, now + ttlSeconds * 1000);
}

export function cachePurgeExpired(): number {
  const r = getDb().prepare("DELETE FROM cache WHERE expires_at < ?").run(Date.now());
  return Number(r.changes);
}

/** Garante que N chamadas simultâneas idênticas gerem UMA requisição externa. */
export async function coalesce<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const p = fn().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function defaultTtl(): number {
  const n = Number(process.env.CACHE_TTL_SECONDS);
  return Number.isFinite(n) && n > 0 ? n : 900;
}
