import { requireAdminSession } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { changeStoreAds, storeAdsReport } from "@/lib/store-ads";

export const dynamic = "force-dynamic";
const respond = (status: number) => NextResponse.json({ ok: status < 300 }, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  try {
    if ((await requireAdminSession())?.role !== "super_admin") return respond(403);
    const result = await storeAdsReport(params.get("from") ?? "", params.get("to") ?? "");
    return typeof result === "number" ? respond(result) : NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch { return respond(503); }
}

export async function POST(request: NextRequest) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return respond(415);
  try {
    if ((await requireAdminSession())?.role !== "super_admin") return respond(403);
    return respond(await changeStoreAds(await request.json().catch(() => null)));
  } catch (error) {
    return respond(error instanceof Error && error.message.startsWith("Supabase request failed: 409 ") ? 409 : 503);
  }
}
