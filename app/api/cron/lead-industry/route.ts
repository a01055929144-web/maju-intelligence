import { NextRequest, NextResponse } from "next/server";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { runLeadIndustryBatch, type LeadIndustryMode } from "@/lib/lead-industry-kakao";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // Vercel Hobby 한도

const BUDGET_MS = 40_000;

/**
 * 리드 업종 카카오 기준 맞추기 자동 실행(2026-12-14 대표 결정: "새벽에 자동으로 도는 작업").
 * GitHub Actions(.github/workflows/lead-industry-schedule.yml)가 새벽에 10분마다 부르고,
 * 한 번에 40초씩 카카오 업종이 없는 인허가 리드를 찾아 맞춘다(확인한 리드는 다시 부르지 않음).
 * mode=reclassify는 저장된 값으로 표준 업종을 다시 계산(외부 호출 없음, 수동 실행용).
 * 대상: 기능 플래그 LEAD_KAKAO_INDUSTRY가 켜진 회사만. 인증은 gov-sync와 같은 비밀값.
 *
 * 12/20: GitHub 비밀값이 등록되지 않아 한 번도 돌지 않았다(카카오 확인 0건, 표준 업종 재계산 0건).
 * Vercel 자체 크론(vercel.json, 새벽 3시, CRON_SECRET 자동)이 mode 없이 부른다 → "auto":
 * 표준 업종 다시 계산을 먼저(외부 호출 없음, 바뀐 리드만 고침) 하고, 남은 시간에 카카오 맞추기.
 */
export async function GET(request: NextRequest) {
  const allowed = [process.env.GOV_SYNC_CRON_SECRET, process.env.CRON_SECRET].filter((value): value is string => Boolean(value));
  if (!allowed.length) return NextResponse.json({ message: "실행 비밀값이 설정되지 않았습니다." }, { status: 500 });
  const header = request.headers.get("authorization") ?? "";
  if (!allowed.some((secret) => header === `Bearer ${secret}`)) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

  const requested = request.nextUrl.searchParams.get("mode");
  const modes: LeadIndustryMode[] = requested === "reclassify" ? ["reclassify"] : requested === "kakao_match" ? ["kakao_match"] : ["reclassify", "kakao_match"];
  const mode = requested === "reclassify" || requested === "kakao_match" ? requested : "auto";
  const companies = (process.env.FEATURE_LEAD_KAKAO_INDUSTRY_COMPANY_IDS || "").split(",").map((id) => id.trim())
    .filter((id) => id && isFeatureEnabled("LEAD_KAKAO_INDUSTRY", id));
  const started = Date.now();
  const results: Array<{ mode: LeadIndustryMode; batches: number; read: number; changed: number; matched: number; notFound: number; done: boolean; stopped?: string }> = [];
  for (const step of modes) for (const companyId of companies) {
    const total = { mode: step, batches: 0, read: 0, changed: 0, matched: 0, notFound: 0, done: false, stopped: undefined as string | undefined };
    let cursor: string | null = null;
    try {
      do {
        const batch = await runLeadIndustryBatch({ companyId, mode: step, cursor, apply: true });
        total.batches += 1; total.read += batch.read; total.changed += batch.changed; total.matched += batch.matched; total.notFound += batch.notFound;
        if (batch.stoppedReason) { total.stopped = batch.stoppedReason; break; }
        cursor = batch.nextCursor;
        if (!cursor) total.done = true;
      } while (cursor && Date.now() - started < BUDGET_MS);
    } catch (error) {
      total.stopped = error instanceof Error ? error.name : "UnknownError";
    }
    results.push(total);
    if (Date.now() - started >= BUDGET_MS) break;
  }
  // 회사 ID·상호 없이 숫자만 돌려준다(GitHub 로그에 남음).
  return NextResponse.json({ mode, companies: companies.length, results });
}
