import type { Offer } from "./types";
import { extractModelCodes, tokens } from "./normalize";

/**
 * Deduplicação em dois níveis:
 * 1. Anúncios idênticos (mesma fonte + mesmo listingId) → mantém o mais recente.
 * 2. Produtos equivalentes (entre anúncios e plataformas) → mesmo `groupId`,
 *    SEM descartar anúncios: cada um mantém origem e link próprios.
 */
export function dedupeListings(offers: Offer[]): Offer[] {
  const map = new Map<string, Offer>();
  for (const o of offers) {
    const prev = map.get(o.key);
    if (!prev || prev.fetchedAt < o.fetchedAt) map.set(o.key, o);
  }
  return [...map.values()];
}

export function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

interface Node {
  offer: Offer;
  toks: Set<string>;
  codes: Set<string>;
  ids: Set<string>;
}

/** Retorna mapa key → groupId. Union-find com critérios conservadores. */
export function groupEquivalent(offers: Offer[], threshold = 0.6): Map<string, string> {
  const nodes: Node[] = offers.map((o) => ({
    offer: o,
    toks: new Set(tokens(o.title)),
    codes: new Set(extractModelCodes(o.title)),
    ids: new Set(o.identifiers.map((x) => x.toLowerCase())),
  }));
  const parent = nodes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a: number, b: number) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[rb] = ra;
  };

  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (same(nodes[i], nodes[j], threshold)) union(i, j);
    }
  }
  const out = new Map<string, string>();
  for (let i = 0; i < nodes.length; i++) out.set(nodes[i].offer.key, "g:" + nodes[find(i)].offer.key);
  return out;
}

function same(a: Node, b: Node, threshold: number): boolean {
  // Identificador forte (GTIN/MPN) idêntico → mesmo produto.
  for (const x of a.ids) if (b.ids.has(x)) return true;
  const sharedCode = [...a.codes].some((c) => b.codes.has(c));
  const conflictingCode = a.codes.size > 0 && b.codes.size > 0 && !sharedCode;
  if (conflictingCode) return false; // modelos diferentes (ex.: 76922 vs 42141)
  const sim = jaccard(a.toks, b.toks);
  if (sharedCode) return sim >= threshold * 0.6;
  return sim >= threshold;
}
