import type { Offer, SourceId, SourceLimitation } from "@/lib/core/types";

export type AdapterSort = "relevance" | "price_asc" | "price_desc" | "best_sellers";

export interface SearchParams {
  query: string;
  page: number; // 1-based
  pageSize: number;
  sort: AdapterSort;
}

export interface AdapterSearchResult {
  offers: Offer[];
  totalAvailable: number | null;
  hasMore: boolean;
  mode: string;
  limitations: SourceLimitation[];
}

export interface AdapterCapabilities {
  /** Campos que esta fonte NUNCA fornece na busca (transparência). */
  unavailableFields: string[];
  /** Ordenações suportadas nativamente pela API (as demais são feitas localmente). */
  nativeSorts: AdapterSort[];
  maxPageSize: number;
  /** Observações de cobertura do catálogo. */
  coverage: string;
}

export interface ConfigStatus {
  configured: boolean;
  missing: string[]; // nomes de variáveis de ambiente faltantes
  howTo: string;
}

/**
 * Contrato de toda fonte de dados. Para adicionar uma nova fonte:
 * 1) implemente esta interface em src/lib/adapters/<fonte>.ts
 * 2) registre em src/lib/adapters/registry.ts
 */
export interface MarketplaceAdapter {
  id: SourceId;
  label: string;
  /** Requisições/seg sustentadas e rajada máxima (token bucket). */
  rate: { perSecond: number; burst: number };
  capabilities: AdapterCapabilities;
  config(): ConfigStatus;
  search(p: SearchParams): Promise<AdapterSearchResult>;
}
