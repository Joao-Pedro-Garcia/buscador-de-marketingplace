"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Offer, SearchEvent, SourceId, SourceMeta } from "@/lib/core/types";

export interface SourceRun {
  state: SourceMeta["state"] | "loading";
  pages: SourceMeta[];
  /** soma dos resultados reais recebidos */
  received: number;
  last: SourceMeta | null;
}

export interface SearchState {
  query: string;
  offers: Offer[];
  sources: Partial<Record<SourceId, SourceRun>>;
  running: boolean;
  error: string | null;
  elapsedMs: number | null;
}

const initial: SearchState = { query: "", offers: [], sources: {}, running: false, error: null, elapsedMs: null };

export function useSearch() {
  const [st, setSt] = useState<SearchState>(initial);
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (query: string, sources: SourceId[], page: number, opts: { refresh?: boolean; append: boolean }) => {
    if (!opts.append) abortRef.current?.abort();
    const ctrl = new AbortController();
    if (!opts.append) abortRef.current = ctrl;
    setSt((s) => {
      const base = opts.append ? s : { ...initial, query };
      const srcs = { ...base.sources };
      for (const id of sources) {
        const prev = srcs[id];
        srcs[id] = { state: "loading", pages: prev?.pages ?? [], received: prev?.received ?? 0, last: prev?.last ?? null };
      }
      return { ...base, query, sources: srcs, running: true, error: null };
    });
    const qs = new URLSearchParams({ q: query, sources: sources.join(","), page: String(page) });
    if (opts.refresh) qs.set("refresh", "1");
    try {
      const res = await fetch(`/api/search?${qs}`, { signal: ctrl.signal });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `Erro ${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 1);
          if (!line) continue;
          const ev = JSON.parse(line) as SearchEvent | { type: "fatal"; message: string };
          if (ev.type === "source_result") {
            setSt((s) => {
              const prev = s.sources[ev.meta.source];
              const run: SourceRun = {
                state: ev.meta.state,
                pages: [...(prev?.pages ?? []), ev.meta],
                received: (prev?.received ?? 0) + ev.offers.length,
                last: ev.meta,
              };
              const seen = new Set(s.offers.map((o) => o.key));
              return { ...s, offers: [...s.offers, ...ev.offers.filter((o) => !seen.has(o.key))], sources: { ...s.sources, [ev.meta.source]: run } };
            });
          } else if (ev.type === "done") {
            setSt((s) => ({ ...s, running: false, elapsedMs: ev.elapsedMs }));
          } else if (ev.type === "fatal") {
            setSt((s) => ({ ...s, running: false, error: ev.message }));
          }
        }
      }
      setSt((s) => ({ ...s, running: false }));
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setSt((s) => {
        const srcs = { ...s.sources };
        for (const id of sources) if (srcs[id]?.state === "loading") srcs[id] = { ...srcs[id]!, state: "error" };
        return { ...s, running: false, error: (e as Error).message, sources: srcs };
      });
    }
  }, []);

  useEffect(() => () => abortRef.current?.abort(), []);

  const loadMore = useCallback(() => {
    const more = (Object.entries(st.sources) as [SourceId, SourceRun][])
      .filter(([, r]) => r.last?.hasMore && r.state !== "loading")
      .map(([id, r]) => ({ id, page: (r.last?.page ?? 1) + 1 }));
    // agrupa por página para uma chamada por página
    const byPage = new Map<number, SourceId[]>();
    for (const m of more) byPage.set(m.page, [...(byPage.get(m.page) ?? []), m.id]);
    for (const [page, ids] of byPage) run(st.query, ids, page, { append: true });
  }, [st.sources, st.query, run]);

  const canLoadMore = Object.values(st.sources).some((r) => r?.last?.hasMore && r.state !== "loading");

  return { state: st, search: (q: string, s: SourceId[], refresh = false) => run(q, s, 1, { append: false, refresh }), loadMore, canLoadMore };
}
