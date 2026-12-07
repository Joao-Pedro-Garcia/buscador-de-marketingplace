import "server-only";
import { listAdapters } from "@/lib/adapters/registry";
import { getDb } from "./db";
import { dailyBudget, usageToday } from "./limits";

export interface SourceStatusDTO {
  id: string;
  label: string;
  configured: boolean;
  missing: string[];
  howTo: string;
  coverage: string;
  unavailableFields: string[];
  nativeSorts: string[];
  usage: { requests: number; cacheHits: number; errors: number; budget: number };
  lastOkAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  lastDurationMs: number | null;
  mode: string | null;
}

export function getSourcesStatus(): SourceStatusDTO[] {
  const db = getDb();
  return listAdapters().map((a) => {
    const cfg = a.config();
    const st = db.prepare("SELECT * FROM source_status WHERE source = ?").get(a.id) as
      | { last_ok_at: number | null; last_error_at: number | null; last_error: string | null; last_duration_ms: number | null }
      | undefined;
    const lastMode = db
      .prepare("SELECT limitations FROM searches WHERE source = ? AND state = 'ok' ORDER BY id DESC LIMIT 1")
      .get(a.id) as { limitations: string } | undefined;
    const u = usageToday(a.id);
    return {
      id: a.id,
      label: a.label,
      configured: cfg.configured,
      missing: cfg.missing,
      howTo: cfg.howTo,
      coverage: a.capabilities.coverage,
      unavailableFields: a.capabilities.unavailableFields,
      nativeSorts: a.capabilities.nativeSorts,
      usage: { ...u, budget: dailyBudget(a.id) },
      lastOkAt: st?.last_ok_at ? new Date(st.last_ok_at).toISOString() : null,
      lastErrorAt: st?.last_error_at ? new Date(st.last_error_at).toISOString() : null,
      lastError: st?.last_error ?? null,
      lastDurationMs: st?.last_duration_ms ?? null,
      mode: lastMode && JSON.parse(lastMode.limitations).some((l: { code: string }) => l.code === "ml_catalog_mode") ? "catalog" : null,
    };
  });
}
