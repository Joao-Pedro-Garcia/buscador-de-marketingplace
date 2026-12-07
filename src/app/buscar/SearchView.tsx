"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Header } from "@/components/Header";
import { SearchBar } from "@/components/SearchBar";
import { SourceStatusBar } from "@/components/SourceStatusBar";
import { FiltersPanel } from "@/components/FiltersPanel";
import { OfferCard, OfferSkeleton } from "@/components/OfferCard";
import { OfferDetails } from "@/components/OfferDetails";
import { MarketBadge } from "@/components/Badges";
import { IconBell, IconFilter, IconLayers, IconRefresh, IconScale, IconX } from "@/components/icons";
import { applyFilters, buildGroups, DEFAULT_FILTERS, effectivePrice, enrich, SORT_LABEL, sortOffers, activeFilterCount, type Filters, type SortMode } from "@/lib/core/engine";
import type { EnrichedOffer, Offer, SourceId } from "@/lib/core/types";
import { useSearch } from "@/lib/client/useSearch";
import { useSourcesStatus } from "@/lib/client/useStatus";
import { K, observe, pushHistory, pushViewed, stripOffer, toggleIn, useStore, type Observed, type PriceAlert, type SavedOffer, type SearchHistoryEntry } from "@/lib/client/store";
import { fmtBRL } from "@/lib/client/format";

const NO_SAVED: SavedOffer[] = [];
const NO_OFFERS: Offer[] = [];
const NO_HIST: SearchHistoryEntry[] = [];
const NO_ALERTS: PriceAlert[] = [];
const NO_OBS: Observed = {};
const NO_SRC: SourceId[] = [];
const CHUNK = 24;

export function SearchView() {
  const params = useSearchParams();
  const q = (params.get("q") ?? "").trim();
  const status = useSourcesStatus();
  const [selected] = useStore<SourceId[]>(K.sources, NO_SRC);
  const { state, search, loadMore, canLoadMore } = useSearch();
  const [sort, setSort] = useState<SortMode>("price_asc");
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [grouped, setGrouped] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [visible, setVisible] = useState(CHUNK);
  const [detail, setDetail] = useState<EnrichedOffer | null>(null);

  const [favs, setFavs] = useStore<SavedOffer[]>(K.favorites, NO_SAVED);
  const [wish, setWish] = useStore<SavedOffer[]>(K.wishlist, NO_SAVED);
  const [cmp, setCmp] = useStore<Offer[]>(K.compare, NO_OFFERS);
  const [, setHistory] = useStore<SearchHistoryEntry[]>(K.history, NO_HIST);
  const [, setViewed] = useStore<SavedOffer[]>(K.viewed, NO_SAVED);
  const [alerts, setAlerts] = useStore<PriceAlert[]>(K.alerts, NO_ALERTS);
  const [, setObs] = useStore<Observed>(K.observed, NO_OBS);

  const available = useMemo(() => (status ?? []).map((s) => s.id as SourceId), [status]);
  const sources = useMemo(() => {
    const sel = selected.filter((s) => available.includes(s));
    return sel.length ? sel : available;
  }, [selected, available]);

  // dispara a pesquisa
  const lastRun = useRef("");
  useEffect(() => {
    if (!q || q.length < 2 || !sources.length) return;
    const sig = q + "|" + sources.join(",");
    if (lastRun.current === sig) return;
    lastRun.current = sig;
    setVisible(CHUNK);
    setFilters(DEFAULT_FILTERS);
    search(q, sources);
  }, [q, sources, search]);

  // pós-processamento ao concluir: histórico, observações e alertas
  useEffect(() => {
    if (state.running || !state.query) return;
    const counts: Partial<Record<SourceId, number>> = {};
    for (const [id, r] of Object.entries(state.sources)) counts[id as SourceId] = r?.received ?? 0;
    setHistory((h) => pushHistory(h, { query: state.query, at: new Date().toISOString(), counts }));
    if (!state.offers.length) return;
    setObs((o) => observe(o, state.offers));
    const byKey = new Map(state.offers.map((o) => [o.key, o]));
    if (alerts.some((a) => byKey.has(a.key))) {
      const now = new Date().toISOString();
      setAlerts((list) =>
        list.map((a) => {
          const o = byKey.get(a.key);
          if (!o) return a;
          return { ...a, lastPrice: o.price, lastCheckedAt: now, offer: stripOffer(o), triggeredAt: o.price <= a.targetPrice ? a.triggeredAt ?? now : null };
        }),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.running]);

  const enriched = useMemo(() => enrich(state.offers), [state.offers]);
  const filtered = useMemo(() => applyFilters(enriched, filters), [enriched, filters]);
  const sorted = useMemo(() => sortOffers(filtered, sort), [filtered, sort]);
  const groups = useMemo(() => buildGroups(sorted), [sorted]);
  const groupSize = useMemo(() => new Map(groups.map((g) => [g.groupId, g.offers.length])), [groups]);
  const list = useMemo(() => {
    if (!grouped) return sorted;
    const seen = new Set<string>();
    return sorted.filter((o) => (seen.has(o.groupId) ? false : (seen.add(o.groupId), true)));
  }, [sorted, grouped]);

  const cheapestKey = useMemo(() => [...filtered].sort((a, b) => effectivePrice(a) - effectivePrice(b))[0]?.key, [filtered]);
  const bestValueKey = useMemo(() => [...filtered].filter((o) => o.value !== null).sort((a, b) => b.value! - a.value!)[0]?.key, [filtered]);
  const countries = useMemo(() => [...new Set(enriched.map((o) => o.shipping.originCountry).filter((c): c is string => !!c))].sort(), [enriched]);
  const presentSources = useMemo(() => [...new Set(enriched.map((o) => o.source))], [enriched]);
  const triggered = alerts.filter((a) => a.triggeredAt && state.offers.some((o) => o.key === a.key));

  const favSet = useMemo(() => new Set(favs.map((f) => f.offer.key)), [favs]);
  const wishSet = useMemo(() => new Set(wish.map((f) => f.offer.key)), [wish]);
  const cmpSet = useMemo(() => new Set(cmp.map((c) => c.key)), [cmp]);

  const actions = useCallback(
    (o: EnrichedOffer) => ({
      isFav: favSet.has(o.key),
      isWish: wishSet.has(o.key),
      inCompare: cmpSet.has(o.key),
      compareFull: cmp.length >= 4,
      onFav: () => setFavs((l) => toggleIn(l, o)),
      onWish: () => setWish((l) => toggleIn(l, o)),
      onCompare: () => setCmp((l) => (l.some((x) => x.key === o.key) ? l.filter((x) => x.key !== o.key) : l.length >= 4 ? l : [...l, stripOffer(o)])),
      onOpen: () => {
        setDetail(o);
        setViewed((l) => pushViewed(l, o));
      },
      onVisit: () => setViewed((l) => pushViewed(l, o)),
    }),
    [favSet, wishSet, cmpSet, cmp.length, setFavs, setWish, setCmp, setViewed],
  );

  // carregamento progressivo ao rolar
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => {
      if (es[0].isIntersecting) setVisible((v) => (v < list.length ? v + CHUNK : v));
    }, { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [list.length]);

  const anyLoading = Object.values(state.sources).some((r) => r?.state === "loading");
  const nFilters = activeFilterCount(filters);
  const totalReal = (Object.entries(state.sources) as [SourceId, { received: number } | undefined][]).reduce((a, [id, r]) => a + (id === "demo" ? 0 : r?.received ?? 0), 0);
  const totalDemo = state.sources.demo?.received ?? 0;

  return (
    <>
      <Header>
        <div className="hidden sm:block">
          <SearchBar initial={q} />
        </div>
      </Header>
      <main className="mx-auto max-w-7xl px-4 pb-32 pt-4">
        <div className="mb-4 sm:hidden">
          <SearchBar initial={q} />
        </div>

        {!q ? (
          <p className="py-20 text-center text-muted">Digite um produto para pesquisar.</p>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h1 className="text-lg font-semibold">
                  “{q}”
                </h1>
                <p className="text-xs text-muted">
                  {anyLoading ? "Consultando marketplaces em paralelo…" : `${totalReal} resultados reais recebidos${totalDemo ? ` (+${totalDemo} fictícios de demonstração)` : ""}${state.elapsedMs ? ` em ${(state.elapsedMs / 1000).toFixed(1)} s` : ""} · ${filtered.length} após filtros`}
                </p>
              </div>
              <button
                onClick={() => search(q, sources, true)}
                disabled={anyLoading}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-muted ring-1 ring-line hover:text-fg disabled:opacity-40"
                title="Ignorar cache e consultar novamente"
              >
                <IconRefresh size={13} /> Atualizar preços
              </button>
            </div>

            <SourceStatusBar sources={state.sources} />
            {state.error && <p className="mt-3 rounded-xl bg-danger/10 p-3 text-sm text-danger">{state.error}</p>}
            {status && !status.some((s) => s.configured) && (
              <div className="mt-3 rounded-xl border border-warn/30 bg-warn/5 p-3 text-sm text-fg/90">
                Nenhuma integração está configurada ainda, então não há resultados reais.{" "}
                <Link href="/status" className="text-lime underline">Ver o que falta</Link>.
              </div>
            )}
            {enriched.some((o) => o.demo) && (
              <div className="mt-3 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm font-medium text-warn">
                Modo demonstração ativo: ofertas marcadas como “DEMONSTRAÇÃO” são FICTÍCIAS e servem só para testar a interface.
              </div>
            )}
            {triggered.length > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-lime/40 bg-lime/10 p-3 text-sm">
                <IconBell size={16} className="mt-0.5 text-lime" />
                <div>
                  {triggered.map((a) => (
                    <p key={a.key}>
                      Preço-alvo atingido: <b>{a.offer.title.slice(0, 60)}</b> por <b className="text-lime">{fmtBRL(a.lastPrice)}</b> (alvo {fmtBRL(a.targetPrice)})
                    </p>
                  ))}
                </div>
              </div>
            )}

            <div className="sticky top-[57px] z-20 -mx-4 mt-4 flex items-center gap-2 border-b border-line/60 bg-bg/90 px-4 py-2 backdrop-blur md:top-[53px]">
              <button
                onClick={() => setShowFilters(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-card px-3 py-2 text-sm ring-1 ring-line lg:hidden"
              >
                <IconFilter size={15} /> Filtros {nFilters > 0 && <span className="rounded-full bg-lime px-1.5 text-[11px] font-bold text-bg">{nFilters}</span>}
              </button>
              <label className="flex min-w-0 items-center gap-2 text-sm">
                <span className="hidden text-muted sm:inline">Ordenar:</span>
                <select
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortMode)}
                  className="min-w-0 rounded-lg bg-card px-2.5 py-2 text-sm ring-1 ring-line outline-none focus:ring-lime/60"
                >
                  {(Object.keys(SORT_LABEL) as SortMode[]).map((k) => (
                    <option key={k} value={k}>
                      {SORT_LABEL[k]}
                    </option>
                  ))}
                </select>
              </label>
              <button
                onClick={() => setGrouped((g) => !g)}
                aria-pressed={grouped}
                title="Agrupar anúncios do mesmo produto"
                className={`ml-auto inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm ring-1 ${grouped ? "bg-lime/10 text-lime ring-lime/40" : "bg-card text-fg/80 ring-line"}`}
              >
                <IconLayers size={15} /> <span className="hidden sm:inline">Agrupar equivalentes</span>
              </button>
            </div>

            <div className="mt-4 flex gap-6">
              <aside className="sticky top-[120px] hidden h-[calc(100vh-140px)] w-72 shrink-0 overflow-hidden rounded-2xl border border-line bg-card lg:block">
                <FiltersPanel f={filters} set={setFilters} sources={presentSources.length ? presentSources : sources} countries={countries} />
              </aside>
              <div className="min-w-0 flex-1">
                {sort === "value" && (
                  <p className="mb-3 text-xs text-muted">
                    Custo-benefício (0–100) combina preço relativo (50%), confiabilidade (30%) e avaliação (20%) — só é calculado quando há dados de qualidade. Menor preço ≠ melhor compra.
                  </p>
                )}
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {list.slice(0, visible).map((o) => (
                    <div key={o.key} className={expanded === o.groupId ? "col-span-full" : ""}>
                      {expanded === o.groupId && grouped ? (
                        <GroupPanel offers={sorted.filter((x) => x.groupId === o.groupId)} onClose={() => setExpanded(null)} onOpen={(x) => actions(x).onOpen()} />
                      ) : (
                        <div className="relative h-full">
                          <OfferCard o={o} a={actions(o)} cheapest={o.key === cheapestKey} bestValue={o.key === bestValueKey && bestValueKey !== cheapestKey} groupSize={grouped ? groupSize.get(o.groupId) : undefined} />
                          {grouped && (groupSize.get(o.groupId) ?? 1) > 1 && (
                            <button onClick={() => setExpanded(o.groupId)} className="absolute inset-x-3 bottom-[52px] rounded-lg bg-bg/90 py-1 text-[11px] text-lime ring-1 ring-lime/30">
                              Ver {groupSize.get(o.groupId)} anúncios equivalentes
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                  {anyLoading && Array.from({ length: list.length ? 4 : 8 }).map((_, i) => <OfferSkeleton key={"s" + i} />)}
                </div>
                <div ref={sentinel} />
                {!anyLoading && list.length === 0 && totalReal + totalDemo > 0 && (
                  <div className="py-16 text-center">
                    <p className="text-muted">Nenhuma oferta atende aos filtros atuais.</p>
                    <button onClick={() => setFilters(DEFAULT_FILTERS)} className="mt-3 text-sm text-lime underline">Limpar todos os filtros</button>
                  </div>
                )}
                {!anyLoading && totalReal + totalDemo === 0 && Object.keys(state.sources).length > 0 && (
                  <p className="py-16 text-center text-muted">Nenhum resultado real foi retornado. Veja acima o estado de cada marketplace.</p>
                )}
                {visible >= list.length && canLoadMore && (
                  <div className="mt-6 text-center">
                    <button onClick={loadMore} disabled={anyLoading} className="rounded-xl bg-card px-6 py-3 text-sm ring-1 ring-line hover:ring-lime/50 disabled:opacity-50">
                      {anyLoading ? "Carregando…" : "Buscar mais resultados nos marketplaces"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </main>

      {showFilters && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Filtros">
          <button className="absolute inset-0 bg-black/60" onClick={() => setShowFilters(false)} aria-label="Fechar" />
          <div className="absolute inset-x-0 bottom-0 flex max-h-[88vh] animate-fade-up flex-col overflow-hidden rounded-t-3xl border-t border-line bg-card pb-[env(safe-area-inset-bottom)]">
            <FiltersPanel f={filters} set={setFilters} sources={presentSources.length ? presentSources : sources} countries={countries} onClose={() => setShowFilters(false)} />
            <div className="border-t border-line p-3">
              <button onClick={() => setShowFilters(false)} className="w-full rounded-xl bg-lime py-3 font-semibold text-bg">
                Ver {filtered.length} ofertas
              </button>
            </div>
          </div>
        </div>
      )}

      {cmp.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-bg-2/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3">
            <IconScale size={18} className="text-lime" />
            <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
              {cmp.map((c) => (
                <span key={c.key} className="inline-flex max-w-[180px] shrink-0 items-center gap-1 rounded-lg bg-card px-2 py-1 text-xs">
                  <span className="truncate">{c.title}</span>
                  <button onClick={() => setCmp((l) => l.filter((x) => x.key !== c.key))} aria-label="Remover da comparação">
                    <IconX size={12} />
                  </button>
                </span>
              ))}
            </div>
            <Link href="/comparar" className="shrink-0 rounded-xl bg-lime px-4 py-2 text-sm font-semibold text-bg">
              Comparar ({cmp.length}/4)
            </Link>
          </div>
        </div>
      )}

      {detail && <OfferDetails o={detail} onClose={() => setDetail(null)} />}
    </>
  );
}

function GroupPanel({ offers, onClose, onOpen }: { offers: EnrichedOffer[]; onClose(): void; onOpen(o: EnrichedOffer): void }) {
  const min = Math.min(...offers.map(effectivePrice));
  return (
    <div className="animate-fade-up rounded-2xl border border-lime/30 bg-card p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-sm font-semibold">{offers.length} anúncios equivalentes</h3>
        <button onClick={onClose} className="text-xs text-muted hover:text-fg">Fechar</button>
      </div>
      <ul className="divide-y divide-line/60">
        {[...offers].sort((a, b) => effectivePrice(a) - effectivePrice(b)).map((o) => (
          <li key={o.key} className="flex items-center gap-3 py-2 text-sm">
            <MarketBadge source={o.source} />
            <button onClick={() => onOpen(o)} className="min-w-0 flex-1 truncate text-left hover:text-lime">{o.title}</button>
            <span className={`tabular font-semibold ${effectivePrice(o) === min ? "text-lime" : ""}`}>{fmtBRL(o.price)}</span>
            <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="text-xs text-muted underline hover:text-fg">anúncio</a>
          </li>
        ))}
      </ul>
    </div>
  );
}
