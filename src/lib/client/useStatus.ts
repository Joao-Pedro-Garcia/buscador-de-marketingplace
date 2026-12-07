"use client";
import { useEffect, useState } from "react";
import type { SourceStatusDTO } from "@/lib/server/status";

let memo: { at: number; data: SourceStatusDTO[] } | null = null;

export function useSourcesStatus(refreshKey = 0) {
  const [data, setData] = useState<SourceStatusDTO[] | null>(memo?.data ?? null);
  useEffect(() => {
    let alive = true;
    if (memo && Date.now() - memo.at < 5000 && refreshKey === 0) return;
    fetch("/api/status")
      .then((r) => r.json())
      .then((j) => {
        memo = { at: Date.now(), data: j.sources };
        if (alive) setData(j.sources);
      })
      .catch(() => alive && setData([]));
    return () => {
      alive = false;
    };
  }, [refreshKey]);
  return data;
}
