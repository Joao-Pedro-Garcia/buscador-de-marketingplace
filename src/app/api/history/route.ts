import { NextResponse } from "next/server";
import { priceHistory } from "@/lib/server/search";
import { HistoryBodySchema } from "@/lib/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/history { keys: string[] } → histórico de preços observado pelo servidor. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = HistoryBodySchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Corpo inválido" }, { status: 400 });
  return NextResponse.json({ history: priceHistory(parsed.data.keys) });
}
