"use client";
import type { EnrichedOffer } from "@/lib/core/types";
import { fmtBRL, fmtCompact, fmtDays, fmtPct } from "@/lib/client/format";
import { MarketBadge, TrustBadge } from "./Badges";
import { IconBookmark, IconExternal, IconHeart, IconScale, IconStar, IconTruck } from "./icons";
import { SafeImage } from "./SafeImage";

export interface CardActions {
  isFav: boolean;
  isWish: boolean;
  inCompare: boolean;
  compareFull: boolean;
  onFav(): void;
  onWish(): void;
  onCompare(): void;
  onOpen(): void;
  onVisit(): void;
}

export function OfferCard({ o, a, cheapest, bestValue, groupSize }: { o: EnrichedOffer; a: CardActions; cheapest?: boolean; bestValue?: boolean; groupSize?: number }) {
  const days = fmtDays(o.shipping.minDays, o.shipping.maxDays);
  return (
    <article
      className={`group relative flex animate-fade-up flex-col overflow-hidden rounded-2xl border bg-card transition-colors ${cheapest ? "border-lime/60" : "border-line hover:border-card-2"}`}
    >
      {(cheapest || bestValue) && (
        <div className="absolute left-2 top-2 z-10 flex flex-col gap-1">
          {cheapest && <span className="rounded-md bg-lime px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-bg">Menor preço</span>}
          {bestValue && <span className="rounded-md bg-bg/90 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-lime ring-1 ring-lime/50">Melhor custo-benefício</span>}
        </div>
      )}
      <div className="absolute right-2 top-2 z-10 flex gap-1">
        <IconBtn label={a.isFav ? "Remover dos favoritos" : "Favoritar"} active={a.isFav} onClick={a.onFav}>
          <IconHeart size={15} filled={a.isFav} />
        </IconBtn>
        <IconBtn label={a.isWish ? "Remover da lista de desejos" : "Lista de desejos"} active={a.isWish} onClick={a.onWish}>
          <IconBookmark size={15} filled={a.isWish} />
        </IconBtn>
      </div>
      <button onClick={a.onOpen} className="block text-left" aria-label={`Detalhes: ${o.title}`}>
        <SafeImage src={o.imageUrl} alt={o.title} className="aspect-[4/3] w-full" />
      </button>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <MarketBadge source={o.source} />
          {o.seller.official && <span className="rounded-md bg-white/5 px-1.5 py-0.5 text-[11px] text-fg ring-1 ring-white/10">Loja oficial</span>}
          {o.sponsored && <span className="rounded-md px-1.5 py-0.5 text-[11px] text-muted ring-1 ring-white/10">Patrocinado</span>}
          {groupSize && groupSize > 1 ? (
            <span className="text-[11px] text-muted" title="Anúncios equivalentes encontrados">+{groupSize - 1} equivalentes</span>
          ) : null}
        </div>
        <button onClick={a.onOpen} className="line-clamp-2 text-left text-sm leading-snug text-fg/95 hover:text-lime">
          {o.title}
        </button>

        <div className="mt-auto">
          <div className="flex items-baseline gap-2">
            <span className={`text-xl font-bold tabular ${cheapest ? "text-lime" : "text-fg"}`}>{fmtBRL(o.price)}</span>
            {o.priceMax && <span className="text-xs text-muted tabular">até {fmtBRL(o.priceMax)}</span>}
            {o.originalPrice && <span className="text-xs text-muted line-through tabular">{fmtBRL(o.originalPrice)}</span>}
            {o.discount !== null && (
              <span
                className="rounded bg-lime/15 px-1 text-[11px] font-semibold text-lime"
                title={o.discountSource === "platform" ? "Percentual informado pela plataforma (preço anterior não fornecido)" : "Calculado a partir do preço anterior informado"}
              >
                −{fmtPct(o.discount)}
                {o.discountSource === "platform" && "*"}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-xs">
            <IconTruck size={13} className="text-muted" />
            {o.shipping.free ? (
              <span className="font-medium text-lime">Frete grátis</span>
            ) : o.shipping.cost !== null ? (
              <span className="text-fg/80">Frete {fmtBRL(o.shipping.cost)}</span>
            ) : (
              <span className="text-muted">Frete não informado</span>
            )}
            {days && <span className="text-muted">· {days}</span>}
          </div>
          <div className="mt-0.5 text-xs text-muted">
            Total estimado:{" "}
            {o.totalPrice !== null ? <span className="font-semibold text-fg tabular">{fmtBRL(o.totalPrice)}</span> : <span>indisponível</span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
          {o.rating !== null ? (
            <span className="inline-flex items-center gap-1 text-fg/90">
              <IconStar size={12} className="text-warn" />
              {o.rating.toFixed(1)}
              {o.ratingCount !== null && <span className="text-muted">({fmtCompact(o.ratingCount)})</span>}
            </span>
          ) : o.positiveRate !== null ? (
            <span className="text-fg/90">{fmtPct(o.positiveRate, 1)} positivas</span>
          ) : (
            <span>sem avaliação informada</span>
          )}
          {o.sold !== null && <span>{fmtCompact(o.sold)} vendidos</span>}
        </div>
        <div className="space-y-1.5">
          <p className="truncate text-xs text-muted" title={o.seller.reputationLabel ?? undefined}>
            {o.seller.name ?? "Vendedor não informado"}
            {o.seller.reputationLabel && <span className="text-fg/60"> · {o.seller.reputationLabel}</span>}
          </p>
          <TrustBadge trust={o.trust} />
        </div>

        <div className="mt-1 flex gap-2">
          <a
            href={o.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={a.onVisit}
            className="inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-card-2 py-2 text-sm font-medium transition hover:bg-lime hover:text-bg"
          >
            Ver anúncio <IconExternal size={14} />
          </a>
          <button
            onClick={a.onCompare}
            disabled={!a.inCompare && a.compareFull}
            title={a.compareFull && !a.inCompare ? "Máximo de 4 ofertas" : "Comparar"}
            aria-pressed={a.inCompare}
            aria-label={a.inCompare ? "Remover da comparação" : "Comparar"}
            className={`grid w-10 shrink-0 place-items-center rounded-xl text-sm transition disabled:opacity-40 ${a.inCompare ? "bg-lime text-bg" : "bg-card-2 text-fg hover:text-lime"}`}
          >
            <IconScale size={16} />
          </button>
        </div>
      </div>
    </article>
  );
}

function IconBtn({ children, label, active, onClick }: { children: React.ReactNode; label: string; active?: boolean; onClick(): void }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={`grid size-8 place-items-center rounded-full bg-bg/80 backdrop-blur transition ${active ? "text-lime" : "text-fg/80 hover:text-lime"}`}
    >
      {children}
    </button>
  );
}

export function OfferSkeleton() {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-card">
      <div className="skeleton aspect-[4/3]" />
      <div className="space-y-2 p-3">
        <div className="skeleton h-3 w-1/3 rounded" />
        <div className="skeleton h-3.5 w-full rounded" />
        <div className="skeleton h-5 w-1/2 rounded" />
        <div className="skeleton h-3 w-2/3 rounded" />
      </div>
    </div>
  );
}
