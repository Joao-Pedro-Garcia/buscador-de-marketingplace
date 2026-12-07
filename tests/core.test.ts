import { describe, expect, it } from "vitest";
import { emptySeller, emptyShipping, extractModelCodes, finalizeOffer, provenDiscount, toMoney, toRatio, toRating } from "@/lib/core/normalize";
import { assessTrust } from "@/lib/core/trust";
import { applyFilters, compareOffers, DEFAULT_FILTERS, enrich, sortOffers } from "@/lib/core/engine";
import { groupEquivalent } from "@/lib/core/dedupe";
import type { Offer } from "@/lib/core/types";

function offer(p: Partial<Offer> & { key: string; price: number }): Offer {
  const { key, price, ...rest } = p;
  const [source, listingId] = key.split(":");
  const base = finalizeOffer({
    key,
    source: source as Offer["source"],
    listingId,
    title: rest.title ?? "Produto",
    imageUrl: null,
    url: "https://example.invalid/" + listingId,
    affiliateUrl: null,
    price,
    priceMax: null,
    originalPrice: rest.originalPrice ?? null,
    currency: "BRL",
    shipping: rest.shipping ?? emptyShipping(),
    rating: rest.rating ?? null,
    ratingCount: rest.ratingCount ?? null,
    positiveRate: rest.positiveRate ?? null,
    sold: rest.sold ?? null,
    seller: rest.seller ?? emptySeller(),
    condition: rest.condition ?? null,
    sponsored: rest.sponsored ?? null,
    identifiers: rest.identifiers ?? [],
    category: null,
    fetchedAt: rest.fetchedAt ?? "2026-01-01T00:00:00Z",
  });
  return base;
}

describe("normalização", () => {
  it("converte valores monetários BR e US", () => {
    expect(toMoney("R$ 1.234,56")).toBe(1234.56);
    expect(toMoney("1234.5")).toBe(1234.5);
    expect(toMoney(99.999)).toBe(100);
    expect(toMoney("abc")).toBeNull();
    expect(toMoney(-1)).toBeNull();
  });
  it("converte percentuais", () => {
    expect(toRatio("97.5%")).toBeCloseTo(0.975);
    expect(toRatio(20)).toBeCloseTo(0.2);
    expect(toRatio("0.38")).toBeCloseTo(0.38);
    expect(toRatio(null)).toBeNull();
  });
  it("nota 0 significa sem avaliação", () => {
    expect(toRating("0")).toBeNull();
    expect(toRating("4.85")).toBe(4.85);
  });
  it("desconto só é comprovado com preço anterior maior", () => {
    expect(provenDiscount(80, 100)).toBe(0.2);
    expect(provenDiscount(100, 100)).toBeNull();
    expect(provenDiscount(100, null)).toBeNull();
  });
  it("total só existe quando frete é conhecido", () => {
    expect(offer({ key: "demo:a", price: 10 }).totalPrice).toBeNull();
    expect(offer({ key: "demo:a", price: 10, shipping: { ...emptyShipping(), free: true, cost: 0 } }).totalPrice).toBe(10);
    expect(offer({ key: "demo:a", price: 10, shipping: { ...emptyShipping(), free: false, cost: 5.5 } }).totalPrice).toBe(15.5);
  });
  it("lista campos ausentes", () => {
    expect(offer({ key: "demo:a", price: 10 }).missing).toContain("frete");
  });
  it("extrai códigos de modelo e ignora anos/unidades", () => {
    expect(extractModelCodes("LEGO Technic Oracle Red Bull Racing RB20 42206 (2025)")).toEqual(expect.arrayContaining(["42206", "rb20"]));
    expect(extractModelCodes("Pendrive 64gb usb3")).not.toContain("64gb");
  });
});

describe("confiabilidade", () => {
  it("sem evidência = poucos dados (nunca confiável por padrão)", () => {
    expect(assessTrust(offer({ key: "demo:a", price: 10 })).level).toBe("low_data");
  });
  it("loja oficial + boa reputação + vendas = alta", () => {
    const s = { ...emptySeller(), official: true, reputationScore: 1, reputationLabel: "Verde" };
    const t = assessTrust(offer({ key: "demo:a", price: 10, seller: s, sold: 5000, rating: 4.9, ratingCount: 2000 }));
    expect(t.level).toBe("high");
    expect(t.evidence.length).toBeGreaterThanOrEqual(3);
  });
  it("apenas sinais de produto não geram 'alta'", () => {
    const t = assessTrust(offer({ key: "demo:a", price: 10, sold: 50000, rating: 5, ratingCount: 9000 }));
    expect(t.level).not.toBe("high");
  });
  it("reputação ruim gera sinal negativo", () => {
    const s = { ...emptySeller(), reputationScore: 0.1, positiveRate: 0.7, reputationLabel: "Vermelha" };
    expect(assessTrust(offer({ key: "demo:a", price: 10, seller: s, rating: 3.2, ratingCount: 50 })).level).toBe("low");
  });
});

describe("deduplicação", () => {
  it("agrupa o mesmo conjunto LEGO entre plataformas e separa modelos diferentes", () => {
    const g = groupEquivalent([
      offer({ key: "shopee:1", price: 1, title: "LEGO Speed Champions 76922 BMW M4 GT3 e BMW M Hybrid V8" }),
      offer({ key: "aliexpress:2", price: 1, title: "Lego 76922 BMW M4 GT3 & M Hybrid V8 Speed Champions" }),
      offer({ key: "mercadolivre:MLB3", price: 1, title: "LEGO Speed Champions 76925 Aston Martin" }),
    ]);
    expect(g.get("shopee:1")).toBe(g.get("aliexpress:2"));
    expect(g.get("shopee:1")).not.toBe(g.get("mercadolivre:MLB3"));
  });
  it("remove anúncios duplicados mantendo o mais recente", () => {
    const e = enrich([
      offer({ key: "shopee:1", price: 10, fetchedAt: "2026-01-01T00:00:00Z" }),
      offer({ key: "shopee:1", price: 9, fetchedAt: "2026-01-02T00:00:00Z" }),
    ]);
    expect(e).toHaveLength(1);
    expect(e[0].price).toBe(9);
  });
});

describe("filtros e ordenação", () => {
  const free = { ...emptyShipping(), free: true, cost: 0, maxDays: 3 };
  const paid = { ...emptyShipping(), free: false, cost: 30, maxDays: 10 };
  const list = enrich([
    offer({ key: "shopee:a", price: 100, shipping: paid, rating: 4.9, ratingCount: 1000, sold: 10 }),
    offer({ key: "mercadolivre:b", price: 110, shipping: free, rating: 4.2, ratingCount: 10, sold: 500, condition: "new", originalPrice: 200 }),
    offer({ key: "aliexpress:c", price: 50, sold: 9000, condition: "used" }),
  ]);
  it("menor preço usa total quando conhecido; desconhecido usa preço", () => {
    expect(sortOffers(list, "price_asc").map((o) => o.key)).toEqual(["aliexpress:c", "mercadolivre:b", "shopee:a"]);
  });
  it("maior preço", () => {
    expect(sortOffers(list, "price_desc")[0].key).toBe("shopee:a");
  });
  it("mais vendidos e desconto real (nulls no fim)", () => {
    expect(sortOffers(list, "best_sellers")[0].key).toBe("aliexpress:c");
    const d = sortOffers(list, "discount");
    expect(d[0].key).toBe("mercadolivre:b");
  });
  it("melhor avaliação pondera quantidade", () => {
    expect(sortOffers(list, "rating")[0].key).toBe("shopee:a");
  });
  it("entrega mais rápida e frete mais barato", () => {
    expect(sortOffers(list, "fastest")[0].key).toBe("mercadolivre:b");
    expect(sortOffers(list, "shipping_cheapest")[0].key).toBe("mercadolivre:b");
    expect(sortOffers(list, "shipping_cheapest")[2].key).toBe("aliexpress:c");
  });
  it("filtros combinados", () => {
    expect(applyFilters(list, DEFAULT_FILTERS)).toHaveLength(3);
    expect(applyFilters(list, { ...DEFAULT_FILTERS, freeShippingOnly: true }).map((o) => o.key)).toEqual(["mercadolivre:b"]);
    expect(applyFilters(list, { ...DEFAULT_FILTERS, newOnly: true, minRating: 4 })).toHaveLength(1);
    expect(applyFilters(list, { ...DEFAULT_FILTERS, priceMax: 105 }).map((o) => o.key).sort()).toEqual(["aliexpress:c", "shopee:a"]);
    expect(applyFilters(list, { ...DEFAULT_FILTERS, priceMax: 105, priceUsesTotal: true })).toHaveLength(0);
    expect(applyFilters(list, { ...DEFAULT_FILTERS, maxDeliveryDays: 5 })).toHaveLength(1);
    expect(applyFilters(list, { ...DEFAULT_FILTERS, sources: ["shopee"] })).toHaveLength(1);
  });
  it("comparador separa mais barato de melhor custo-benefício", () => {
    const c = compareOffers(list);
    expect(c.cheapestKey).toBe("aliexpress:c");
    expect(c.diffs["shopee:a"].vsCheapest).toBe(80);
    expect(c.bestValueKey).not.toBeNull();
  });
});
