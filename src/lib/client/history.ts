"use client";
import type { PricePoint } from "@/components/PriceChart";
import type { Observed } from "./store";

/** Une histórico do servidor (SQLite) com observações locais, ordenado e sem duplicatas. */
export async function loadHistory(keys: string[], local: Observed): Promise<Record<string, PricePoint[]>> {
  let server: Record<string, { price: number; at: string }[]> = {};
  try {
    const r = await fetch("/api/history", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ keys }) });
    if (r.ok) server = (await r.json()).history;
  } catch {
    /* offline: usa só o local */
  }
  const out: Record<string, PricePoint[]> = {};
  for (const k of keys) {
    const all = [...(server[k] ?? []), ...(local[k] ?? [])].sort((a, b) => a.at.localeCompare(b.at));
    const merged: PricePoint[] = [];
    for (const p of all) {
      const last = merged[merged.length - 1];
      if (last && Math.abs(new Date(p.at).getTime() - new Date(last.at).getTime()) < 60_000 && last.price === p.price) continue;
      merged.push({ price: p.price, at: p.at });
    }
    out[k] = merged;
  }
  return out;
}
