import type { Offer, TrustAssessment, TrustLevel } from "./types";

export const TRUST_LABEL: Record<TrustLevel, string> = {
  high: "Alta confiabilidade",
  medium: "Confiabilidade intermediária",
  low: "Sinais negativos",
  low_data: "Poucos dados disponíveis",
};

interface Signal {
  weight: number;
  /** 0–1 */
  value: number;
  evidence: string;
  /** sinal ligado ao vendedor (não apenas ao produto) */
  sellerLevel: boolean;
}

const fmt = new Intl.NumberFormat("pt-BR");

/**
 * Pontuação de confiabilidade baseada SOMENTE em dados presentes.
 * - Sem pelo menos 2 sinais independentes → "Poucos dados disponíveis".
 * - "Alta" exige ≥ 3 sinais, ao menos um do vendedor (loja oficial ou reputação) e nota agregada ≥ 75.
 */
export function assessTrust(o: Offer): TrustAssessment {
  const s: Signal[] = [];

  if (o.seller.official === true) {
    s.push({ weight: 3, value: 1, evidence: "Loja oficial / verificada pela plataforma", sellerLevel: true });
  }
  if (o.seller.reputationScore !== null) {
    s.push({
      weight: 3,
      value: o.seller.reputationScore,
      evidence: `Reputação do vendedor: ${o.seller.reputationLabel ?? Math.round(o.seller.reputationScore * 100) + "%"}`,
      sellerLevel: true,
    });
  }
  if (o.seller.positiveRate !== null) {
    s.push({
      weight: 2,
      value: clamp((o.seller.positiveRate - 0.8) / 0.2),
      evidence: `${(o.seller.positiveRate * 100).toFixed(1)}% de avaliações positivas do vendedor`,
      sellerLevel: true,
    });
  }
  if (o.seller.totalSales !== null) {
    s.push({
      weight: 1.5,
      value: clamp(Math.log10(o.seller.totalSales + 1) / 4), // 10k vendas = 1
      evidence: `${fmt.format(o.seller.totalSales)} vendas do vendedor`,
      sellerLevel: true,
    });
  }
  if (o.rating !== null && o.ratingCount !== null && o.ratingCount >= 5) {
    s.push({
      weight: 2,
      value: clamp((o.rating - 3.5) / 1.5) * clamp(Math.log10(o.ratingCount) / 2.5),
      evidence: `Nota ${o.rating.toFixed(1)} em ${fmt.format(o.ratingCount)} avaliações`,
      sellerLevel: false,
    });
  } else if (o.rating !== null && o.ratingCount === null) {
    // Nota sem contagem conhecida: sinal fraco.
    s.push({
      weight: 1,
      value: clamp((o.rating - 3.5) / 1.5),
      evidence: `Nota ${o.rating.toFixed(1)} (quantidade de avaliações não informada)`,
      sellerLevel: false,
    });
  }
  if (o.positiveRate !== null) {
    s.push({
      weight: 1.5,
      value: clamp((o.positiveRate - 0.8) / 0.2),
      evidence: `${(o.positiveRate * 100).toFixed(1)}% de avaliações positivas do produto`,
      sellerLevel: false,
    });
  }
  if (o.sold !== null && o.sold > 0) {
    s.push({
      weight: 1.5,
      value: clamp(Math.log10(o.sold + 1) / 3.5), // ~3.000 vendas = 1
      evidence: `${fmt.format(o.sold)} vendidos`,
      sellerLevel: false,
    });
  }

  if (s.length < 2) {
    return {
      level: "low_data",
      score: null,
      evidence: s.length ? s.map((x) => x.evidence) : ["A plataforma não forneceu dados de reputação para este anúncio"],
      signals: s.length,
    };
  }

  const wsum = s.reduce((a, x) => a + x.weight, 0);
  const score = Math.round((s.reduce((a, x) => a + x.weight * x.value, 0) / wsum) * 100);
  const hasSeller = s.some((x) => x.sellerLevel);

  let level: TrustLevel;
  if (score >= 75 && hasSeller && s.length >= 3) level = "high";
  else if (score >= 50) level = "medium";
  else if (score < 35 && s.length >= 3) level = "low";
  else level = s.length >= 3 ? "medium" : "low_data";

  return { level, score, evidence: s.map((x) => x.evidence), signals: s.length };
}

export function clamp(n: number, min = 0, max = 1): number {
  return Math.max(min, Math.min(max, n));
}
