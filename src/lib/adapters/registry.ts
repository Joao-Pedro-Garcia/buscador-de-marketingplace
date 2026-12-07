import "server-only";
import type { SourceId } from "@/lib/core/types";
import { configureBucket } from "@/lib/server/limits";
import { aliExpressAdapter } from "./aliexpress";
import { demoAdapter } from "./demo";
import { mercadoLivreAdapter } from "./mercadolivre";
import { shopeeAdapter } from "./shopee";
import type { MarketplaceAdapter } from "./types";

/** Registro central de fontes. Novas fontes: adicione aqui. */
const ALL: MarketplaceAdapter[] = [mercadoLivreAdapter, shopeeAdapter, aliExpressAdapter, demoAdapter];

for (const a of ALL) configureBucket(a.id, a.rate.burst, a.rate.perSecond);

export function getAdapter(id: SourceId): MarketplaceAdapter | undefined {
  return ALL.find((a) => a.id === id);
}

/** Fontes listadas na interface (demo só aparece quando ativada). */
export function listAdapters(): MarketplaceAdapter[] {
  return ALL.filter((a) => a.id !== "demo" || a.config().configured);
}
