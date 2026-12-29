import { NextResponse, type NextRequest } from "next/server";
import { clearStoreSession } from "@/lib/auth";

// ST-1(12/7): 매장 로그인만 해제한다. 관리자·고객사 로그인은 그대로(전부 해제는 /api/auth/logout-all).
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  await clearStoreSession();
  return NextResponse.json({ ok: true });
}
