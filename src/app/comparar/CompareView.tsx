"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Header } from "@/components/Header";
import { MarketBadge, TrustBadge } from "@/components/Badges";
import { SafeImage } from "@/components/SafeImage";
import { IconExternal, IconX } from "@/components/icons";
import { compareOffers, enrich } from "@/lib/core/engine";
import type { EnrichedOffer, Offer } from "@/lib/core/types";
import { K, useStore, type SavedComparison } from "@/lib/client/store";
import { fmtBRL, fmtDays, fmtNum, fmtPct } from "@/lib/client/format";

const NO_OFFERS: Offer[] = [];
const NO_CMP: SavedComparison[] = [];

export function CompareView() {
  const [cmp, setCmp] = useStore<Offer[]>(K.compare, NO_OFFERS);
  const [saved, setSaved] = useStore<SavedComparison[]>(K.comparisons, NO_CMP);
  const [name, setName] = useState("");
  const offers = useMemo(() => enrich(cmp), [cmp]);
  const sum = useMemo(() => compareOffers(offers), [offers]);

  const rows: { label: string; render(o: EnrichedOffer): React.ReactNode }[] = [
    { label: "Marketplace", render: (o) => <MarketBadge source={o.source} /> },
    { label: "Preço do produto", render: (o) => <b className="tabular">{fmtBRL(o.price)}</b> },
    { label: "Frete", render: (o) => (o.shipping.free ? <span className="text-lime">Grátis</span> : o.shipping.cost !== null ? fmtBRL(o.shipping.cost) : <Na />) },
    { label: "Total estimado", render: (o) => (o.totalPrice !== null ? <b className="tabular">{fmtBRL(o.totalPrice)}</b> : <Na t="frete desconhecido" />) },
    {
      label: "Diferença vs. mais barata",
      render: (o) => {
        const d = sum.diffs[o.key];
        if (!d || d.vsCheapest === null) return <Na />;
        return d.vsCheapest === 0 ? <span className="text-lime">mais barata</span> : <span className="tabular">+{fmtBRL(d.vsCheapest)} ({fmtPct(d.pct)})</span>;
      },
    },
    { label: "Avaliação", render: (o) => (o.rating !== null ? `${o.rating.toFixed(1)} ★${o.ratingCount !== null ? ` (${fmtNum(o.ratingCount)})` : ""}` : o.positiveRate !== null ? `${fmtPct(o.positiveRate, 1)} positivas` : <Na />) },
    { label: "Vendas", render: (o) => (o.sold !== null ? fmtNum(o.sold) : <Na />) },
    { label: "Vendedor", render: (o) => o.seller.name ?? <Na /> },
    { label: "Reputação do vendedor", render: (o) => o.seller.reputationLabel ?? <Na /> },
    { label: "Confiabilidade", render: (o) => <TrustBadge trust={o.trust} /> },
    { label: "Prazo de entrega", render: (o) => fmtDays(o.shipping.minDays, o.shipping.maxDays) ?? <Na /> },
    { label: "Custo-benefício", render: (o) => (o.value !== null ? `${o.value}/100` : <Na t="dados insuficientes" />) },
  ];

  return (
    <>
      <Header />
      <main className="mx-auto max-w-7xl px-4 py-6">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold">Comparador</h1>
            <p className="text-sm text-muted">Até 4 ofertas. Menor preço e melhor custo-benefício são destacados separadamente.</p>
          </div>
          {offers.length > 1 && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const c: SavedComparison = { id: crypto.randomUUID(), name: name.trim() || `Comparação de ${new Date().toLocaleDateString("pt-BR")}`, offers: cmp, createdAt: new Date().toISOString() };
                setSaved((l) => [c, ...l].slice(0, 50));
                setName("");
              }}
            >
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome da comparação" className="rounded-lg border border-line bg-card px-3 py-2 text-sm outline-none focus:border-lime/60" />
              <button className="rounded-lg bg-lime px-4 text-sm font-semibold text-bg">Salvar</button>
            </form>
          )}
        </div>

        {offers.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line p-10 text-center text-muted">
            Nenhuma oferta selecionada. Use o botão “Comparar” nos resultados da pesquisa.
            {saved.length > 0 && <p className="mt-2 text-sm">Ou abra uma comparação salva abaixo.</p>}
          </div>
        ) : (
          <>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
              <Highlight title="Mais barata (total estimado)" o={offers.find((o) => o.key === sum.cheapestKey)} />
              <Highlight
                title="Melhor custo-benefício"
                o={offers.find((o) => o.key === sum.bestValueKey)}
                empty="Dados de qualidade insuficientes para calcular"
                note={sum.bestValueKey === sum.cheapestKey ? "Coincide com a mais barata" : "Não é a mais barata: pesa confiabilidade e avaliação"}
              />
            </div>
            <div className="overflow-x-auto rounded-2xl border border-line">
              <table className="w-full min-w-[640px] border-collapse text-sm">
                <thead>
                  <tr className="bg-card">
                    <th className="w-44 p-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted">Oferta</th>
                    {offers.map((o) => (
                      <th key={o.key} className={`p-3 text-left align-top font-normal ${o.key === sum.cheapestKey ? "bg-lime/5" : ""}`}>
                        <div className="flex items-start gap-2">
                          <SafeImage src={o.imageUrl} alt="" className="size-14 shrink-0 rounded-lg" />
                          <div className="min-w-0 flex-1">
                            <p className="line-clamp-3 text-xs leading-snug">{o.title}</p>
                            <div className="mt-1 flex flex-wrap gap-1">
                              {o.key === sum.cheapestKey && <span className="rounded bg-lime px-1 text-[10px] font-bold text-bg">MENOR PREÇO</span>}
                              {o.key === sum.bestValueKey && <span className="rounded px-1 text-[10px] font-bold text-lime ring-1 ring-lime/50">CUSTO-BENEFÍCIO</span>}
                            </div>
                          </div>
                          <button onClick={() => setCmp((l) => l.filter((x) => x.key !== o.key))} aria-label="Remover" className="text-muted hover:text-fg">
                            <IconX size={14} />
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.label} className="border-t border-line/60">
                      <td className="p-3 text-muted">{r.label}</td>
                      {offers.map((o) => (
                        <td key={o.key} className={`p-3 ${o.key === sum.cheapestKey ? "bg-lime/5" : ""}`}>{r.render(o)}</td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t border-line/60">
                    <td className="p-3" />
                    {offers.map((o) => (
                      <td key={o.key} className="p-3">
                        <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 rounded-lg bg-card-2 px-3 py-1.5 text-xs hover:bg-lime hover:text-bg">
                          Ver anúncio <IconExternal size={12} />
                        </a>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <button onClick={() => setCmp([])} className="mt-3 text-xs text-muted underline hover:text-fg">Limpar seleção</button>
          </>
        )}

        {saved.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-muted">Comparações salvas</h2>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {saved.map((c) => (
                <li key={c.id} className="flex items-center gap-3 rounded-xl border border-line bg-card p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{c.name}</p>
                    <p className="text-xs text-muted">{c.offers.length} ofertas · {new Date(c.createdAt).toLocaleDateString("pt-BR")}</p>
                  </div>
                  <button onClick={() => setCmp(c.offers.slice(0, 4))} className="rounded-lg bg-card-2 px-3 py-1.5 text-xs hover:text-lime">Abrir</button>
                  <button onClick={() => setSaved((l) => l.filter((x) => x.id !== c.id))} aria-label="Excluir" className="text-muted hover:text-danger">
                    <IconX size={14} />
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-muted">Comparações salvas mostram os preços do momento em que foram salvas. <Link className="underline" href="/">Pesquise novamente</Link> para atualizar.</p>
          </section>
        )}
      </main>
    </>
  );
}

function Na({ t = "não informado" }: { t?: string }) {
  return <span className="text-xs italic text-muted/70">{t}</span>;
}

function Highlight({ title, o, empty, note }: { title: string; o?: EnrichedOffer; empty?: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-lime/30 bg-lime/5 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-lime">{title}</p>
      {o ? (
        <>
          <p className="mt-1 line-clamp-1 text-sm">{o.title}</p>
          <p className="mt-1 text-2xl font-bold tabular">{fmtBRL(o.totalPrice ?? o.price)}</p>
          {note && <p className="text-xs text-muted">{note}</p>}
        </>
      ) : (
        <p className="mt-1 text-sm text-muted">{empty}</p>
      )}
    </div>
  );
}
