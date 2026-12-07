import "server-only";
import type { Offer } from "@/lib/core/types";
import { emptySeller, emptyShipping, finalizeOffer, round2 } from "@/lib/core/normalize";
import type { MarketplaceAdapter } from "./types";

/**
 * FONTE DE DEMONSTRAÇÃO — DADOS FICTÍCIOS.
 * Só é ativada com PRICEHUNTER_DEMO=1. Toda oferta sai com `demo: true`, título prefixado
 * e a interface exibe o selo "DEMONSTRAÇÃO". Serve apenas para testar a interface,
 * filtros e ordenações antes de as credenciais reais estarem disponíveis.
 */

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function hash(s: string) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

const VARIANTS = ["Original", "Versão importada", "Edição especial", "Modelo 2026", "Kit completo", "Lacrado"];
const SELLERS = ["Loja Exemplo", "Vendedor Fictício", "Demo Store", "Mega Teste", "Oficial Demo"];

export const demoAdapter: MarketplaceAdapter = {
  id: "demo",
  label: "Demonstração",
  rate: { perSecond: 100, burst: 100 },
  capabilities: {
    unavailableFields: [],
    nativeSorts: ["relevance"],
    maxPageSize: 24,
    coverage: "Dados fictícios gerados localmente para demonstração.",
  },
  config() {
    return { configured: process.env.PRICEHUNTER_DEMO === "1", missing: [], howTo: "Defina PRICEHUNTER_DEMO=1" };
  },
  async search(p) {
    await new Promise((r) => setTimeout(r, 300));
    const r = rng(hash(p.query.toLowerCase()) + p.page);
    const base = 50 + r() * 900;
    const fetchedAt = new Date().toISOString();
    const offers: Offer[] = [];
    const n = p.page >= 3 ? 0 : 12;
    for (let i = 0; i < n; i++) {
      const price = round2(base * (0.6 + r() * 0.9));
      const hasOrig = r() > 0.5;
      const free = r() > 0.5;
      const seller = emptySeller();
      seller.name = SELLERS[Math.floor(r() * SELLERS.length)];
      seller.official = r() > 0.8;
      seller.reputationScore = r() > 0.3 ? round2(0.3 + r() * 0.7) : null;
      seller.reputationLabel = seller.reputationScore !== null ? `${Math.round(seller.reputationScore * 100)}% (fictício)` : null;
      const shipping = emptyShipping();
      shipping.free = free;
      shipping.cost = free ? 0 : r() > 0.3 ? round2(10 + r() * 40) : null;
      shipping.maxDays = r() > 0.3 ? Math.ceil(2 + r() * 30) : null;
      shipping.originCountry = r() > 0.7 ? "CN" : "BR";
      const id = `demo-${p.page}-${i}`;
      offers.push({
        ...finalizeOffer({
          key: `demo:${id}`,
          source: "demo",
          listingId: id,
          title: `[DEMONSTRAÇÃO] ${p.query} — ${VARIANTS[i % VARIANTS.length]}`,
          imageUrl: null,
          url: "#demonstracao",
          affiliateUrl: null,
          price,
          priceMax: null,
          originalPrice: hasOrig ? round2(price * (1.1 + r() * 0.6)) : null,
          currency: "BRL",
          shipping,
          rating: r() > 0.2 ? round2(3 + r() * 2) : null,
          ratingCount: r() > 0.3 ? Math.floor(r() * 3000) : null,
          positiveRate: null,
          sold: r() > 0.3 ? Math.floor(r() * 5000) : null,
          seller,
          condition: r() > 0.1 ? "new" : "used",
          sponsored: r() > 0.85,
          identifiers: [],
          category: null,
          fetchedAt,
        }),
        demo: true,
      });
    }
    return {
      offers,
      totalAvailable: 24,
      hasMore: p.page < 2,
      mode: "demo",
      limitations: [{ code: "demo", message: "DADOS FICTÍCIOS — apenas para demonstração da interface." }],
    };
  },
};
