import type { SourceId, TrustAssessment } from "@/lib/core/types";
import { SOURCE_LABEL } from "@/lib/core/types";
import { IconShield } from "./icons";

const SRC_STYLE: Record<SourceId, string> = {
  mercadolivre: "bg-ml/12 text-ml ring-ml/25",
  shopee: "bg-shopee/12 text-[#ff7a5c] ring-shopee/30",
  aliexpress: "bg-ali/12 text-[#ff7070] ring-ali/30",
  demo: "bg-warn/15 text-warn ring-warn/40",
};

export function MarketDot({ source }: { source: SourceId }) {
  const c = { mercadolivre: "bg-ml", shopee: "bg-shopee", aliexpress: "bg-ali", demo: "bg-warn" }[source];
  return <span className={`inline-block size-2 rounded-full ${c}`} aria-hidden />;
}

export function MarketBadge({ source }: { source: SourceId }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ${SRC_STYLE[source]}`}>
      <MarketDot source={source} />
      {source === "demo" ? "DEMONSTRAÇÃO" : SOURCE_LABEL[source]}
    </span>
  );
}

const TRUST_STYLE = {
  high: { cls: "text-lime bg-lime/10 ring-lime/30", label: "Alta confiabilidade" },
  medium: { cls: "text-sky-300 bg-sky-400/10 ring-sky-400/25", label: "Intermediária" },
  low: { cls: "text-danger bg-danger/10 ring-danger/30", label: "Sinais negativos" },
  low_data: { cls: "text-muted bg-white/5 ring-white/10", label: "Poucos dados" },
};

export function TrustBadge({ trust, long }: { trust: TrustAssessment; long?: boolean }) {
  const s = TRUST_STYLE[trust.level];
  return (
    <span
      title={trust.evidence.join("\n")}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ${s.cls}`}
    >
      <IconShield size={12} />
      {long && trust.level === "medium" ? "Confiabilidade intermediária" : long && trust.level === "low_data" ? "Poucos dados disponíveis" : s.label}
      {trust.score !== null && <span className="tabular opacity-70">· {trust.score}</span>}
    </span>
  );
}
