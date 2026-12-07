import "server-only";
import { getDb, today } from "./db";

/**
 * Controle de custos e limites:
 * - Token bucket em memória por fonte (taxa de requisições).
 * - Orçamento diário persistente (SQLite) por fonte.
 * - Backoff após 429 (pausa a fonte até o horário indicado).
 */

interface Bucket {
  tokens: number;
  capacity: number;
  refillPerSec: number;
  last: number;
  pausedUntil: number;
}

const buckets = new Map<string, Bucket>();

export function configureBucket(source: string, capacity: number, refillPerSec: number) {
  if (!buckets.has(source)) {
    buckets.set(source, { tokens: capacity, capacity, refillPerSec, last: Date.now(), pausedUntil: 0 });
  }
}

/** Aguarda até haver token (até maxWaitMs). Retorna false se não for possível. */
export async function acquire(source: string, maxWaitMs = 4000): Promise<boolean> {
  const b = buckets.get(source);
  if (!b) return true;
  const start = Date.now();
  for (;;) {
    const now = Date.now();
    if (b.pausedUntil > now) {
      if (b.pausedUntil - now > maxWaitMs - (now - start)) return false;
      await sleep(b.pausedUntil - now);
      continue;
    }
    b.tokens = Math.min(b.capacity, b.tokens + ((now - b.last) / 1000) * b.refillPerSec);
    b.last = now;
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return true;
    }
    const wait = ((1 - b.tokens) / b.refillPerSec) * 1000;
    if (now - start + wait > maxWaitMs) return false;
    await sleep(wait);
  }
}

export function pauseSource(source: string, ms: number) {
  const b = buckets.get(source);
  if (b) b.pausedUntil = Math.max(b.pausedUntil, Date.now() + ms);
}

export function dailyBudget(source: string): number {
  const n = Number(process.env[`DAILY_BUDGET_${source.toUpperCase()}`]);
  return Number.isFinite(n) && n > 0 ? n : 2000;
}

export function usageToday(source: string): { requests: number; cacheHits: number; errors: number } {
  const r = getDb()
    .prepare("SELECT requests, cache_hits, errors FROM usage WHERE source = ? AND day = ?")
    .get(source, today()) as { requests: number; cache_hits: number; errors: number } | undefined;
  return { requests: r?.requests ?? 0, cacheHits: r?.cache_hits ?? 0, errors: r?.errors ?? 0 };
}

export function withinBudget(source: string): boolean {
  return usageToday(source).requests < dailyBudget(source);
}

export function recordUsage(source: string, kind: "requests" | "cache_hits" | "errors", n = 1) {
  getDb()
    .prepare(
      `INSERT INTO usage (source, day, ${kind}) VALUES (?, ?, ?)
       ON CONFLICT(source, day) DO UPDATE SET ${kind} = ${kind} + excluded.${kind}`,
    )
    .run(source, today(), n);
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
