import "server-only";
import crypto from "node:crypto";
import type { Offer } from "@/lib/core/types";
import { emptySeller, emptyShipping, finalizeOffer, toInt, toMoney, toRatio } from "@/lib/core/normalize";
import { httpJson, SourceError } from "@/lib/server/http";
import { acquire, pauseSource, recordUsage } from "@/lib/server/limits";
import type { AdapterSearchResult, MarketplaceAdapter, SearchParams } from "./types";

/**
 * AliExpress — Open Platform, Affiliate API: método `aliexpress.affiliate.product.query`.
 * Gateway: https://api-sg.aliexpress.com/sync (POST form-urlencoded).
 * Assinatura (padrão "md5", como no SDK oficial em Python):
 *   MD5( secret + concat(sorted(key+value)) + secret ) em hexadecimal maiúsculo.
 * Alternativa "sha256" (ALIEXPRESS_SIGN_METHOD=sha256): HMAC-SHA256(secret, concat(sorted(key+value))).
 */

const ID = "aliexpress";
const METHOD = "aliexpress.affiliate.product.query";

const SORT: Record<string, string | null> = {
  relevance: null,
  price_asc: "SALE_PRICE_ASC",
  price_desc: "SALE_PRICE_DESC",
  best_sellers: "LAST_VOLUME_DESC",
};

export function signAliExpress(params: Record<string, string>, secret: string, method: "md5" | "sha256"): string {
  const base = Object.keys(params)
    .filter((k) => k !== "sign" && params[k] !== undefined && params[k] !== "")
    .sort()
    .map((k) => k + params[k])
    .join("");
  if (method === "sha256") return crypto.createHmac("sha256", secret).update(base, "utf8").digest("hex").toUpperCase();
  return crypto.createHash("md5").update(secret + base + secret, "utf8").digest("hex").toUpperCase();
}

export interface AliProduct {
  product_id: number | string;
  product_title: string;
  product_main_image_url?: string;
  product_detail_url?: string;
  promotion_link?: string;
  target_sale_price?: string | number;
  target_original_price?: string | number;
  target_sale_price_currency?: string;
  target_original_price_currency?: string;
  sale_price?: string | number;
  sale_price_currency?: string;
  discount?: string;
  evaluate_rate?: string;
  lastest_volume?: number | string;
  shop_id?: number | string;
  shop_name?: string;
  shop_url?: string;
  ship_to_days?: string | number;
  first_level_category_name?: string;
  second_level_category_name?: string;
}

export function mapAliProduct(p: AliProduct, fetchedAt: string): Offer | null {
  // Só aceitamos preços já convertidos para BRL pela própria plataforma (target_currency=BRL).
  const cur = p.target_sale_price_currency ?? null;
  if (cur !== "BRL") return null;
  const price = toMoney(p.target_sale_price);
  if (price === null || price <= 0) return null;
  const original = p.target_original_price_currency === undefined || p.target_original_price_currency === "BRL" ? toMoney(p.target_original_price) : null;
  const seller = emptySeller();
  seller.id = p.shop_id !== undefined ? String(p.shop_id) : null;
  seller.name = p.shop_name ?? null;
  const shipping = emptyShipping();
  const days = toInt(p.ship_to_days);
  if (days !== null && days > 0) shipping.maxDays = days;
  shipping.note = "Compra internacional: impostos de importação podem não estar incluídos";
  const id = String(p.product_id);
  return finalizeOffer({
    key: `aliexpress:${id}`,
    source: "aliexpress",
    listingId: id,
    title: p.product_title,
    imageUrl: p.product_main_image_url ?? null,
    url: p.product_detail_url || `https://pt.aliexpress.com/item/${id}.html`,
    affiliateUrl: p.promotion_link ?? null,
    price,
    priceMax: null,
    originalPrice: original,
    platformDiscount: toRatio(p.discount),
    currency: "BRL",
    shipping,
    rating: null,
    ratingCount: null,
    positiveRate: toRatio(p.evaluate_rate),
    sold: toInt(p.lastest_volume),
    seller,
    condition: null,
    sponsored: null,
    identifiers: [],
    category: p.second_level_category_name ?? p.first_level_category_name ?? null,
    fetchedAt,
  });
}

interface AliResp {
  error_response?: { code?: string | number; msg?: string; sub_code?: string; sub_msg?: string };
  aliexpress_affiliate_product_query_response?: {
    resp_result?: {
      resp_code?: number;
      resp_msg?: string;
      result?: {
        current_page_no?: number;
        current_record_count?: number;
        total_record_count?: number;
        products?: { product?: AliProduct[] };
      };
    };
  };
}

export function parseAliResponse(d: AliResp): { products: AliProduct[]; total: number | null; count: number } {
  if (d.error_response) {
    const e = d.error_response;
    const msg = `${e.msg ?? "erro"}${e.sub_msg ? ` — ${e.sub_msg}` : ""} (${e.code ?? "?"}${e.sub_code ? `/${e.sub_code}` : ""})`;
    if (String(e.code) === "7" || /limit|frequency|throttl/i.test(msg)) throw new SourceError("rate_limited", `AliExpress: ${msg}`, 429, 60_000);
    if (/sign|appkey|app_key|session|permission|auth/i.test(msg)) throw new SourceError("auth", `AliExpress: ${msg}`);
    throw new SourceError("upstream", `AliExpress: ${msg}`);
  }
  const rr = d.aliexpress_affiliate_product_query_response?.resp_result;
  if (!rr) throw new SourceError("bad_response", "AliExpress: resposta sem resp_result");
  // resp_code 200 = OK; 405 = nenhum resultado
  if (rr.resp_code === 405) return { products: [], total: 0, count: 0 };
  if (rr.resp_code !== undefined && rr.resp_code !== 200) throw new SourceError("upstream", `AliExpress: ${rr.resp_msg ?? "erro"} (${rr.resp_code})`);
  const r = rr.result;
  const products = r?.products?.product ?? [];
  return { products, total: r?.total_record_count ?? null, count: r?.current_record_count ?? products.length };
}

export const aliExpressAdapter: MarketplaceAdapter = {
  id: "aliexpress",
  label: "AliExpress",
  rate: { perSecond: 3, burst: 10 },
  capabilities: {
    unavailableFields: ["frete", "nota em estrelas (apenas % positivo)", "nº de avaliações", "reputação da loja", "condição", "patrocinado", "impostos de importação"],
    nativeSorts: ["relevance", "price_asc", "price_desc", "best_sellers"],
    maxPageSize: 50,
    coverage: "Produtos do programa de afiliados AliExpress (Portals), preços convertidos para BRL e envio ao Brasil.",
  },
  config() {
    const missing = ["ALIEXPRESS_APP_KEY", "ALIEXPRESS_APP_SECRET", "ALIEXPRESS_TRACKING_ID"].filter((k) => !process.env[k]);
    return {
      configured: missing.length === 0,
      missing,
      howTo: "Crie um app do tipo Affiliate em openservice.aliexpress.com e um Tracking ID em portals.aliexpress.com.",
    };
  },
  async search(p): Promise<AdapterSearchResult> {
    const key = process.env.ALIEXPRESS_APP_KEY;
    const secret = process.env.ALIEXPRESS_APP_SECRET;
    const tracking = process.env.ALIEXPRESS_TRACKING_ID;
    if (!key || !secret || !tracking) throw new SourceError("not_configured", "Credenciais do AliExpress não configuradas");
    if (!(await acquire(ID))) throw new SourceError("rate_limited", "Limite local de requisições do AliExpress");
    const signMethod = process.env.ALIEXPRESS_SIGN_METHOD === "sha256" ? "sha256" : "md5";
    const pageSize = Math.min(p.pageSize, 50);
    const params: Record<string, string> = {
      app_key: key,
      method: METHOD,
      timestamp: String(Date.now()),
      sign_method: signMethod,
      format: "json",
      v: "2.0",
      keywords: p.query,
      page_no: String(p.page),
      page_size: String(pageSize),
      target_currency: "BRL",
      target_language: "PT",
      ship_to_country: "BR",
      tracking_id: tracking,
    };
    const sort = SORT[p.sort];
    if (sort) params.sort = sort;
    params.sign = signAliExpress(params, secret, signMethod);
    recordUsage(ID, "requests");
    const gateway = process.env.ALIEXPRESS_GATEWAY || "https://api-sg.aliexpress.com/sync";
    const { data } = await httpJson<AliResp>(gateway, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
      body: new URLSearchParams(params).toString(),
    });
    let parsed;
    try {
      parsed = parseAliResponse(data);
    } catch (e) {
      if (e instanceof SourceError && e.code === "rate_limited") pauseSource(ID, 60_000);
      throw e;
    }
    const fetchedAt = new Date().toISOString();
    const offers = parsed.products.map((x) => mapAliProduct(x, fetchedAt)).filter((x): x is Offer => !!x);
    const dropped = parsed.products.length - offers.length;
    const limitations = [
      { code: "ali_affiliate_scope", message: "Somente produtos do programa de afiliados AliExpress." },
      { code: "ali_no_shipping", message: "A API não informa o valor do frete; total estimado indisponível." },
      { code: "ali_taxes", message: "Preços podem não incluir impostos de importação (Remessa Conforme/ICMS)." },
      { code: "ali_rating", message: "AliExpress informa % de avaliações positivas, não nota em estrelas." },
    ];
    if (dropped > 0) limitations.push({ code: "ali_currency", message: `${dropped} itens descartados por não virem cotados em BRL.` });
    return {
      offers,
      totalAvailable: parsed.total,
      hasMore: parsed.total !== null ? p.page * pageSize < parsed.total : parsed.count === pageSize,
      mode: "affiliate_product_query",
      limitations,
    };
  },
};
