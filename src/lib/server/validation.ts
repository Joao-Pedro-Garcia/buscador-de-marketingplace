import { z } from "zod";

export const SourceIdSchema = z.enum(["mercadolivre", "shopee", "aliexpress", "demo"]);

export const SearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2, "Digite ao menos 2 caracteres")
    .max(120, "Pesquisa muito longa"),
  sources: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(",").filter(Boolean) : []))
    .pipe(z.array(SourceIdSchema).max(10)),
  page: z.coerce.number().int().min(1).max(20).default(1),
  sort: z.enum(["relevance", "price_asc", "price_desc", "best_sellers"]).default("relevance"),
  refresh: z
    .string()
    .optional()
    .transform((v) => v === "1"),
});

export const HistoryBodySchema = z.object({
  keys: z.array(z.string().min(3).max(200)).min(1).max(100),
});
