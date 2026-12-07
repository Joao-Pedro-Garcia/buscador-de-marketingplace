import "server-only";
import type { Offer, SourceLimitation } from "@/lib/core/types";
import { emptySeller, emptyShipping, finalizeOffer, toInt, toMoney } from "@/lib/core/normalize";
import { httpJson, SourceError } from "@/lib/server/http";
import { cacheGet, cacheSet } from "@/lib/server/cache";
import { getDb } from "@/lib/server/db";
import { acquire, recordUsage } from "@/lib/server/limits";
import type { AdapterSearchResult, MarketplaceAdapter, SearchParams } from "./types";

/**
 * Mercado Livre — API oficial (https://api.mercadolibre.com).
 *
 * Estratégia:
 *  1. GET /sites/{SITE}/search?q=…  (busca geral de anúncios) com Bearer token.
 *     Desde 2025 este endpoint passou a responder 403 para muitos apps; nesse caso:
 *  2. Fallback para o catálogo: GET /products/search?status=active&site_id=…&q=…
 *     e, para cada produto, GET /products/{id}/items (anúncios que competem no catálogo).
 *  Reputação: GET /users/{seller_id} (cache 24 h por vendedor).
 */

const API = "https://api.mercadolibre.com";
const ID = "mercadolivre";

const REP_LEVEL: Record<string, number> = {
  "5_green": 1,
  "4_light_green": 0.8,
  "3_yellow": 0.55,
  "2_orange": 0.3,
  "1_red": 0.1,
};
const REP_LABEL: Record<string, string> = {
  "5_green": "Verde (máxima)",
  "4_light_green": "Verde-claro",
  "3_yellow": "Amarela",
  "2_orange": "Laranja",
  "1_red": "Vermelha",
};
const POWER: Record<string, string> = { platinum: "MercadoLíder Platinum", gold: "MercadoLíder Gold", silver: "MercadoLíder" };

function site() {
  return process.env.ML_SITE_ID || "MLB";
}

// ------------------------------------------------------------------ OAuth

async function getToken(): Promise<string> {
  const db = getDb();
  const row = db.prepare("SELECT value FROM kv WHERE key = 'ml_token'").get() as { value: string } | undefined;
  if (row) {
    const t = JSON.parse(row.value) as { access_token: string; expires_at: number };
    if (t.expires_at > Date.now() + 60_000) return t.access_token;
  }
  const { ML_CLIENT_ID: cid, ML_CLIENT_SECRET: secret } = process.env;
  const storedRefresh = (db.prepare("SELECT value FROM kv WHERE key = 'ml_refresh'").get() as { value: string } | undefined)?.value;
  const refresh = storedRefresh || process.env.ML_REFRESH_TOKEN;

  if (cid && secret && refresh) {
    const body = new URLSearchParams({ grant_type: "refresh_token", client_id: cid, client_secret: secret, refresh_token: refresh });
    const { data } = await httpJson<{ access_token: string; expires_in: number; refresh_token?: string }>(`${API}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      retries: 1,
    }).catch((e: SourceError) => {
      throw new SourceError("auth", `Falha ao renovar token do Mercado Livre: ${e.message}`, e.status);
    });
    recordUsage(ID, "requests");
    saveToken(data.access_token, data.expires_in);
    // O refresh_token do ML é de uso único: persistimos o novo.
    if (data.refresh_token) db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES ('ml_refresh', ?)").run(data.refresh_token);
    return data.access_token;
  }
  if (process.env.ML_ACCESS_TOKEN) return process.env.ML_ACCESS_TOKEN;
  if (cid && secret) {
    // Token de aplicação (client_credentials). Pode não ser aceito em todos os endpoints.
    const body = new URLSearchParams({ grant_type: "client_credentials", client_id: cid, client_secret: secret });
    const { data } = await httpJson<{ access_token: string; expires_in: number }>(`${API}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      retries: 1,
    });
    recordUsage(ID, "requests");
    saveToken(data.access_token, data.expires_in);
    return data.access_token;
  }
  throw new SourceError("not_configured", "Credenciais do Mercado Livre não configuradas");
}

function saveToken(token: string, expiresIn: number) {
  getDb()
    .prepare("INSERT OR REPLACE INTO kv (key, value) VALUES ('ml_token', ?)")
    .run(JSON.stringify({ access_token: token, expires_at: Date.now() + (expiresIn || 21600) * 1000 }));
}

async function mlGet<T>(path: string): Promise<T> {
  if (!(await acquire(ID))) throw new SourceError("rate_limited", "Limite local de requisições do Mercado Livre");
  const token = await getToken();
  recordUsage(ID, "requests");
  try {
    const { data } = await httpJson<T>(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    return data;
  } catch (e) {
    if (e instanceof SourceError && e.code === "auth") getDb().prepare("DELETE FROM kv WHERE key = 'ml_token'").run();
    throw e;
  }
}

// ------------------------------------------------------------------ mapeamento (puro, testável)

export interface MLSearchItem {
  id: string;
  title: string;
  price: number;
  original_price?: number | null;
  currency_id: string;
  permalink: string;
  thumbnail?: string;
  condition?: string;
  sold_quantity?: number;
  official_store_id?: number | null;
  official_store_name?: string | null;
  seller?: { id: number; nickname?: string };
  shipping?: { free_shipping?: boolean; logistic_type?: string };
  attributes?: { id: string; value_name?: string | null }[];
  catalog_product_id?: string | null;
  seller_address?: { country?: { id?: string } };
  tags?: string[];
}

export interface MLUser {
  id: number;
  nickname?: string;
  seller_reputation?: {
    level_id?: string | null;
    power_seller_status?: string | null;
    transactions?: { total?: number; completed?: number; ratings?: { positive?: number; negative?: number; neutral?: number } };
  };
}

export function hiResImage(url?: string | null): string | null {
  if (!url) return null;
  return url.replace(/^http:/, "https:").replace(/-I\.(jpg|webp)$/, "-O.$1");
}

export function mapSeller(id: number | null | undefined, user: MLUser | null, officialStore: string | null | undefined, officialId?: number | null) {
  const s = emptySeller();
  s.id = id ? String(id) : null;
  s.name = officialStore || user?.nickname || null;
  // official_store_id: número = loja oficial; null = explicitamente não oficial; ausente = desconhecido
  s.official = officialId ? true : officialId === null ? false : null;
  const rep = user?.seller_reputation;
  if (rep) {
    const level = rep.level_id ?? null;
    if (level && REP_LEVEL[level] !== undefined) {
      s.reputationScore = REP_LEVEL[level];
      s.reputationLabel = [REP_LABEL[level], rep.power_seller_status ? POWER[rep.power_seller_status] : null].filter(Boolean).join(" · ");
    } else if (rep.power_seller_status && POWER[rep.power_seller_status]) {
      s.reputationLabel = POWER[rep.power_seller_status];
    }
    const t = rep.transactions;
    if (t?.completed !== undefined) s.totalSales = toInt(t.completed);
    else if (t?.total !== undefined) s.totalSales = toInt(t.total);
    const r = t?.ratings;
    // O ML informa ratings como frações (0–1) do total
    if (r && typeof r.positive === "number" && (t?.total ?? 0) > 0) s.positiveRate = r.positive > 1 ? r.positive / 100 : r.positive;
  }
  return s;
}

export function mapSearchItem(it: MLSearchItem, user: MLUser | null, fetchedAt: string): Offer | null {
  if (it.currency_id !== "BRL") return null;
  const price = toMoney(it.price);
  if (price === null || price <= 0) return null;
  const shipping = emptyShipping();
  if (it.shipping?.free_shipping === true) {
    shipping.free = true;
    shipping.cost = 0;
  } else if (it.shipping?.free_shipping === false) {
    shipping.free = false;
    shipping.note = "Frete pago — valor depende do CEP";
  }
  if (it.shipping?.logistic_type === "fulfillment") shipping.note = "Full (estoque no centro do ML)";
  shipping.originCountry = it.seller_address?.country?.id ?? null;
  const ids: string[] = [];
  for (const a of it.attributes ?? []) {
    if ((a.id === "GTIN" || a.id === "MPN" || a.id === "MODEL") && a.value_name) ids.push(`${a.id.toLowerCase()}:${a.value_name}`);
  }
  if (it.catalog_product_id) ids.push(`mlcat:${it.catalog_product_id}`);
  return finalizeOffer({
    key: `mercadolivre:${it.id}`,
    source: "mercadolivre",
    listingId: it.id,
    title: it.title,
    imageUrl: hiResImage(it.thumbnail),
    url: it.permalink,
    affiliateUrl: null,
    price,
    priceMax: null,
    originalPrice: toMoney(it.original_price ?? null),
    currency: "BRL",
    shipping,
    rating: null,
    ratingCount: null,
    positiveRate: null,
    sold: it.sold_quantity !== undefined ? toInt(it.sold_quantity) : null,
    seller: mapSeller(it.seller?.id, user, it.official_store_name, it.official_store_id),
    condition: it.condition === "new" ? "new" : it.condition === "used" ? "used" : it.condition === "refurbished" ? "refurbished" : null,
    sponsored: null,
    identifiers: ids,
    category: null,
    fetchedAt,
  });
}

/** URL canônica de anúncio a partir do ID (MLB123 → produto.mercadolivre.com.br/MLB-123). */
export function itemUrl(itemId: string): string {
  const m = /^([A-Z]{3})(\d+)$/.exec(itemId);
  return m ? `https://produto.mercadolivre.com.br/${m[1]}-${m[2]}` : `https://www.mercadolivre.com.br/`;
}

// ------------------------------------------------------------------ adapter

async function getUsers(ids: number[]): Promise<Map<number, MLUser>> {
  const out = new Map<number, MLUser>();
  const todo: number[] = [];
  for (const id of ids) {
    const c = cacheGet<MLUser>(`ml:user:${id}`);
    if (c) out.set(id, c.value);
    else todo.push(id);
  }
  await Promise.all(
    todo.slice(0, 20).map(async (id) => {
      try {
        const u = await mlGet<MLUser>(`/users/${id}`);
        cacheSet(`ml:user:${id}`, u, 86400);
        out.set(id, u);
      } catch {
        /* reputação indisponível para este vendedor — fica null */
      }
    }),
  );
  return out;
}

const SORT: Record<string, string | null> = { relevance: null, price_asc: "price_asc", price_desc: "price_desc", best_sellers: null };

async function searchSite(p: SearchParams): Promise<AdapterSearchResult> {
  const limit = Math.min(p.pageSize, 50);
  const offset = (p.page - 1) * limit;
  const qs = new URLSearchParams({ q: p.query, limit: String(limit), offset: String(offset) });
  const sort = SORT[p.sort];
  if (sort) qs.set("sort", sort);
  const data = await mlGet<{ paging?: { total?: number; primary_results?: number }; results: MLSearchItem[] }>(
    `/sites/${site()}/search?${qs}`,
  );
  const fetchedAt = new Date().toISOString();
  const sellerIds = [...new Set(data.results.map((r) => r.seller?.id).filter((x): x is number => !!x))];
  const users = await getUsers(sellerIds);
  const offers = data.results
    .map((r) => mapSearchItem(r, r.seller?.id ? users.get(r.seller.id) ?? null : null, fetchedAt))
    .filter((x): x is Offer => !!x);
  const total = data.paging?.total ?? null;
  const limitations: SourceLimitation[] = [
    { code: "ml_no_rating", message: "A busca do Mercado Livre não retorna nota/nº de avaliações do produto." },
    { code: "ml_shipping_cep", message: "Frete pago só é calculado com CEP; aqui aparece apenas quando é grátis." },
  ];
  if (sellerIds.length > 20) limitations.push({ code: "ml_seller_cap", message: "Reputação consultada para até 20 vendedores por página (controle de custo)." });
  if (total !== null && total > 1000) limitations.push({ code: "ml_offset_cap", message: "A API limita a paginação a ~1.000 resultados por busca." });
  return { offers, totalAvailable: total, hasMore: offset + limit < Math.min(total ?? 0, 1000), mode: "sites_search", limitations };
}

interface MLProduct {
  id: string;
  name: string;
  pictures?: { url?: string; secure_url?: string }[];
  attributes?: { id: string; value_name?: string | null }[];
}
interface MLProductItem {
  item_id: string;
  price: number;
  original_price?: number | null;
  currency_id: string;
  seller_id?: number;
  official_store_id?: number | null;
  condition?: string;
  shipping?: { free_shipping?: boolean; logistic_type?: string };
  sold_quantity?: number;
}

async function searchCatalog(p: SearchParams): Promise<AdapterSearchResult> {
  const limit = 10; // produtos de catálogo por página (cada um gera 1 chamada extra)
  const offset = (p.page - 1) * limit;
  const qs = new URLSearchParams({ status: "active", site_id: site(), q: p.query, limit: String(limit), offset: String(offset) });
  const data = await mlGet<{ paging?: { total?: number }; results: MLProduct[] }>(`/products/search?${qs}`);
  const fetchedAt = new Date().toISOString();
  const perProduct = await Promise.all(
    data.results.map(async (prod) => {
      try {
        const items = await mlGet<{ results: MLProductItem[] }>(`/products/${prod.id}/items?limit=5`);
        return { prod, items: items.results ?? [] };
      } catch {
        return { prod, items: [] as MLProductItem[] };
      }
    }),
  );
  const sellerIds = [...new Set(perProduct.flatMap((x) => x.items.map((i) => i.seller_id)).filter((x): x is number => !!x))];
  const users = await getUsers(sellerIds);
  const offers: Offer[] = [];
  for (const { prod, items } of perProduct) {
    for (const it of items) {
      const user = it.seller_id ? users.get(it.seller_id) ?? null : null;
      const o = mapSearchItem(
        {
          id: it.item_id,
          title: prod.name,
          price: it.price,
          original_price: it.original_price,
          currency_id: it.currency_id,
          permalink: itemUrl(it.item_id),
          thumbnail: prod.pictures?.[0]?.secure_url ?? prod.pictures?.[0]?.url,
          condition: it.condition,
          sold_quantity: it.sold_quantity,
          official_store_id: it.official_store_id,
          seller: it.seller_id ? { id: it.seller_id, nickname: user?.nickname } : undefined,
          shipping: it.shipping,
          attributes: prod.attributes,
          catalog_product_id: prod.id,
        },
        user,
        fetchedAt,
      );
      if (o) offers.push(o);
    }
  }
  const total = data.paging?.total ?? null;
  return {
    offers,
    totalAvailable: total,
    hasMore: total !== null ? offset + limit < total : data.results.length === limit,
    mode: "catalog",
    limitations: [
      {
        code: "ml_catalog_mode",
        message:
          "Busca geral (/sites/search) negada pelo Mercado Livre para este app (HTTP 403). Usando o catálogo oficial: só aparecem anúncios vinculados a produtos de catálogo (até 5 por produto).",
      },
      { code: "ml_no_rating", message: "Nota/nº de avaliações não são retornados nesta consulta." },
      { code: "ml_shipping_cep", message: "Frete pago só é calculado com CEP; aqui aparece apenas quando é grátis." },
    ],
  };
}

export const mercadoLivreAdapter: MarketplaceAdapter = {
  id: "mercadolivre",
  label: "Mercado Livre",
  rate: { perSecond: 8, burst: 30 },
  capabilities: {
    unavailableFields: ["avaliação do produto", "nº de avaliações", "prazo de entrega", "frete pago (sem CEP)", "anúncio patrocinado"],
    nativeSorts: ["relevance", "price_asc", "price_desc"],
    maxPageSize: 50,
    coverage:
      "API oficial. Busca geral cobre todo o marketplace quando liberada; caso contrário, catálogo de produtos (subconjunto).",
  },
  config() {
    const e = process.env;
    const hasOauth = !!(e.ML_CLIENT_ID && e.ML_CLIENT_SECRET);
    const configured = hasOauth || !!e.ML_ACCESS_TOKEN;
    const missing = configured
      ? []
      : ["ML_CLIENT_ID", "ML_CLIENT_SECRET", "ML_REFRESH_TOKEN (ou ML_ACCESS_TOKEN)"];
    return {
      configured,
      missing,
      howTo: "Crie um app em developers.mercadolivre.com.br/devcenter e gere um refresh_token (OAuth authorization_code).",
    };
  },
  async search(p) {
    const modeKey = "ml:search_mode";
    const forced = cacheGet<string>(modeKey)?.value;
    if (forced !== "catalog") {
      try {
        return await searchSite(p);
      } catch (e) {
        if (!(e instanceof SourceError && e.code === "forbidden")) throw e;
        cacheSet(modeKey, "catalog", 6 * 3600); // evita gastar requisições em 403 repetidos
      }
    }
    return searchCatalog(p);
  },
};
