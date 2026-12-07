import { NextResponse } from "next/server";
import { getSourcesStatus } from "@/lib/server/status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ sources: getSourcesStatus(), serverTime: new Date().toISOString() });
}
