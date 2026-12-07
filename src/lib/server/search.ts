import "server-only";
import type { Offer, SearchEvent, SourceId, SourceMeta } from "@/lib/core/types";
import { getAdapter } from "@/lib/adapters/registry";
import type { AdapterSearchResult, AdapterSort } from "@/lib/adapters/types";
import { cacheGet, cacheSet, coalesce, defaultTtl } from "./cache";
import { getDb } from "./db";
import { SourceError } from "./http";
import { pauseSource, recordUsage, withinBudget } from "./limits";

export interface SearchRequest {
  query: string;
  sources: SourceId[];
  page: number;
  sort: AdapterSort;
  refresh: boolean;
}

function baseMeta(source: SourceId, page: number): SourceMeta {
  return {
    source,
    state: "idle",
    totalAvailable: null,
    returned: 0,
    page,
    hasMore: false,
    cached: false,
    fetchedAt: null,
    durationMs: null,
    mode: null,
    limitations: [],
    error: null,
  };
}

export async function searchOne(source: SourceId, req: SearchRequest): Promise<{ meta: SourceMeta; offers: Offer[] }> {
  const meta = baseMeta(source, req.page);
  const adapter = getAdapter(source);
  const t0 = Date.now();
  if (!adapter) {
    meta.state = "error";
    meta.error = { code: "unknown_source", message: "Fonte desconhecida" };
    return { meta, offers: [] };
  }
  const cfg = adapter.config();
  if (!cfg.configured) {
    meta.state = "not_configured";
    meta.error = { code: "not_configured", message: `Integração não configurada. Faltando: ${cfg.missing.join(", ")}` };
    meta.limitations.push({ code: "not_configured", message: cfg.howTo });
    return { meta, offers: [] };
  }

  const key = `search:${source}:${req.sort}:${req.page}:${req.query.trim().toLowerCase()}`;
  if (!req.refresh) {
    const hit = cacheGet<AdapterSearchResult & { fetchedAt: string }>(key);
    if (hit) {
      recordUsage(source, "cache_hits");
      Object.assign(meta, {
        state: "ok",
        cached: true,
        returned: hit.value.offers.length,
        totalAvailable: hit.value.totalAvailable,
        hasMore: hit.value.hasMore,
        mode: hit.value.mode,
        limitations: hit.value.limitations,
        fetchedAt: hit.value.fetchedAt,
        durationMs: Date.now() - t0,
      });
      logSearch(req, meta);
      return { meta, offers: hit.value.offers };
    }
  }

  if (!withinBudget(source)) {
    meta.state = "budget_exceeded";
    meta.error = { code: "budget_exceeded", message: "Orçamento diário de requisições desta fonte esgotado (ajuste DAILY_BUDGET_*)." };
    return { meta, offers: [] };
  }

  try {
    const res = await coalesce(key, () =>
      adapter.search({ query: req.query, page: req.page, pageSize: adapter.capabilities.maxPageSize, sort: req.sort }),
    );
    const fetchedAt = new Date().toISOString();
    cacheSet(key, { ...res, fetchedAt }, defaultTtl());
    recordSnapshots(res.offers);
    Object.assign(meta, {
      state: "ok",
      returned: res.offers.length,
      totalAvailable: res.totalAvailable,
      hasMore: res.hasMore,
      mode: res.mode,
      limitations: res.limitations,
      fetchedAt,
      durationMs: Date.now() - t0,
    });
    setStatus(source, true, null, meta.durationMs);
    logSearch(req, meta);
    return { meta, offers: res.offers };
  } catch (e) {
    const err = e instanceof SourceError ? e : new SourceError("upstream", (e as Error)?.message ?? "Erro desconhecido");
    recordUsage(source, "errors");
    if (err.code === "rate_limited" && err.retryAfterMs) pauseSource(source, err.retryAfterMs);
    meta.state = err.code === "rate_limited" ? "rate_limited" : err.code === "not_configured" ? "not_configured" : "error";
    meta.error = { code: err.code, message: friendly(err) };
    meta.durationMs = Date.now() - t0;
    setStatus(source, false, meta.error.message, meta.durationMs);
    logSearch(req, meta);
    return { meta, offers: [] };
  }
}

function friendly(e: SourceError): string {
  switch (e.code) {
    case "auth":
      return `Credencial recusada pela plataforma. Verifique as chaves. (${e.message})`;
    case "forbidden":
      return `A plataforma negou acesso a este recurso. (${e.message})`;
    case "rate_limited":
      return "Limite de requisições atingido. Tente novamente em instantes.";
    case "timeout":
      return "A plataforma demorou demais para responder.";
    case "network":
      return "Não foi possível conectar à plataforma (rede).";
    default:
      return e.message;
  }
}

/** Busca paralela: emite eventos à medida que cada fonte responde (carregamento progressivo). */
export async function* searchAll(req: SearchRequest): AsyncGenerator<SearchEvent> {
  const t0 = Date.now();
  yield { type: "start", query: req.query, sources: req.sources, page: req.page };
  for (const s of req.sources) yield { type: "source_loading", source: s };
  const pending = new Map<SourceId, Promise<{ source: SourceId; r: Awaited<ReturnType<typeof searchOne>> }>>();
  for (const s of req.sources) pending.set(s, searchOne(s, req).then((r) => ({ source: s, r })));
  while (pending.size) {
    const { source, r } = await Promise.race(pending.values());
    pending.delete(source);
    yield { type: "source_result", meta: r.meta, offers: r.offers };
  }
  yield { type: "done", elapsedMs: Date.now() - t0 };
}

// ------------------------------------------------------------------ persistência

/** Grava histórico de preços: novo ponto quando o preço muda ou a cada 6 h. */
export function recordSnapshots(offers: Offer[]) {
  const db = getDb();
  const last = db.prepare("SELECT price, observed_at FROM price_snapshots WHERE offer_key = ? ORDER BY observed_at DESC LIMIT 1");
  const ins = db.prepare(
    "INSERT INTO price_snapshots (offer_key, source, title, price, total_price, url, observed_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  );
  const now = Date.now();
  db.exec("BEGIN");
  try {
    for (const o of offers) {
      if (o.demo) continue; // nunca registrar dados fictícios no histórico
      const prev = last.get(o.key) as { price: number; observed_at: number } | undefined;
      if (prev && prev.price === o.price && now - prev.observed_at < 6 * 3600_000) continue;
      ins.run(o.key, o.source, o.title, o.price, o.totalPrice, o.url, now);
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function priceHistory(keys: string[]) {
  const db = getDb();
  const q = db.prepare("SELECT price, total_price, observed_at FROM price_snapshots WHERE offer_key = ? ORDER BY observed_at ASC LIMIT 500");
  const out: Record<string, { price: number; totalPrice: number | null; at: string }[]> = {};
  for (const k of keys) {
    out[k] = (q.all(k) as { price: number; total_price: number | null; observed_at: number }[]).map((r) => ({
      price: r.price,
      totalPrice: r.total_price,
      at: new Date(r.observed_at).toISOString(),
    }));
  }
  return out;
}

function setStatus(source: string, ok: boolean, err: string | null, dur: number | null) {
  const now = Date.now();
  getDb()
    .prepare(
      `INSERT INTO source_status (source, last_ok_at, last_error_at, last_error, last_duration_ms) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(source) DO UPDATE SET
         last_ok_at = COALESCE(excluded.last_ok_at, last_ok_at),
         last_error_at = COALESCE(excluded.last_error_at, last_error_at),
         last_error = CASE WHEN excluded.last_error_at IS NOT NULL THEN excluded.last_error ELSE last_error END,
         last_duration_ms = excluded.last_duration_ms`,
    )
    .run(source, ok ? now : null, ok ? null : now, err, dur);
}

function logSearch(req: SearchRequest, m: SourceMeta) {
  getDb()
    .prepare(
      "INSERT INTO searches (query, source, page, returned, total_available, state, cached, duration_ms, limitations, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .run(req.query, m.source, req.page, m.returned, m.totalAvailable, m.state, m.cached ? 1 : 0, m.durationMs, JSON.stringify(m.limitations), Date.now());
}
