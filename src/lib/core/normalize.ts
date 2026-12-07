import type { Offer, SellerInfo, ShippingInfo } from "./types";

/** Converte "R$ 1.234,56", "1234.56", 1234.56 → 1234.56. Retorna null se não for número válido. */
export function toMoney(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v >= 0 ? round2(v) : null;
  if (typeof v !== "string") return null;
  let s = v.trim().replace(/[^\d.,-]/g, "");
  if (!s) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > lastDot) s = s.replace(/\./g, "").replace(",", "."); // formato BR
  else s = s.replace(/,/g, ""); // formato US
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? round2(n) : null;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** "97.5%" → 0.975 ; 0.38 → 0.38 ; 38 → 0.38 (quando claramente percentual) */
export function toRatio(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  let n: number;
  if (typeof v === "string") {
    const pct = v.includes("%");
    n = Number(v.replace(/[^\d.,-]/g, "").replace(",", "."));
    if (!Number.isFinite(n)) return null;
    if (pct) n = n / 100;
  } else if (typeof v === "number") n = v;
  else return null;
  if (!Number.isFinite(n)) return null;
  if (n > 1 && n <= 100) n = n / 100;
  if (n < 0 || n > 1) return null;
  return n;
}

export function toInt(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

export function toRating(v: unknown): number | null {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > 5) return null; // 0 = "sem avaliação" nas APIs
  return Math.round(n * 100) / 100;
}

/** Desconto só é "comprovado" se houver preço anterior maior que o atual. */
export function provenDiscount(price: number, original: number | null): number | null {
  if (original === null || !(original > price) || price <= 0) return null;
  const d = 1 - price / original;
  return d >= 0.01 && d < 0.95 ? Math.round(d * 1000) / 1000 : null;
}

export function emptySeller(): SellerInfo {
  return {
    id: null,
    name: null,
    official: null,
    reputationLabel: null,
    reputationScore: null,
    rating: null,
    totalSales: null,
    positiveRate: null,
  };
}

export function emptyShipping(): ShippingInfo {
  return { cost: null, free: null, minDays: null, maxDays: null, originCountry: null, note: null };
}

export function computeTotal(price: number, shipping: ShippingInfo): number | null {
  if (shipping.free === true) return round2(price);
  if (shipping.cost === null) return null;
  return round2(price + shipping.cost);
}

/** Lista os campos relevantes ausentes para exibir "dado indisponível" com transparência. */
export function listMissing(o: Omit<Offer, "missing">): string[] {
  const m: string[] = [];
  if (o.imageUrl === null) m.push("imagem");
  if (o.originalPrice === null) m.push("preço anterior");
  if (o.shipping.cost === null && o.shipping.free !== true) m.push("frete");
  if (o.shipping.minDays === null && o.shipping.maxDays === null) m.push("prazo de entrega");
  if (o.rating === null) m.push("avaliação");
  if (o.ratingCount === null) m.push("nº de avaliações");
  if (o.sold === null) m.push("vendas");
  if (o.seller.name === null) m.push("nome do vendedor");
  if (o.seller.reputationLabel === null && o.seller.reputationScore === null) m.push("reputação do vendedor");
  if (o.condition === null) m.push("condição");
  return m;
}

export function finalizeOffer(
  o: Omit<Offer, "missing" | "totalPrice" | "discount" | "discountSource"> & { platformDiscount?: number | null },
): Offer {
  const totalPrice = computeTotal(o.price, o.shipping);
  const { platformDiscount, ...rest } = o;
  const computed = provenDiscount(o.price, o.originalPrice);
  const pd = platformDiscount !== undefined && platformDiscount !== null && platformDiscount > 0 && platformDiscount < 0.95 ? platformDiscount : null;
  const discount = computed ?? pd;
  const discountSource: Offer["discountSource"] = computed !== null ? "computed" : pd !== null ? "platform" : null;
  const base = { ...rest, totalPrice, discount, discountSource };
  return { ...base, missing: listMissing(base) };
}

/** Normaliza texto para comparação/deduplicação. */
export function normText(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const STOP = new Set([
  "de", "da", "do", "das", "dos", "e", "com", "para", "pra", "em", "a", "o", "as", "os", "um", "uma",
  "the", "and", "for", "with", "new", "novo", "nova", "original", "frete", "gratis", "envio", "imediato",
  "pronta", "entrega", "kit", "pcs", "pc", "unid", "un", "promocao", "oferta", "lancamento", "2024", "2025", "2026",
]);

export function tokens(s: string): string[] {
  return normText(s)
    .split(" ")
    .filter((t) => t.length > 1 && !STOP.has(t));
}

/** Extrai códigos de modelo: números de 4–7 dígitos (ex.: conjuntos LEGO 76922) e códigos alfanuméricos (ex.: "rtx4060", "a2337"). */
export function extractModelCodes(title: string): string[] {
  const out = new Set<string>();
  const t = normText(title);
  for (const m of t.matchAll(/\b(\d{4,7})\b/g)) {
    const n = m[1];
    if (/^(19|20)\d{2}$/.test(n)) continue; // anos
    out.add(n);
  }
  for (const m of t.matchAll(/\b([a-z]{1,4}\d{2,6}[a-z]{0,3})\b/g)) {
    const c = m[1];
    if (/^\d+(gb|tb|mb|mah|w|v|hz|mm|cm|kg|ml|pol)$/.test(c)) continue;
    if (/^(gb|tb|mb|mah|hz|mm|cm|kg|ml|usb|pcs)\d+$/.test(c)) continue;
    out.add(c);
  }
  return [...out];
}
