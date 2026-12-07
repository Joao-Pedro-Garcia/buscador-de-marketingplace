"use client";
import { useState } from "react";
import { Header } from "@/components/Header";
import { MarketDot } from "@/components/Badges";
import { IconRefresh } from "@/components/icons";
import { useSourcesStatus } from "@/lib/client/useStatus";
import { fmtNum, fmtRelative } from "@/lib/client/format";
import type { SourceId } from "@/lib/core/types";

export function StatusView() {
  const [k, setK] = useState(0);
  const status = useSourcesStatus(k);
  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl px-4 py-6">
        <div className="mb-5 flex items-end justify-between">
          <div>
            <h1 className="text-xl font-semibold">Integrações</h1>
            <p className="text-sm text-muted">Estado de cada fonte, consumo do dia e limitações conhecidas.</p>
          </div>
          <button onClick={() => setK((x) => x + 1)} className="inline-flex items-center gap-1.5 rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-line hover:text-lime">
            <IconRefresh size={14} /> Atualizar
          </button>
        </div>
        <div className="space-y-4">
          {status === null && [0, 1, 2].map((i) => <div key={i} className="skeleton h-40 rounded-2xl" />)}
          {status?.map((s) => {
            const state = !s.configured
              ? { t: "Não configurado", c: "text-muted bg-white/5" }
              : s.lastErrorAt && (!s.lastOkAt || s.lastErrorAt > s.lastOkAt)
                ? { t: "Indisponível", c: "text-warn bg-warn/10" }
                : s.lastOkAt
                  ? { t: "Conectado", c: "text-lime bg-lime/10" }
                  : { t: "Configurado · não testado", c: "text-sky-300 bg-sky-400/10" };
            const pct = Math.min(100, (s.usage.requests / s.usage.budget) * 100);
            return (
              <section key={s.id} className="rounded-2xl border border-line bg-card p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <MarketDot source={s.id as SourceId} />
                  <h2 className="text-base font-semibold">{s.label}</h2>
                  <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${state.c}`}>{state.t}</span>
                  {s.mode === "catalog" && <span className="rounded-md bg-warn/10 px-2 py-0.5 text-xs text-warn">modo catálogo</span>}
                </div>
                <p className="mt-2 text-sm text-fg/80">{s.coverage}</p>
                {!s.configured && (
                  <div className="mt-3 rounded-xl border border-warn/30 bg-warn/5 p-3 text-sm">
                    <p className="font-medium text-warn">O que falta</p>
                    <p className="mt-1 text-fg/80">{s.howTo}</p>
                    {s.missing.length > 0 && (
                      <p className="mt-1 text-xs text-muted">
                        Variáveis de ambiente (servidor): {s.missing.map((m) => <code key={m} className="mr-1 rounded bg-bg px-1 font-mono text-fg/90">{m}</code>)}
                      </p>
                    )}
                  </div>
                )}
                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <Stat label="Última resposta OK" value={fmtRelative(s.lastOkAt)} />
                  <Stat label="Último erro" value={s.lastErrorAt ? fmtRelative(s.lastErrorAt) : "—"} />
                  <Stat label="Latência" value={s.lastDurationMs !== null ? `${s.lastDurationMs} ms` : "—"} />
                  <Stat label="Cache hoje" value={fmtNum(s.usage.cacheHits)} />
                </dl>
                <div className="mt-4">
                  <div className="flex justify-between text-xs text-muted">
                    <span>Requisições hoje: {fmtNum(s.usage.requests)} / {fmtNum(s.usage.budget)}</span>
                    <span>{fmtNum(s.usage.errors)} erros</span>
                  </div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-bg">
                    <div className={`h-full rounded-full ${pct > 85 ? "bg-warn" : "bg-lime"}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
                {s.lastError && <p className="mt-3 text-xs text-warn">Último erro: {s.lastError}</p>}
                {s.unavailableFields.length > 0 && (
                  <p className="mt-3 text-xs text-muted">
                    <span className="text-fg/70">Dados que esta API não fornece:</span> {s.unavailableFields.join(", ")}.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      </main>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-bg-2 p-3">
      <dt className="text-[11px] text-muted">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  );
}
