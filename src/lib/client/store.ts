"use client";
import { useCallback, useSyncExternalStore } from "react";
import type { EnrichedOffer, Offer, SourceId } from "@/lib/core/types";

/**
 * Armazenamento local (sem cadastro). Todas as chaves são prefixadas "ph:".
 * Sincroniza entre abas via evento "storage" e dentro da aba via evento próprio.
 */
const EVT = "ph-store";
const cache = new Map<string, { raw: string | null; val: unknown }>();

function read<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  const raw = window.localStorage.getItem("ph:" + key);
  const c = cache.get(key);
  if (c && c.raw === raw) return c.val as T;
  let val: T = fallback;
  try {
    val = raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    val = fallback;
  }
  cache.set(key, { raw, val });
  return val;
}

export function writeStore<T>(key: string, val: T) {
  try {
    window.localStorage.setItem("ph:" + key, JSON.stringify(val));
  } catch {
    /* cota excedida — ignora */
  }
  window.dispatchEvent(new CustomEvent(EVT, { detail: key }));
}

function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVT, cb);
  };
}

export function useStore<T>(key: string, fallback: T): [T, (v: T | ((prev: T) => T)) => void] {
  const val = useSyncExternalStore(
    subscribe,
    () => read(key, fallback),
    () => fallback,
  );
  const set = useCallback(
    (v: T | ((prev: T) => T)) => {
      const next = typeof v === "function" ? (v as (p: T) => T)(read(key, fallback)) : v;
      writeStore(key, next);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key],
  );
  return [val, set];
}

// ------------------------------------------------------------- tipos persistidos

export interface SavedOffer {
  offer: Offer;
  savedAt: string;
}
export interface PriceAlert {
  key: string;
  offer: Offer;
  targetPrice: number;
  createdAt: string;
  lastPrice: number;
  lastCheckedAt: string;
  triggeredAt: string | null;
}
export interface SavedComparison {
  id: string;
  name: string;
  offers: Offer[];
  createdAt: string;
}
export interface SearchHistoryEntry {
  query: string;
  at: string;
  counts?: Partial<Record<SourceId, number>>;
}

export const EMPTY: never[] = [];

export const K = {
  favorites: "favorites",
  wishlist: "wishlist",
  alerts: "alerts",
  comparisons: "comparisons",
  compare: "compare",
  viewed: "viewed",
  history: "history",
  sources: "sources",
  observed: "observed",
} as const;

/** Remove campos calculados no cliente antes de persistir. */
export function stripOffer(o: Offer | EnrichedOffer): Offer {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { trust, value, groupId, ...rest } = o as EnrichedOffer;
  return rest as Offer;
}

export function toggleIn(list: SavedOffer[], o: Offer): SavedOffer[] {
  return list.some((x) => x.offer.key === o.key)
    ? list.filter((x) => x.offer.key !== o.key)
    : [{ offer: stripOffer(o), savedAt: new Date().toISOString() }, ...list].slice(0, 300);
}

export function pushHistory(list: SearchHistoryEntry[], e: SearchHistoryEntry): SearchHistoryEntry[] {
  return [e, ...list.filter((x) => x.query.toLowerCase() !== e.query.toLowerCase())].slice(0, 30);
}

export function pushViewed(list: SavedOffer[], o: Offer): SavedOffer[] {
  return [{ offer: stripOffer(o), savedAt: new Date().toISOString() }, ...list.filter((x) => x.offer.key !== o.key)].slice(0, 40);
}

/** Observações locais de preço (complementa o histórico do servidor). */
export type Observed = Record<string, { price: number; at: string }[]>;
export function observe(obs: Observed, offers: Offer[]): Observed {
  const now = new Date().toISOString();
  const next: Observed = { ...obs };
  for (const o of offers) {
    if (o.demo) continue;
    const arr = next[o.key] ?? [];
    const last = arr[arr.length - 1];
    if (!last || last.price !== o.price) next[o.key] = [...arr, { price: o.price, at: now }].slice(-30);
  }
  const keys = Object.keys(next);
  if (keys.length > 1500) for (const k of keys.slice(0, keys.length - 1500)) delete next[k];
  return next;
}
