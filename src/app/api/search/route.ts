import { NextResponse } from "next/server";
import { listAdapters } from "@/lib/adapters/registry";
import type { SourceId } from "@/lib/core/types";
import { allowRequest, clientIp } from "@/lib/server/ipLimit";
import { searchAll } from "@/lib/server/search";
import { SearchQuerySchema } from "@/lib/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/search?q=…&sources=mercadolivre,shopee&page=1&sort=relevance → NDJSON (um evento por linha). */
export async function GET(req: Request) {
  if (!allowRequest(clientIp(req))) {
    return NextResponse.json({ error: "Muitas pesquisas em sequência. Aguarde um minuto." }, { status: 429 });
  }
  const url = new URL(req.url);
  const parsed = SearchQuerySchema.safeParse(Object.fromEntries(url.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Parâmetros inválidos" }, { status: 400 });
  }
  const available = listAdapters().map((a) => a.id);
  const sources = (parsed.data.sources.length ? parsed.data.sources : available).filter((s): s is SourceId =>
    available.includes(s as SourceId),
  );
  if (!sources.length) return NextResponse.json({ error: "Nenhuma fonte selecionada" }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      try {
        for await (const ev of searchAll({ query: parsed.data.q, sources, page: parsed.data.page, sort: parsed.data.sort, refresh: parsed.data.refresh })) {
          controller.enqueue(encoder.encode(JSON.stringify(ev) + "\n"));
        }
      } catch (e) {
        controller.enqueue(encoder.encode(JSON.stringify({ type: "fatal", message: (e as Error).message }) + "\n"));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
