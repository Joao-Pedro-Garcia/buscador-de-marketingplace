import crypto from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Fixtures abaixo têm o FORMATO das respostas oficiais; não são dados reais exibidos ao usuário.
beforeAll(() => {
  process.env.DATABASE_PATH = ":memory:";
});
afterEach(() => vi.unstubAllGlobals());

describe("assinaturas", () => {
  it("Shopee: sha256(appId+ts+payload+secret)", async () => {
    const { signShopee } = await import("@/lib/adapters/shopee");
    const expected = crypto.createHash("sha256").update("123" + "1700000000" + '{"query":"{}"}' + "s3cr3t").digest("hex");
    expect(signShopee("123", 1700000000, '{"query":"{}"}', "s3cr3t")).toBe(expected);
  });
  it("AliExpress md5: secret + pares ordenados + secret, maiúsculo", async () => {
    const { signAliExpress } = await import("@/lib/adapters/aliexpress");
    const sig = signAliExpress({ b: "2", a: "1", sign: "x" }, "S", "md5");
    expect(sig).toBe(crypto.createHash("md5").update("Sa1b2S").digest("hex").toUpperCase());
    expect(signAliExpress({ b: "2", a: "1" }, "S", "sha256")).toBe(crypto.createHmac("sha256", "S").update("a1b2").digest("hex").toUpperCase());
  });
  it("Shopee: keyword é escapada na query GraphQL", async () => {
    const { buildQuery } = await import("@/lib/adapters/shopee");
    const q = buildQuery({ query: 'lego "red bull"\\', page: 2, pageSize: 50, sort: "price_asc" });
    expect(q).toContain('keyword: "lego \\"red bull\\"\\\\"');
    expect(q).toContain("sortType: 4");
    expect(q).toContain("page: 2");
  });
});

describe("mapeamentos", () => {
  it("Mercado Livre: frete grátis, loja oficial, reputação", async () => {
    const { mapSearchItem } = await import("@/lib/adapters/mercadolivre");
    const o = mapSearchItem(
      {
        id: "MLB123",
        title: "LEGO 42206",
        price: 899.9,
        original_price: 999.9,
        currency_id: "BRL",
        permalink: "https://produto.mercadolivre.com.br/MLB-123",
        thumbnail: "http://http2.mlstatic.com/D_123-I.jpg",
        condition: "new",
        official_store_id: 77,
        official_store_name: "LEGO",
        seller: { id: 9 },
        shipping: { free_shipping: true },
      },
      { id: 9, nickname: "LEGO_OFICIAL", seller_reputation: { level_id: "5_green", power_seller_status: "platinum", transactions: { total: 1000, completed: 980, ratings: { positive: 0.97 } } } },
      "2026-01-01T00:00:00Z",
    )!;
    expect(o.imageUrl).toBe("https://http2.mlstatic.com/D_123-O.jpg");
    expect(o.totalPrice).toBe(899.9);
    expect(o.discount).toBeCloseTo(0.1, 2);
    expect(o.discountSource).toBe("computed");
    expect(o.seller.official).toBe(true);
    expect(o.seller.reputationScore).toBe(1);
    expect(o.seller.positiveRate).toBe(0.97);
    expect(o.rating).toBeNull();
  });
  it("Mercado Livre: frete pago fica desconhecido (sem inventar)", async () => {
    const { mapSearchItem } = await import("@/lib/adapters/mercadolivre");
    const o = mapSearchItem({ id: "MLB1", title: "x", price: 10, currency_id: "BRL", permalink: "u", shipping: { free_shipping: false } }, null, "t")!;
    expect(o.shipping.cost).toBeNull();
    expect(o.totalPrice).toBeNull();
    expect(o.seller.official).toBeNull();
    expect(mapSearchItem({ id: "MLB1", title: "x", price: 10, currency_id: "USD", permalink: "u" }, null, "t")).toBeNull();
  });
  it("Shopee: Mall = oficial; desconto informado pela plataforma", async () => {
    const { mapShopeeNode } = await import("@/lib/adapters/shopee");
    const o = mapShopeeNode(
      { itemId: 5, shopId: 7, productName: "Fone", priceMin: "49.90", priceMax: "59.90", priceDiscountRate: 20, ratingStar: "4.8", sales: 1200, shopName: "Loja", shopType: [1], offerLink: "https://s.shopee.com.br/x" },
      "t",
    )!;
    expect(o.price).toBe(49.9);
    expect(o.priceMax).toBe(59.9);
    expect(o.discount).toBe(0.2);
    expect(o.discountSource).toBe("platform");
    expect(o.originalPrice).toBeNull();
    expect(o.seller.official).toBe(true);
    expect(o.url).toBe("https://shopee.com.br/product/7/5");
    expect(o.affiliateUrl).toBe("https://s.shopee.com.br/x");
    expect(o.totalPrice).toBeNull();
  });
  it("AliExpress: exige BRL; evaluate_rate vira % positivo, não estrelas", async () => {
    const { mapAliProduct, parseAliResponse } = await import("@/lib/adapters/aliexpress");
    const o = mapAliProduct(
      { product_id: 1005, product_title: "Carretilha", target_sale_price: "120.50", target_sale_price_currency: "BRL", target_original_price: "241.00", discount: "50%", evaluate_rate: "96.5%", lastest_volume: 300, shop_id: 1, ship_to_days: "12" },
      "t",
    )!;
    expect(o.price).toBe(120.5);
    expect(o.discount).toBe(0.5);
    expect(o.positiveRate).toBeCloseTo(0.965);
    expect(o.rating).toBeNull();
    expect(o.shipping.maxDays).toBe(12);
    expect(mapAliProduct({ product_id: 1, product_title: "x", target_sale_price: "1", target_sale_price_currency: "USD" }, "t")).toBeNull();
    expect(() => parseAliResponse({ error_response: { code: 15, msg: "Invalid signature" } })).toThrow(/signature/);
    expect(parseAliResponse({ aliexpress_affiliate_product_query_response: { resp_result: { resp_code: 405, resp_msg: "No results" } } }).products).toEqual([]);
  });
});

describe("orquestração (fetch simulado)", () => {
  it("não configurado → estado claro, sem resultados inventados", async () => {
    delete process.env.SHOPEE_AFFILIATE_APP_ID;
    const { searchOne } = await import("@/lib/server/search");
    const r = await searchOne("shopee", { query: "lego", sources: ["shopee"], page: 1, sort: "relevance", refresh: false });
    expect(r.meta.state).toBe("not_configured");
    expect(r.offers).toEqual([]);
    expect(r.meta.error?.message).toContain("SHOPEE_AFFILIATE_APP_ID");
  });

  it("ML: 403 na busca geral → fallback para catálogo, com limitação informada; cache na 2ª chamada", async () => {
    process.env.ML_ACCESS_TOKEN = "tok";
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
      if (url.includes("/sites/MLB/search")) return json(403, { message: "forbidden" });
      if (url.includes("/products/search"))
        return json(200, { paging: { total: 1 }, results: [{ id: "MLB999", name: "LEGO 42206", pictures: [{ url: "https://http2.mlstatic.com/a.jpg" }] }] });
      if (url.includes("/products/MLB999/items"))
        return json(200, { results: [{ item_id: "MLB555", price: 700, currency_id: "BRL", seller_id: 3, official_store_id: null, shipping: { free_shipping: true }, condition: "new" }] });
      if (url.includes("/users/3")) return json(200, { id: 3, nickname: "VEND", seller_reputation: { level_id: "4_light_green" } });
      return json(404, {});
    });
    const { searchOne } = await import("@/lib/server/search");
    const req = { query: "lego 42206", sources: ["mercadolivre" as const], page: 1, sort: "relevance" as const, refresh: false };
    const r = await searchOne("mercadolivre", req);
    expect(r.meta.state).toBe("ok");
    expect(r.meta.mode).toBe("catalog");
    expect(r.meta.limitations.map((l) => l.code)).toContain("ml_catalog_mode");
    expect(r.offers[0].url).toBe("https://produto.mercadolivre.com.br/MLB-555");
    expect(r.offers[0].seller.name).toBe("VEND");
    expect(r.offers[0].seller.official).toBe(false);
    const n = calls.length;
    const r2 = await searchOne("mercadolivre", req);
    expect(r2.meta.cached).toBe(true);
    expect(calls.length).toBe(n);
    const { priceHistory } = await import("@/lib/server/search");
    expect(priceHistory(["mercadolivre:MLB555"])["mercadolivre:MLB555"]).toHaveLength(1);
  });

  it("erro de credencial é reportado de forma compreensível", async () => {
    process.env.ALIEXPRESS_APP_KEY = "k";
    process.env.ALIEXPRESS_APP_SECRET = "s";
    process.env.ALIEXPRESS_TRACKING_ID = "t";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ error_response: { code: 25, msg: "Invalid signature" } }), { status: 200 }));
    const { searchOne } = await import("@/lib/server/search");
    const r = await searchOne("aliexpress", { query: "carretilha", sources: ["aliexpress"], page: 1, sort: "relevance", refresh: true });
    expect(r.meta.state).toBe("error");
    expect(r.meta.error?.code).toBe("auth");
  });
});
