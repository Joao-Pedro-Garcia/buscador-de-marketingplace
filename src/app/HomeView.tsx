"use client";
import Link from "next/link";
import { useMemo } from "react";
import { Header } from "@/components/Header";
import { Logo } from "@/components/Logo";
import { SearchBar } from "@/components/SearchBar";
import { MarketBadge, MarketDot } from "@/components/Badges";
import { SafeImage } from "@/components/SafeImage";
import { IconClock, IconHeart, IconTrash } from "@/components/icons";
import { K, useStore, type Observed, type SavedOffer, type SearchHistoryEntry } from "@/lib/client/store";
import { useSourcesStatus } from "@/lib/client/useStatus";
import { fmtBRL, fmtPct, fmtRelative } from "@/lib/client/format";
import type { Offer, SourceId } from "@/lib/core/types";
import { SOURCE_LABEL } from "@/lib/core/types";

const CATEGORIES: { label: string; q: string; icon: string }[] = [
  { label: "Eletrônicos", q: "fone bluetooth", icon: "◉" },
  { label: "Informática", q: "ssd 1tb nvme", icon: "▣" },
  { label: "Games", q: "controle sem fio", icon: "◈" },
  { label: "LEGO e brinquedos", q: "lego", icon: "▦" },
  { label: "Automóveis", q: "som automotivo", icon: "◐" },
  { label: "Casa", q: "aspirador robô", icon: "⌂" },
  { label: "Ferramentas", q: "parafusadeira", icon: "⚒" },
  { label: "Esportes", q: "tênis de corrida", icon: "◎" },
  { label: "Pesca", q: "carretilha de pesca", icon: "≋" },
  { label: "Moda", q: "jaqueta corta vento", icon: "◇" },
  { label: "Acessórios", q: "relógio smartwatch", icon: "○" },
  { label: "Outros", q: "", icon: "＋" },
];

const NO_HIST: SearchHistoryEntry[] = [];
const NO_SAVED: SavedOffer[] = [];
const NO_SRC: SourceId[] = [];
const NO_OBS: Observed = {};

export function HomeView() {
  const [history, setHistory] = useStore<SearchHistoryEntry[]>(K.history, NO_HIST);
  const [favs] = useStore<SavedOffer[]>(K.favorites, NO_SAVED);
  const [viewed] = useStore<SavedOffer[]>(K.viewed, NO_SAVED);
  const [selected, setSelected] = useStore<SourceId[]>(K.sources, NO_SRC);
  const [obs] = useStore<Observed>(K.observed, NO_OBS);
  const status = useSourcesStatus();
  const available = (status ?? []).map((s) => s.id as SourceId);
  const active = selected.filter((s) => available.includes(s)).length ? selected.filter((s) => available.includes(s)) : available;

  // "Ofertas interessantes": somente dados reais já consultados — quedas de preço observadas e maiores descontos comprovados.
  const interesting = useMemo(() => {
    const pool = new Map<string, Offer>();
    for (const s of [...favs, ...viewed]) if (!s.offer.demo) pool.set(s.offer.key, s.offer);
    const items = [...pool.values()].map((o) => {
      const h = obs[o.key] ?? [];
      const first = h[0]?.price ?? null;
      const last = h[h.length - 1]?.price ?? o.price;
      const drop = first !== null && last < first ? 1 - last / first : null;
      return { o, drop, last };
    });
    return items
      .filter((x) => x.drop !== null || (x.o.discount !== null && x.o.discountSource === "computed"))
      .sort((a, b) => (b.drop ?? 0) - (a.drop ?? 0) || (b.o.discount ?? 0) - (a.o.discount ?? 0))
      .slice(0, 6);
  }, [favs, viewed, obs]);

  return (
    <>
      <Header />
      <main className="grid-bg">
        <section className="mx-auto flex max-w-3xl flex-col items-center px-4 pb-10 pt-14 text-center sm:pt-24">
          <Logo size="lg" />
          <p className="mt-3 text-sm tracking-[0.3em] text-muted uppercase">Encontre. Compare. Economize.</p>
          <div className="mt-8 w-full">
            <SearchBar size="lg" autoFocus />
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Marketplaces pesquisados">
            {status === null
              ? [0, 1, 2].map((i) => <span key={i} className="skeleton h-8 w-32 rounded-full" />)
              : status.map((s) => {
                  const id = s.id as SourceId;
                  const on = active.includes(id);
                  return (
                    <button
                      key={id}
                      aria-pressed={on}
                      onClick={() => {
                        const next = on ? active.filter((x) => x !== id) : [...active, id];
                        if (next.length) setSelected(next);
                      }}
                      className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm ring-1 transition ${on ? "bg-card text-fg ring-lime/50" : "text-muted ring-line"}`}
                      title={s.configured ? "Integração configurada" : `Não configurado: ${s.missing.join(", ")}`}
                    >
                      <MarketDot source={id} />
                      {id === "demo" ? "Demonstração" : SOURCE_LABEL[id]}
                      <span className={`size-1.5 rounded-full ${s.configured ? "bg-lime" : "bg-muted/50"}`} aria-label={s.configured ? "conectado" : "não configurado"} />
                    </button>
                  );
                })}
          </div>
          {status && status.some((s) => !s.configured) && (
            <Link href="/status" className="mt-3 text-xs text-muted underline hover:text-fg">
              {status.filter((s) => !s.configured).length} integração(ões) aguardando credenciais — ver detalhes
            </Link>
          )}
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-10">
          <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Categorias</h2>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {CATEGORIES.map((c) =>
              c.q ? (
                <Link key={c.label} href={`/buscar?q=${encodeURIComponent(c.q)}`} className="group flex items-center gap-2.5 rounded-xl border border-line bg-card px-3 py-3 text-sm transition hover:border-lime/50">
                  <span className="text-lg text-lime/80 group-hover:text-lime" aria-hidden>{c.icon}</span>
                  <span className="truncate">{c.label}</span>
                </Link>
              ) : (
                <button key={c.label} onClick={() => document.querySelector<HTMLInputElement>('input[aria-label="Pesquisar produto"]')?.focus()} className="flex items-center gap-2.5 rounded-xl border border-dashed border-line px-3 py-3 text-left text-sm text-muted hover:text-fg">
                  <span className="text-lg" aria-hidden>{c.icon}</span> {c.label}
                </button>
              ),
            )}
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-6 px-4 pb-20 lg:grid-cols-3">
          <Panel title="Pesquisas recentes" action={history.length ? <button onClick={() => setHistory([])} className="text-xs text-muted hover:text-danger" aria-label="Limpar histórico"><IconTrash size={14} /></button> : null}>
            {history.length ? (
              <ul className="space-y-1">
                {history.slice(0, 8).map((h) => (
                  <li key={h.query}>
                    <Link href={`/buscar?q=${encodeURIComponent(h.query)}`} className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm hover:bg-card-2">
                      <IconClock size={14} className="text-muted" />
                      <span className="flex-1 truncate">{h.query}</span>
                      <span className="text-[11px] text-muted">{fmtRelative(h.at)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty>Suas pesquisas aparecerão aqui.</Empty>
            )}
          </Panel>

          <Panel title="Favoritos" action={<Link href="/meus" className="text-xs text-lime">ver todos</Link>}>
            {favs.length ? (
              <ul className="space-y-2">
                {favs.slice(0, 5).map(({ offer: o }) => (
                  <MiniOffer key={o.key} o={o} />
                ))}
              </ul>
            ) : (
              <Empty>
                <IconHeart size={14} className="mr-1 inline" /> Favorite ofertas nos resultados para acompanhá-las.
              </Empty>
            )}
          </Panel>

          <Panel title="Ofertas interessantes">
            {interesting.length ? (
              <ul className="space-y-2">
                {interesting.map(({ o, drop }) => (
                  <MiniOffer key={o.key} o={o} note={drop ? `caiu ${fmtPct(drop)}` : `−${fmtPct(o.discount)}`} />
                ))}
              </ul>
            ) : (
              <Empty>Quedas de preço e descontos comprovados das ofertas que você consultou aparecerão aqui. Nada é inventado.</Empty>
            )}
          </Panel>
        </section>
      </main>
    </>
  );
}

function Panel({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-card/70 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-muted">{title}</h2>
        {action}
      </div>
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-muted">{children}</p>;
}

function MiniOffer({ o, note }: { o: Offer; note?: string }) {
  return (
    <li>
      <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="flex items-center gap-3 rounded-lg p-1.5 hover:bg-card-2">
        <SafeImage src={o.imageUrl} alt="" className="size-11 shrink-0 rounded-lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">{o.title}</p>
          <div className="mt-0.5 flex items-center gap-2">
            <MarketBadge source={o.source} />
            <span className="text-sm font-semibold tabular">{fmtBRL(o.price)}</span>
            {note && <span className="text-[11px] font-semibold text-lime">{note}</span>}
          </div>
        </div>
      </a>
    </li>
  );
}
