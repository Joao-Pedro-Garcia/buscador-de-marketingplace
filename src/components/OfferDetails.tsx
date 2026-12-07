"use client";
import { useEffect, useState } from "react";
import type { EnrichedOffer } from "@/lib/core/types";
import { SOURCE_LABEL } from "@/lib/core/types";
import { fmtBRL, fmtDays, fmtNum, fmtPct, fmtRelative } from "@/lib/client/format";
import { K, useStore, type Observed, type PriceAlert, stripOffer } from "@/lib/client/store";
import { loadHistory } from "@/lib/client/history";
import { MarketBadge, TrustBadge } from "./Badges";
import { PriceChart, type PricePoint } from "./PriceChart";
import { SafeImage } from "./SafeImage";
import { IconBell, IconExternal, IconX } from "./icons";

const NO_ALERTS: PriceAlert[] = [];
const NO_OBS: Observed = {};

export function OfferDetails({ o, onClose }: { o: EnrichedOffer; onClose(): void }) {
  const [alerts, setAlerts] = useStore<PriceAlert[]>(K.alerts, NO_ALERTS);
  const [obs] = useStore<Observed>(K.observed, NO_OBS);
  const [hist, setHist] = useState<PricePoint[] | null>(null);
  const existing = alerts.find((a) => a.key === o.key);
  const [target, setTarget] = useState<string>(existing ? String(existing.targetPrice) : String(Math.floor(o.price * 0.9)));

  useEffect(() => {
    let alive = true;
    loadHistory([o.key], obs).then((h) => alive && setHist(h[o.key] ?? []));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [o.key]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const row = (label: string, value: React.ReactNode, missing?: boolean) => (
    <div className="flex justify-between gap-4 border-b border-line/60 py-2 text-sm">
      <dt className="text-muted">{label}</dt>
      <dd className={`text-right ${missing ? "text-muted/70 italic" : ""}`}>{value}</dd>
    </div>
  );
  const na = "não informado";

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Detalhes da oferta">
      <button className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} aria-label="Fechar" />
      <aside className="relative flex h-full w-full max-w-lg animate-fade-up flex-col overflow-y-auto border-l border-line bg-bg-2">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-bg-2/95 px-4 py-3 backdrop-blur">
          <MarketBadge source={o.source} />
          <button onClick={onClose} className="grid size-8 place-items-center rounded-lg hover:bg-card" aria-label="Fechar">
            <IconX size={18} />
          </button>
        </div>
        <div className="space-y-5 p-4">
          <div className="flex gap-4">
            <SafeImage src={o.imageUrl} alt={o.title} className="size-28 shrink-0 rounded-xl" />
            <div className="min-w-0">
              <h2 className="text-base font-medium leading-snug">{o.title}</h2>
              <div className="mt-2 text-2xl font-bold text-lime tabular">{fmtBRL(o.price)}</div>
              {o.demo && <p className="mt-1 text-xs font-semibold text-warn">DADOS FICTÍCIOS — DEMONSTRAÇÃO</p>}
            </div>
          </div>

          <div className={`flex gap-2 ${o.demo ? "hidden" : ""}`}>
            <a href={o.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-lime py-2.5 font-semibold text-bg">
              Abrir anúncio no {SOURCE_LABEL[o.source]} <IconExternal size={15} />
            </a>
          </div>
          {o.affiliateUrl && (
            <p className="-mt-3 text-[11px] text-muted">
              Link de afiliado fornecido pela API:{" "}
              <a className="underline hover:text-fg" href={o.affiliateUrl} target="_blank" rel="noopener noreferrer nofollow">
                abrir
              </a>
            </p>
          )}

          <section>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Confiabilidade</h3>
            <div className="rounded-xl border border-line bg-card p-3">
              <TrustBadge trust={o.trust} long />
              <ul className="mt-2 space-y-1 text-xs text-fg/80">
                {o.trust.evidence.map((e) => (
                  <li key={e}>• {e}</li>
                ))}
              </ul>
              <p className="mt-2 text-[11px] text-muted">Pontuação calculada apenas com dados fornecidos pela plataforma ({o.trust.signals} sinais).</p>
            </div>
          </section>

          <section>
            <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">Dados da oferta</h3>
            <dl>
              {row("Preço atual", <b className="tabular">{fmtBRL(o.price)}{o.priceMax ? ` – ${fmtBRL(o.priceMax)}` : ""}</b>)}
              {row("Preço anterior", o.originalPrice ? fmtBRL(o.originalPrice) : na, !o.originalPrice)}
              {row(
                "Desconto",
                o.discount !== null ? `${fmtPct(o.discount)} ${o.discountSource === "platform" ? "(informado pela plataforma)" : "(comprovado pelo preço anterior)"}` : na,
                o.discount === null,
              )}
              {row("Frete", o.shipping.free ? "Grátis" : o.shipping.cost !== null ? fmtBRL(o.shipping.cost) : o.shipping.note ?? na, !o.shipping.free && o.shipping.cost === null)}
              {row("Total estimado", o.totalPrice !== null ? fmtBRL(o.totalPrice) : "indisponível (frete desconhecido)", o.totalPrice === null)}
              {row("Prazo de entrega", fmtDays(o.shipping.minDays, o.shipping.maxDays) ?? na, o.shipping.minDays === null && o.shipping.maxDays === null)}
              {row("Avaliação", o.rating !== null ? `${o.rating.toFixed(2)} / 5` : na, o.rating === null)}
              {row("Nº de avaliações", o.ratingCount !== null ? fmtNum(o.ratingCount) : na, o.ratingCount === null)}
              {o.positiveRate !== null && row("Avaliações positivas", fmtPct(o.positiveRate, 1))}
              {row("Vendas", o.sold !== null ? fmtNum(o.sold) : na, o.sold === null)}
              {row("Vendedor", o.seller.name ?? na, !o.seller.name)}
              {row("Reputação do vendedor", o.seller.reputationLabel ?? na, !o.seller.reputationLabel)}
              {row("Loja oficial", o.seller.official === null ? na : o.seller.official ? "Sim" : "Não", o.seller.official === null)}
              {row("Condição", o.condition === "new" ? "Novo" : o.condition === "used" ? "Usado" : o.condition === "refurbished" ? "Recondicionado" : na, !o.condition)}
              {row("Origem do envio", o.shipping.originCountry ?? na, !o.shipping.originCountry)}
              {row("Custo-benefício", o.value !== null ? `${o.value}/100` : "dados insuficientes", o.value === null)}
              {row("Consultado", fmtRelative(o.fetchedAt))}
            </dl>
            {o.shipping.note && <p className="mt-2 text-[11px] text-muted">Obs.: {o.shipping.note}</p>}
          </section>

          <section>
            <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Histórico de preços</h3>
            {hist === null ? <div className="skeleton h-24 rounded-lg" /> : <PriceChart points={hist} />}
          </section>

          {!o.demo && (
            <section>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">Alerta de queda de preço</h3>
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const t = Number(target);
                  if (!(t > 0)) return;
                  const now = new Date().toISOString();
                  const al: PriceAlert = { key: o.key, offer: stripOffer(o), targetPrice: t, createdAt: existing?.createdAt ?? now, lastPrice: o.price, lastCheckedAt: now, triggeredAt: o.price <= t ? now : null };
                  setAlerts((list) => [al, ...list.filter((x) => x.key !== o.key)]);
                }}
              >
                <div className="flex flex-1 items-center rounded-xl border border-line bg-card px-3">
                  <span className="text-sm text-muted">R$</span>
                  <input type="number" inputMode="decimal" min={1} step="0.01" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Preço-alvo" className="w-full bg-transparent px-2 py-2 text-sm tabular outline-none" />
                </div>
                <button className="inline-flex items-center gap-1.5 rounded-xl bg-card-2 px-4 text-sm hover:text-lime">
                  <IconBell size={15} /> {existing ? "Atualizar" : "Criar alerta"}
                </button>
              </form>
              {existing && (
                <p className="mt-2 text-xs text-muted">
                  Alerta ativo em {fmtBRL(existing.targetPrice)}.{" "}
                  <button className="text-danger underline" onClick={() => setAlerts((l) => l.filter((x) => x.key !== o.key))}>
                    Remover
                  </button>
                </p>
              )}
              <p className="mt-1 text-[11px] text-muted">Verificado sempre que esta oferta aparece em uma pesquisa ou em “Meus itens → Alertas”.</p>
            </section>
          )}

          {o.missing.length > 0 && (
            <p className="rounded-lg bg-card p-3 text-[11px] text-muted">
              Não fornecido por {SOURCE_LABEL[o.source]} para este anúncio: {o.missing.join(", ")}.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
