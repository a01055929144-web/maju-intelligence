import { NextRequest, NextResponse } from "next/server";
import { referralResponse, requestReferral } from "@/lib/partner-referrals";

export function POST(request: NextRequest) {
  return referralResponse(async () => {
    const origin = request.headers.get("origin");
    if ((origin && origin !== request.nextUrl.origin) || request.headers.get("sec-fetch-site") === "cross-site") {
      return NextResponse.json({ ok: false }, { status: 403 });
    }
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return NextResponse.json({ ok: false }, { status: 415 });
    }
    const size = Number(request.headers.get("content-length"));
    if (!Number.isSafeInteger(size) || size <= 0 || size > 4096) {
      return NextResponse.json({ ok: false }, { status: 413 });
    }
    const raw = await request.text();
    if (Buffer.byteLength(raw) !== size) return NextResponse.json({ ok: false }, { status: 400 });
    return requestReferral(JSON.parse(raw));
  });
}
