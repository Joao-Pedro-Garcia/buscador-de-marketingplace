"use client";
import Link from "next/link";
import { useState } from "react";
import { Header } from "@/components/Header";
import { MarketBadge } from "@/components/Badges";
import { SafeImage } from "@/components/SafeImage";
import { PriceChart, type PricePoint } from "@/components/PriceChart";
import { IconExternal, IconRefresh, IconX } from "@/components/icons";
import { K, useStore, type Observed, type PriceAlert, type SavedComparison, type SavedOffer, type SearchHistoryEntry } from "@/lib/client/store";
import { loadHistory } from "@/lib/client/history";
import { fmtBRL, fmtRelative } from "@/lib/client/format";
import type { Offer } from "@/lib/core/types";

const NO_SAVED: SavedOffer[] = [];
const NO_ALERTS: PriceAlert[] = [];
const NO_CMP: SavedComparison[] = [];
const NO_HIST: SearchHistoryEntry[] = [];
const NO_OBS: Observed = {};
const NO_OFFERS: Offer[] = [];

const TABS = ["Favoritos", "Lista de desejos", "Alertas", "Comparações", "Vistos recentemente", "Pesquisas"] as const;
type Tab = (typeof TABS)[number];

export function MineView() {
  const [tab, setTab] = useState<Tab>("Favoritos");
  const [favs, setFavs] = useStore<SavedOffer[]>(K.favorites, NO_SAVED);
  const [wish, setWish] = useStore<SavedOffer[]>(K.wishlist, NO_SAVED);
  const [viewed, setViewed] = useStore<SavedOffer[]>(K.viewed, NO_SAVED);
  const [alerts, setAlerts] = useStore<PriceAlert[]>(K.alerts, NO_ALERTS);
  const [cmps, setCmps] = useStore<SavedComparison[]>(K.comparisons, NO_CMP);
  const [, setCmp] = useStore<Offer[]>(K.compare, NO_OFFERS);
  const [history, setHistory] = useStore<SearchHistoryEntry[]>(K.history, NO_HIST);
  const [obs] = useStore<Observed>(K.observed, NO_OBS);
  const [hist, setHist] = useState<Record<string, PricePoint[]>>({});
  const [checking, setChecking] = useState(false);

  const count: Record<Tab, number> = {
    Favoritos: favs.length,
    "Lista de desejos": wish.length,
    Alertas: alerts.length,
    Comparações: cmps.length,
    "Vistos recentemente": viewed.length,
    Pesquisas: history.length,
  };

  async function showHistory(keys: string[]) {
    const h = await loadHistory(keys, obs);
    setHist((p) => ({ ...p, ...h }));
  }

  /** Verifica alertas com o último preço observado pelo servidor (sem nova consulta paga às APIs). */
  async function checkAlerts() {
    setChecking(true);
    const h = await loadHistory(alerts.map((a) => a.key), obs);
    const now = new Date().toISOString();
    setAlerts((l) =>
      l.map((a) => {
        const pts = h[a.key] ?? [];
        const last = pts[pts.length - 1];
        if (!last) return a;
        return { ...a, lastPrice: last.price, lastCheckedAt: now, triggeredAt: last.price <= a.targetPrice ? a.triggeredAt ?? now : null };
      }),
    );
    setChecking(false);
  }

  const offerList = (list: SavedOffer[], remove: (k: string) => void) =>
    list.length ? (
      <ul className="grid gap-3 md:grid-cols-2">
        {list.map(({ offer: o, savedAt }) => (
          <li key={o.key} className="rounded-xl border border-line bg-card p-3">
            <div className="flex gap-3">
              <SafeImage src={o.imageUrl} alt="" className="size-16 shrink-0 rounded-lg" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 text-sm">{o.title}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <MarketBadge source={o.source} />
                  <span className="font-semibold tabular">{fmtBRL(o.price)}</span>
                  <span className="text-[11px] text-muted">salvo {fmtRelative(savedAt)} · preço de {fmtRelative(o.fetchedAt)}</span>
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <button onClick={() => remove(o.key)} aria-label="Remover" className="text-muted hover:text-danger"><IconX size={15} /></button>
                <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" aria-label="Abrir anúncio" className="text-muted hover:text-lime"><IconExternal size={15} /></a>
              </div>
            </div>
            <div className="mt-2 flex gap-3 text-xs">
              <button className="text-lime" onClick={() => showHistory([o.key])}>Histórico de preços</button>
              <button className="text-muted hover:text-fg" onClick={() => setCmp((l) => (l.some((x) => x.key === o.key) || l.length >= 4 ? l : [...l, o]))}>Adicionar à comparação</button>
              <Link className="text-muted hover:text-fg" href={`/buscar?q=${encodeURIComponent(o.title.slice(0, 60))}`}>Pesquisar de novo</Link>
            </div>
            {hist[o.key] && <div className="mt-3"><PriceChart points={hist[o.key]} height={90} /></div>}
          </li>
        ))}
      </ul>
    ) : (
      <Empty />
    );

  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <h1 className="mb-1 text-xl font-semibold">Meus itens</h1>
        <p className="mb-4 text-sm text-muted">Guardados somente neste navegador (sem cadastro).</p>
        <div className="-mx-4 mb-5 flex gap-1 overflow-x-auto px-4" role="tablist">
          {TABS.map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`shrink-0 rounded-lg px-3 py-2 text-sm ${tab === t ? "bg-card text-fg ring-1 ring-lime/40" : "text-muted hover:text-fg"}`}>
              {t} <span className="text-[11px] text-muted tabular">{count[t]}</span>
            </button>
          ))}
        </div>

        {tab === "Favoritos" && offerList(favs, (k) => setFavs((l) => l.filter((x) => x.offer.key !== k)))}
        {tab === "Lista de desejos" && offerList(wish, (k) => setWish((l) => l.filter((x) => x.offer.key !== k)))}
        {tab === "Vistos recentemente" && offerList(viewed, (k) => setViewed((l) => l.filter((x) => x.offer.key !== k)))}

        {tab === "Alertas" &&
          (alerts.length ? (
            <>
              <button onClick={checkAlerts} disabled={checking} className="mb-3 inline-flex items-center gap-1.5 rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-line hover:text-lime disabled:opacity-50">
                <IconRefresh size={14} /> {checking ? "Verificando…" : "Verificar agora"}
              </button>
              <p className="mb-3 text-[11px] text-muted">Usa o último preço registrado no servidor. Para preço ao vivo, pesquise o produto novamente.</p>
              <ul className="space-y-2">
                {alerts.map((a) => (
                  <li key={a.key} className={`flex items-center gap-3 rounded-xl border p-3 ${a.triggeredAt ? "border-lime/50 bg-lime/5" : "border-line bg-card"}`}>
                    <SafeImage src={a.offer.imageUrl} alt="" className="size-12 shrink-0 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{a.offer.title}</p>
                      <p className="text-xs text-muted">
                        Alvo <b className="text-fg">{fmtBRL(a.targetPrice)}</b> · último {fmtBRL(a.lastPrice)} ({fmtRelative(a.lastCheckedAt)})
                        {a.triggeredAt && <b className="ml-2 text-lime">ATINGIDO</b>}
                      </p>
                    </div>
                    <a href={a.offer.url} target="_blank" rel="noopener noreferrer nofollow" className="text-muted hover:text-lime"><IconExternal size={15} /></a>
                    <button onClick={() => setAlerts((l) => l.filter((x) => x.key !== a.key))} aria-label="Remover alerta" className="text-muted hover:text-danger"><IconX size={15} /></button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <Empty text="Crie alertas no painel de detalhes de uma oferta." />
          ))}

        {tab === "Comparações" &&
          (cmps.length ? (
            <ul className="space-y-2">
              {cmps.map((c) => (
                <li key={c.id} className="flex items-center gap-3 rounded-xl border border-line bg-card p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{c.name}</p>
                    <p className="truncate text-xs text-muted">{c.offers.map((o) => o.title.slice(0, 30)).join(" · ")}</p>
                  </div>
                  <Link href="/comparar" onClick={() => setCmp(c.offers.slice(0, 4))} className="rounded-lg bg-card-2 px-3 py-1.5 text-xs hover:text-lime">Abrir</Link>
                  <button onClick={() => setCmps((l) => l.filter((x) => x.id !== c.id))} aria-label="Excluir" className="text-muted hover:text-danger"><IconX size={15} /></button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty />
          ))}

        {tab === "Pesquisas" &&
          (history.length ? (
            <>
              <ul className="divide-y divide-line/60 rounded-xl border border-line bg-card">
                {history.map((h) => (
                  <li key={h.query + h.at} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                    <Link href={`/buscar?q=${encodeURIComponent(h.query)}`} className="flex-1 truncate hover:text-lime">{h.query}</Link>
                    {h.counts && (
                      <span className="hidden text-[11px] text-muted sm:inline">
                        {Object.entries(h.counts).map(([k, v]) => `${k === "mercadolivre" ? "ML" : k === "aliexpress" ? "Ali" : k}: ${v}`).join(" · ")}
                      </span>
                    )}
                    <span className="text-[11px] text-muted">{fmtRelative(h.at)}</span>
                  </li>
                ))}
              </ul>
              <button onClick={() => setHistory([])} className="mt-3 text-xs text-muted underline hover:text-danger">Limpar histórico</button>
            </>
          ) : (
            <Empty />
          ))}
      </main>
    </>
  );
}

function Empty({ text = "Nada por aqui ainda." }: { text?: string }) {
  return <p className="rounded-xl border border-dashed border-line p-10 text-center text-sm text-muted">{text}</p>;
}
