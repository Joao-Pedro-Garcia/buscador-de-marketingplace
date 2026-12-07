"use client";
import { useState } from "react";
import type { SourceId } from "@/lib/core/types";
import { SOURCE_LABEL } from "@/lib/core/types";
import type { SourceRun } from "@/lib/client/useSearch";
import { fmtNum, fmtRelative } from "@/lib/client/format";
import { MarketDot } from "./Badges";
import { IconChevron, IconInfo } from "./icons";

const STATE_TEXT: Record<string, string> = {
  loading: "Pesquisando…",
  ok: "Conectado",
  error: "Indisponível",
  not_configured: "Não configurado",
  budget_exceeded: "Orçamento diário esgotado",
  rate_limited: "Limite de requisições",
  idle: "—",
};

/** Mostra, por marketplace: estado, resultados reais recebidos, total declarado, cache, última atualização e limitações. */
export function SourceStatusBar({ sources }: { sources: Partial<Record<SourceId, SourceRun>> }) {
  const [open, setOpen] = useState<SourceId | null>(null);
  const entries = Object.entries(sources) as [SourceId, SourceRun][];
  if (!entries.length) return null;
  const current = open ? sources[open] : null;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {entries.map(([id, r]) => {
          const last = r.last;
          const ok = r.state === "ok";
          const loading = r.state === "loading";
          return (
            <button
              key={id}
              onClick={() => setOpen(open === id ? null : id)}
              aria-expanded={open === id}
              className={`flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left transition ${open === id ? "border-lime/50" : "border-line hover:border-card-2"}`}
            >
              <MarketDot source={id} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{id === "demo" ? "Demonstração" : SOURCE_LABEL[id]}</span>
                  <span
                    className={`flex items-center gap-1.5 text-[11px] ${ok ? "text-lime" : loading ? "text-fg/80" : r.state === "not_configured" ? "text-muted" : "text-warn"}`}
                  >
                    {loading && <span className="size-2 animate-ping rounded-full bg-lime" />}
                    {STATE_TEXT[r.state]}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted">
                  {loading && !last ? (
                    <span className="skeleton h-2.5 w-24 rounded" />
                  ) : ok || r.received > 0 ? (
                    <>
                      <span className="text-fg tabular">{fmtNum(r.received)} {id === "demo" ? "resultados FICTÍCIOS" : "resultados reais"}</span>
                      {last?.totalAvailable !== null && last?.totalAvailable !== undefined && <span>de {fmtNum(last.totalAvailable)}</span>}
                      {last?.cached && <span className="rounded bg-white/5 px-1">cache</span>}
                    </>
                  ) : (
                    <span className="truncate">{last?.error?.message ?? ""}</span>
                  )}
                </div>
              </div>
              <IconChevron size={14} className={`text-muted transition ${open === id ? "rotate-180" : ""}`} />
            </button>
          );
        })}
      </div>
      {open && current && (
        <div className="animate-fade-up rounded-xl border border-line bg-bg-2 p-3 text-xs">
          <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-muted">
            <span>Atualizado: <b className="text-fg/90">{fmtRelative(current.last?.fetchedAt)}</b></span>
            {current.last?.durationMs != null && <span>Tempo: <b className="text-fg/90">{current.last.durationMs} ms</b></span>}
            {current.last?.mode && <span>Modo: <b className="font-mono text-fg/90">{current.last.mode}</b></span>}
            <span>Páginas carregadas: <b className="text-fg/90">{current.pages.length}</b></span>
          </div>
          {current.last?.error && <p className="mb-2 text-warn">{current.last.error.message}</p>}
          {current.last?.limitations?.length ? (
            <ul className="space-y-1">
              {current.last.limitations.map((l) => (
                <li key={l.code} className="flex gap-2 text-fg/80">
                  <IconInfo size={13} className="mt-0.5 shrink-0 text-muted" />
                  {l.message}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted">Nenhuma limitação reportada.</p>
          )}
        </div>
      )}
    </div>
  );
}
