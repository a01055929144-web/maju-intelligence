import { NextRequest, NextResponse } from "next/server";
import { runAreaBackfillForAllCompanies } from "@/lib/gov-area-backfill";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * 영업 지역 첫 채우기(lib/gov-area-backfill.ts). gov-sync와 같은 비밀값으로만 실행.
 * GitHub gov-sync-schedule이 15분 수집 뒤 이어서 부른다. 응답에는 숫자만(회사 ID 앞 8자) 남긴다.
 */
export async function GET(request: NextRequest) {
  const allowed = [process.env.GOV_SYNC_CRON_SECRET, process.env.CRON_SECRET].filter((value): value is string => Boolean(value));
  if (!allowed.length) return NextResponse.json({ message: "GOV_SYNC_CRON_SECRET이 설정되지 않아 실행할 수 없습니다." }, { status: 500 });
  const header = request.headers.get("authorization") ?? "";
  if (!allowed.some((secret) => header === `Bearer ${secret}`)) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  const result = await runAreaBackfillForAllCompanies();
  return NextResponse.json({ configured: result.configured, results: result.results.map((item) => ({ ...item, companyId: item.companyId.slice(0, 8) })),
    geocode: (("geocode" in result ? result.geocode : undefined) ?? []).map((item) => ({ ...item, companyId: item.companyId.slice(0, 8) })),
    placeDong: "placeDong" in result ? result.placeDong : undefined,
    dong: (("dong" in result ? result.dong : undefined) ?? []).map((item) => ({ ...item, companyId: item.companyId.slice(0, 8) })) });
}
