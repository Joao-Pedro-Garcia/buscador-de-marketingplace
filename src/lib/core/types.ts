/**
 * Modelo de dados normalizado do PRICEHUNTER.
 *
 * Regra de ouro: qualquer campo que a fonte não forneça fica `null`.
 * Nunca preencher com estimativas ou valores padrão que pareçam reais.
 */

export type SourceId = "mercadolivre" | "shopee" | "aliexpress" | "demo";

export const REAL_SOURCES: Exclude<SourceId, "demo">[] = ["mercadolivre", "shopee", "aliexpress"];

export const SOURCE_LABEL: Record<SourceId, string> = {
  mercadolivre: "Mercado Livre",
  shopee: "Shopee",
  aliexpress: "AliExpress",
  demo: "Demonstração",
};

export type Money = number; // sempre em BRL, 2 casas

export interface SellerInfo {
  id: string | null;
  name: string | null;
  /** Loja oficial / Mall / marca verificada — somente quando a fonte afirma. */
  official: boolean | null;
  /** Nível de reputação conforme a plataforma (texto original, ex.: "5_green", "Shopee Mall"). */
  reputationLabel: string | null;
  /** Reputação normalizada 0–1, somente quando derivável de dado real. */
  reputationScore: number | null;
  /** Nota do vendedor 0–5 quando a plataforma informa. */
  rating: number | null;
  /** Vendas totais do vendedor, quando informado. */
  totalSales: number | null;
  /** Percentual positivo 0–1, quando informado. */
  positiveRate: number | null;
}

export interface ShippingInfo {
  /** Custo em BRL; 0 se frete grátis comprovado; null se desconhecido. */
  cost: Money | null;
  free: boolean | null;
  /** Prazo em dias (mín/máx), quando informado. */
  minDays: number | null;
  maxDays: number | null;
  /** Origem do envio (ISO-3166 alfa-2) quando informado. */
  originCountry: string | null;
  note: string | null;
}

export interface Offer {
  /** Chave estável: `${source}:${listingId}` */
  key: string;
  source: SourceId;
  listingId: string;
  title: string;
  imageUrl: string | null;
  /** Link para o anúncio (canônico). */
  url: string;
  /** Link de afiliado, quando a fonte o fornece (preservado separadamente). */
  affiliateUrl: string | null;
  price: Money;
  /** Preço máximo quando o anúncio tem variações (faixa). */
  priceMax: Money | null;
  originalPrice: Money | null;
  /** Desconto comprovado 0–1: só existe se originalPrice > price ou a fonte informar. */
  discount: number | null;
  /** "computed" = calculado de preço anterior real; "platform" = percentual informado pela própria plataforma. */
  discountSource: "computed" | "platform" | null;
  currency: "BRL";
  shipping: ShippingInfo;
  /** price + shipping.cost, ou null se o frete é desconhecido. */
  totalPrice: Money | null;
  rating: number | null; // 0–5
  ratingCount: number | null;
  /** Percentual de avaliações positivas 0–1 (AliExpress informa). */
  positiveRate: number | null;
  sold: number | null;
  seller: SellerInfo;
  condition: "new" | "used" | "refurbished" | null;
  sponsored: boolean | null;
  /** Identificadores para deduplicação entre plataformas (GTIN, MPN, código do conjunto…). */
  identifiers: string[];
  category: string | null;
  fetchedAt: string;
  /** Campos que a fonte não fornece para esta oferta (para transparência na UI). */
  missing: (keyof Offer | string)[];
  /** True apenas para a fonte de demonstração. */
  demo?: boolean;
}

export type TrustLevel = "high" | "medium" | "low" | "low_data";

export interface TrustAssessment {
  level: TrustLevel;
  score: number | null; // 0–100, null quando dados insuficientes
  evidence: string[];
  /** Quantos sinais reais foram usados. */
  signals: number;
}

export interface EnrichedOffer extends Offer {
  trust: TrustAssessment;
  /** Índice de custo-benefício 0–100 (null se sem dados suficientes). */
  value: number | null;
  /** Grupo de produto equivalente (deduplicação entre anúncios/plataformas). */
  groupId: string;
}

export type SourceState = "idle" | "loading" | "ok" | "error" | "not_configured" | "budget_exceeded" | "rate_limited";

export interface SourceLimitation {
  code: string;
  message: string;
}

export interface SourceMeta {
  source: SourceId;
  state: SourceState;
  /** Total que a plataforma declara ter (quando informa). */
  totalAvailable: number | null;
  /** Resultados reais retornados nesta página. */
  returned: number;
  page: number;
  hasMore: boolean;
  cached: boolean;
  fetchedAt: string | null;
  durationMs: number | null;
  /** Modo/endpoint efetivamente usado (ex.: "catalog"), para auditoria. */
  mode: string | null;
  limitations: SourceLimitation[];
  error: { code: string; message: string } | null;
}

/** Eventos NDJSON emitidos por /api/search */
export type SearchEvent =
  | { type: "start"; query: string; sources: SourceId[]; page: number }
  | { type: "source_loading"; source: SourceId }
  | { type: "source_result"; meta: SourceMeta; offers: Offer[] }
  | { type: "done"; elapsedMs: number };
