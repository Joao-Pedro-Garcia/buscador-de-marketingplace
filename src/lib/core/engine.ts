import type { EnrichedOffer, Offer, SourceId, TrustLevel } from "./types";
import { assessTrust, clamp } from "./trust";
import { dedupeListings, groupEquivalent } from "./dedupe";

// ---------------------------------------------------------------- enriquecimento

/**
 * Índice de custo-benefício (0–100): combina preço relativo ao grupo de resultados,
 * confiabilidade e avaliação. Exige preço total conhecido OU frete grátis; caso contrário
 * usa o preço do produto com penalidade explícita (incerteza do frete).
 */
export function enrich(offers: Offer[]): EnrichedOffer[] {
  const unique = dedupeListings(offers);
  const groups = groupEquivalent(unique);
  const withTrust = unique.map((o) => ({ ...o, trust: assessTrust(o), groupId: groups.get(o.key)! }));

  const effective = withTrust.map((o) => o.totalPrice ?? o.price);
  const sorted = [...effective].sort((a, b) => a - b);
  const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;

  return withTrust.map((o, i) => {
    const eff = effective[i];
    // Preço relativo: 1 quando ≤ metade da mediana, 0 quando ≥ 2× a mediana.
    const priceScore = median > 0 ? clamp(0.5 - Math.log2(Math.max(eff, 0.01) / median) / 2) : 0.5;
    const trustScore = o.trust.score !== null ? o.trust.score / 100 : null;
    const ratingScore = o.rating !== null ? clamp((o.rating - 3) / 2) : null;

    const parts: [number, number][] = [[priceScore, 0.5]];
    if (trustScore !== null) parts.push([trustScore, 0.3]);
    if (ratingScore !== null) parts.push([ratingScore, 0.2]);
    if (parts.length === 1) return { ...o, value: null }; // sem qualidade conhecida → não calcula

    const w = parts.reduce((a, [, wt]) => a + wt, 0);
    let v = parts.reduce((a, [s, wt]) => a + s * wt, 0) / w;
    if (o.totalPrice === null) v *= 0.9; // frete desconhecido
    return { ...o, value: Math.round(v * 100) };
  });
}

// ---------------------------------------------------------------- filtros

export interface Filters {
  sources: SourceId[] | null; // null = todas
  trustedOnly: boolean; // high
  officialOnly: boolean;
  goodReputationOnly: boolean; // high ou medium com sinal de vendedor
  minRating: number | null;
  minSellerRating: number | null; // 0–100 (score de reputação do vendedor)
  minSold: number | null;
  freeShippingOnly: boolean;
  priceMin: number | null;
  priceMax: number | null;
  /** Prazo máximo em dias; ofertas sem prazo informado são excluídas quando ativo. */
  maxDeliveryDays: number | null;
  originCountries: string[] | null;
  newOnly: boolean;
  excludeSponsored: boolean;
  /** Usar preço total (com frete) na faixa de preço */
  priceUsesTotal: boolean;
  text: string;
}

export const DEFAULT_FILTERS: Filters = {
  sources: null,
  trustedOnly: false,
  officialOnly: false,
  goodReputationOnly: false,
  minRating: null,
  minSellerRating: null,
  minSold: null,
  freeShippingOnly: false,
  priceMin: null,
  priceMax: null,
  maxDeliveryDays: null,
  originCountries: null,
  newOnly: false,
  excludeSponsored: false,
  priceUsesTotal: false,
  text: "",
};

export function activeFilterCount(f: Filters): number {
  let n = 0;
  for (const k of Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]) {
    if (JSON.stringify(f[k]) !== JSON.stringify(DEFAULT_FILTERS[k])) n++;
  }
  return n;
}

export function applyFilters(offers: EnrichedOffer[], f: Filters): EnrichedOffer[] {
  const txt = f.text.trim().toLowerCase();
  return offers.filter((o) => {
    if (f.sources && !f.sources.includes(o.source)) return false;
    if (f.trustedOnly && o.trust.level !== "high") return false;
    if (f.officialOnly && o.seller.official !== true) return false;
    if (f.goodReputationOnly) {
      const ok = o.seller.official === true || (o.seller.reputationScore !== null && o.seller.reputationScore >= 0.75);
      if (!ok) return false;
    }
    if (f.minRating !== null && (o.rating === null || o.rating < f.minRating)) return false;
    if (f.minSellerRating !== null) {
      const sr = o.seller.reputationScore ?? (o.seller.rating !== null ? o.seller.rating / 5 : null);
      if (sr === null || sr * 100 < f.minSellerRating) return false;
    }
    if (f.minSold !== null && (o.sold === null || o.sold < f.minSold)) return false;
    if (f.freeShippingOnly && o.shipping.free !== true) return false;
    const p = f.priceUsesTotal ? o.totalPrice : o.price;
    if (f.priceMin !== null && (p === null || p < f.priceMin)) return false;
    if (f.priceMax !== null && (p === null || p > f.priceMax)) return false;
    if (f.maxDeliveryDays !== null) {
      const d = o.shipping.maxDays ?? o.shipping.minDays;
      if (d === null || d > f.maxDeliveryDays) return false;
    }
    if (f.originCountries && f.originCountries.length) {
      if (!o.shipping.originCountry || !f.originCountries.includes(o.shipping.originCountry)) return false;
    }
    if (f.newOnly && o.condition !== "new") return false;
    if (f.excludeSponsored && o.sponsored === true) return false;
    if (txt && !o.title.toLowerCase().includes(txt) && !(o.seller.name ?? "").toLowerCase().includes(txt)) return false;
    return true;
  });
}

// ---------------------------------------------------------------- ordenação

export type SortMode =
  | "relevance"
  | "price_asc"
  | "price_desc"
  | "rating"
  | "best_sellers"
  | "value"
  | "trust"
  | "shipping_cheapest"
  | "fastest"
  | "discount";

export const SORT_LABEL: Record<SortMode, string> = {
  relevance: "Relevância (ordem das plataformas)",
  price_asc: "Menor preço",
  price_desc: "Maior preço",
  rating: "Melhor avaliação",
  best_sellers: "Mais vendidos",
  value: "Melhor custo-benefício",
  trust: "Vendedores mais confiáveis",
  shipping_cheapest: "Frete mais barato",
  fastest: "Entrega mais rápida",
  discount: "Maior desconto real",
};

const TRUST_RANK: Record<TrustLevel, number> = { high: 3, medium: 2, low_data: 1, low: 0 };

/** Comparador onde valores null sempre vão para o fim, independentemente da direção. */
function by<T>(get: (o: T) => number | null, dir: 1 | -1) {
  return (a: T, b: T) => {
    const x = get(a), y = get(b);
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return (x - y) * dir;
  };
}

function chain<T>(...cmps: ((a: T, b: T) => number)[]) {
  return (a: T, b: T) => {
    for (const c of cmps) {
      const r = c(a, b);
      if (r !== 0) return r;
    }
    return 0;
  };
}

/** Preço efetivo para ordenação por preço: total (com frete) quando conhecido. */
export const effectivePrice = (o: EnrichedOffer) => o.totalPrice ?? o.price;

export function sortOffers(offers: EnrichedOffer[], mode: SortMode): EnrichedOffer[] {
  const arr = [...offers];
  const E = EnrichedOfferCmp;
  switch (mode) {
    case "relevance":
      return arr;
    case "price_asc":
      return arr.sort(chain(by(effectivePrice, 1), by((o) => o.price, 1)));
    case "price_desc":
      return arr.sort(chain(by(effectivePrice, -1)));
    case "rating":
      // Nota com desempate por volume de avaliações (evita 5,0 com 1 avaliação no topo).
      return arr.sort(chain(by(E.bayesRating, -1), by((o) => o.ratingCount, -1)));
    case "best_sellers":
      return arr.sort(chain(by((o) => o.sold, -1), by((o) => o.ratingCount, -1)));
    case "value":
      return arr.sort(chain(by((o) => o.value, -1), by(effectivePrice, 1)));
    case "trust":
      return arr.sort(chain(by((o) => TRUST_RANK[o.trust.level], -1), by((o) => o.trust.score, -1)));
    case "shipping_cheapest":
      return arr.sort(chain(by((o) => (o.shipping.free ? 0 : o.shipping.cost), 1), by(effectivePrice, 1)));
    case "fastest":
      return arr.sort(chain(by((o) => o.shipping.maxDays ?? o.shipping.minDays, 1), by(effectivePrice, 1)));
    case "discount":
      return arr.sort(chain(by((o) => o.discount, -1), by(effectivePrice, 1)));
  }
}

const EnrichedOfferCmp = {
  /** Média bayesiana: puxa notas com poucas avaliações para 4,0. */
  bayesRating(o: EnrichedOffer): number | null {
    if (o.rating === null) return null;
    const n = o.ratingCount ?? 1;
    const C = 10, prior = 4.0;
    return (o.rating * n + prior * C) / (n + C);
  },
};

// ---------------------------------------------------------------- comparador

export interface ComparisonSummary {
  cheapestKey: string | null;
  bestValueKey: string | null;
  diffs: Record<string, { vsCheapest: number | null; pct: number | null }>;
}

export function compareOffers(offers: EnrichedOffer[]): ComparisonSummary {
  if (!offers.length) return { cheapestKey: null, bestValueKey: null, diffs: {} };
  const cheapest = [...offers].sort(by(effectivePrice, 1))[0];
  const withValue = offers.filter((o) => o.value !== null);
  const bestValue = withValue.length ? [...withValue].sort(chain(by((o) => o.value, -1), by(effectivePrice, 1)))[0] : null;
  const base = effectivePrice(cheapest);
  const diffs: ComparisonSummary["diffs"] = {};
  for (const o of offers) {
    const d = effectivePrice(o) - base;
    diffs[o.key] = { vsCheapest: Math.round(d * 100) / 100, pct: base > 0 ? d / base : null };
  }
  return { cheapestKey: cheapest.key, bestValueKey: bestValue?.key ?? null, diffs };
}

// ---------------------------------------------------------------- agrupamento

export interface ProductGroup {
  groupId: string;
  offers: EnrichedOffer[];
  sources: SourceId[];
  minPrice: number;
  maxPrice: number;
}

export function buildGroups(offers: EnrichedOffer[]): ProductGroup[] {
  const m = new Map<string, EnrichedOffer[]>();
  for (const o of offers) {
    const arr = m.get(o.groupId) ?? [];
    arr.push(o);
    m.set(o.groupId, arr);
  }
  return [...m.entries()].map(([groupId, arr]) => {
    const prices = arr.map(effectivePrice);
    return {
      groupId,
      offers: arr,
      sources: [...new Set(arr.map((o) => o.source))],
      minPrice: Math.min(...prices),
      maxPrice: Math.max(...prices),
    };
  });
}
