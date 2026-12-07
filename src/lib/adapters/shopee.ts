import "server-only";
import crypto from "node:crypto";
import type { Offer } from "@/lib/core/types";
import { emptySeller, emptyShipping, finalizeOffer, toInt, toMoney, toRating, toRatio } from "@/lib/core/normalize";
import { httpJson, SourceError } from "@/lib/server/http";
import { acquire, pauseSource, recordUsage } from "@/lib/server/limits";
import type { AdapterSearchResult, MarketplaceAdapter, SearchParams } from "./types";

/**
 * Shopee — Affiliate Open API (GraphQL), único acesso oficial de BUSCA de produtos.
 * (A Shopee Open Platform é restrita a vendedores gerenciando a própria loja.)
 *
 * Endpoint: https://open-api.affiliate.shopee.com.br/graphql
 * Auth: Authorization: SHA256 Credential={AppId}, Timestamp={ts}, Signature={sha256(AppId+ts+payload+Secret)}
 * Query: productOfferV2(keyword, sortType, page, limit)
 */

const ID = "shopee";

/** sortType da productOfferV2: 1 relevância, 2 mais vendidos, 3 maior preço, 4 menor preço, 5 maior comissão */
const SORT_TYPE: Record<string, number> = { relevance: 1, best_sellers: 2, price_desc: 3, price_asc: 4 };

const SHOP_TYPE: Record<number, { label: string; score: number; official?: boolean }> = {
  1: { label: "Shopee Mall (loja oficial)", score: 1, official: true },
  2: { label: "Indicado (Star)", score: 0.85 },
  4: { label: "Indicado+ (Star+)", score: 0.9 },
};

export function signShopee(appId: string, timestamp: number, payload: string, secret: string): string {
  return crypto.createHash("sha256").update(`${appId}${timestamp}${payload}${secret}`).digest("hex");
}

export function buildQuery(p: SearchParams): string {
  const limit = Math.min(Math.max(p.pageSize, 1), 50);
  return `{
  productOfferV2(keyword: ${JSON.stringify(p.query)}, sortType: ${SORT_TYPE[p.sort] ?? 1}, page: ${p.page}, limit: ${limit}) {
    nodes {
      itemId shopId productName imageUrl productLink offerLink
      priceMin priceMax priceDiscountRate ratingStar sales
      shopName shopType productCatIds
    }
    pageInfo { page limit hasNextPage }
  }
}`;
}

export interface ShopeeNode {
  itemId: number | string;
  shopId: number | string;
  productName: string;
  imageUrl?: string | null;
  productLink?: string | null;
  offerLink?: string | null;
  priceMin?: string | number | null;
  priceMax?: string | number | null;
  priceDiscountRate?: number | null;
  ratingStar?: string | number | null;
  sales?: number | null;
  shopName?: string | null;
  shopType?: number[] | null;
  productCatIds?: number[] | null;
}

export function mapShopeeNode(n: ShopeeNode, fetchedAt: string): Offer | null {
  const price = toMoney(n.priceMin);
  if (price === null || price <= 0) return null;
  const priceMax = toMoney(n.priceMax);
  const seller = emptySeller();
  seller.id = String(n.shopId);
  seller.name = n.shopName ?? null;
  const types = n.shopType ?? [];
  const best = types.map((t) => SHOP_TYPE[t]).filter(Boolean).sort((a, b) => b.score - a.score)[0];
  if (best) {
    seller.reputationLabel = best.label;
    seller.reputationScore = best.score;
  }
  // shopType presente: 1 → Mall. Sem 1 → não é Mall (afirmação da plataforma). Ausente → desconhecido.
  seller.official = n.shopType ? types.includes(1) : null;

  const canonical = `https://shopee.com.br/product/${n.shopId}/${n.itemId}`;
  return finalizeOffer({
    key: `shopee:${n.shopId}.${n.itemId}`,
    source: "shopee",
    listingId: `${n.shopId}.${n.itemId}`,
    title: n.productName,
    imageUrl: n.imageUrl ?? null,
    url: n.productLink || canonical,
    affiliateUrl: n.offerLink ?? null,
    price,
    priceMax: priceMax !== null && priceMax > price ? priceMax : null,
    originalPrice: null,
    platformDiscount: n.priceDiscountRate ? toRatio(n.priceDiscountRate) : null,
    currency: "BRL",
    shipping: emptyShipping(),
    rating: toRating(n.ratingStar),
    ratingCount: null,
    positiveRate: null,
    sold: toInt(n.sales),
    seller,
    condition: null,
    sponsored: null,
    identifiers: [],
    category: null,
    fetchedAt,
  });
}

interface GqlResp {
  data?: { productOfferV2?: { nodes: ShopeeNode[]; pageInfo?: { page: number; limit: number; hasNextPage: boolean } } } | null;
  errors?: { message: string; extensions?: { code?: number; message?: string } }[];
}

export const shopeeAdapter: MarketplaceAdapter = {
  id: "shopee",
  label: "Shopee",
  rate: { perSecond: 2, burst: 10 },
  capabilities: {
    unavailableFields: ["frete", "prazo de entrega", "nº de avaliações", "preço anterior (apenas % de desconto)", "condição", "país de origem", "patrocinado"],
    nativeSorts: ["relevance", "price_asc", "price_desc", "best_sellers"],
    maxPageSize: 50,
    coverage: "Produtos elegíveis ao programa de afiliados Shopee Brasil (a grande maioria dos anúncios com comissão ativa).",
  },
  config() {
    const missing = ["SHOPEE_AFFILIATE_APP_ID", "SHOPEE_AFFILIATE_SECRET"].filter((k) => !process.env[k]);
    return {
      configured: missing.length === 0,
      missing,
      howTo: "Cadastre-se em affiliate.shopee.com.br, solicite acesso à Open API e copie AppId e Secret.",
    };
  },
  async search(p): Promise<AdapterSearchResult> {
    const appId = process.env.SHOPEE_AFFILIATE_APP_ID;
    const secret = process.env.SHOPEE_AFFILIATE_SECRET;
    if (!appId || !secret) throw new SourceError("not_configured", "Credenciais da Shopee Affiliate não configuradas");
    if (!(await acquire(ID))) throw new SourceError("rate_limited", "Limite local de requisições da Shopee");
    const endpoint = process.env.SHOPEE_AFFILIATE_ENDPOINT || "https://open-api.affiliate.shopee.com.br/graphql";
    const payload = JSON.stringify({ query: buildQuery(p) });
    const ts = Math.floor(Date.now() / 1000);
    recordUsage(ID, "requests");
    const { data } = await httpJson<GqlResp>(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `SHA256 Credential=${appId}, Timestamp=${ts}, Signature=${signShopee(appId, ts, payload, secret)}`,
      },
      body: payload,
    });
    if (data.errors?.length) {
      const e = data.errors[0];
      const code = e.extensions?.code;
      const msg = e.extensions?.message || e.message;
      if (code === 10030) {
        pauseSource(ID, 60_000);
        throw new SourceError("rate_limited", `Shopee: limite de requisições (10030) — ${msg}`, 429, 60_000);
      }
      if (code === 10020 || /signature|credential|auth/i.test(msg))
        throw new SourceError("auth", `Shopee: autenticação recusada (${code}) — ${msg}`);
      throw new SourceError("upstream", `Shopee: ${msg}${code ? ` (${code})` : ""}`);
    }
    const res = data.data?.productOfferV2;
    if (!res) throw new SourceError("bad_response", "Shopee: resposta sem productOfferV2");
    const fetchedAt = new Date().toISOString();
    const offers = res.nodes.map((n) => mapShopeeNode(n, fetchedAt)).filter((x): x is Offer => !!x);
    return {
      offers,
      totalAvailable: null,
      hasMore: !!res.pageInfo?.hasNextPage,
      mode: "affiliate_graphql",
      limitations: [
        { code: "shopee_affiliate_scope", message: "Somente produtos participantes do programa de afiliados Shopee." },
        { code: "shopee_no_shipping", message: "A API de afiliados não informa frete nem prazo; total estimado indisponível." },
        { code: "shopee_no_total", message: "A Shopee não informa o total de resultados; apenas se há próxima página." },
      ],
    };
  },
};
