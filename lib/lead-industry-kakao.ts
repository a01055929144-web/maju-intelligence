import { classifyKakaoCategoryIndustry, resolveLeadIndustry } from "../domains/lead/industry-classification";
import { resolveKakaoPlace } from "./place-links";
import { supabaseRequest } from "./store/00-core";

/**
 * 리드 업종 보정(2026-12-14 대표 결정: 카카오 > 인허가).
 * - reclassify: 이미 저장된 값(카카오 카테고리·인허가 업태·상호)만으로 표준 업종을 다시 계산한다(외부 호출 없음).
 * - kakao_match: 카카오 업종이 없는 인허가 리드를 상호·주소·좌표로 카카오에서 찾아 같은 매장이면 업종을 바꾼다.
 * 바꾸기 전 값은 lead_industry_backup_20261215에 리드당 한 번 남긴다(되돌리기용).
 */
export type LeadIndustryMode = "reclassify" | "kakao_match";

type LeadRow = {
  id: string;
  business_name: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  industry_raw: string | null;
  industry_primary: string | null;
  industry_tags: string[] | null;
  is_target_industry: boolean | null;
  kakao_place_url: string | null;
  kakao_category_name: string | null;
};

export type LeadIndustryBatchResult = {
  mode: LeadIndustryMode;
  apply: boolean;
  read: number;
  changed: number;
  matched: number;
  notFound: number;
  nextCursor: string | null;
  samples: Array<{ name: string; before: string; after: string; evidence: string }>;
  stoppedReason?: "kakao_unavailable";
};

const PERMIT_SOURCES = ["seoul_opendata_api", "gov_restaurant_api"];
const SELECT = "id,business_name,address,latitude,longitude,industry_raw,industry_primary,industry_tags,is_target_industry,kakao_place_url,kakao_category_name";
const RESTAURANT_ONLY = "or=(target_type.is.null,target_type.eq.restaurant)";
export const LEAD_INDUSTRY_RECLASSIFY_BATCH = 500;
export const LEAD_INDUSTRY_KAKAO_BATCH = 15;

const sameIndustry = (before: string | null, after: string) => (before?.trim() || "미분류") === after;

async function backup(companyId: string, rows: LeadRow[], reason: LeadIndustryMode) {
  if (!rows.length) return;
  await supabaseRequest("lead_industry_backup_20261215?on_conflict=lead_id", {
    method: "POST",
    headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(rows.map((row) => ({
      lead_id: row.id,
      company_id: companyId,
      industry_primary: row.industry_primary,
      industry_tags: row.industry_tags,
      is_target_industry: row.is_target_industry,
      kakao_place_url: row.kakao_place_url,
      kakao_category_name: row.kakao_category_name,
      reason
    })))
  });
}

async function patchLead(companyId: string, id: string, payload: Record<string, unknown>) {
  await supabaseRequest(
    `business_permit_leads?id=eq.${encodeURIComponent(id)}&company_id=eq.${encodeURIComponent(companyId)}`,
    { method: "PATCH", headers: { Prefer: "return=minimal" }, body: JSON.stringify(payload) }
  );
}

async function mapLimit<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>) {
  const results: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await run(items[index]);
    }
  }));
  return results;
}

export async function runLeadIndustryBatch(input: { companyId: string; mode: LeadIndustryMode; cursor?: string | null; apply: boolean }): Promise<LeadIndustryBatchResult> {
  const { companyId, mode, apply } = input;
  const cursor = input.cursor ? `&id=gt.${encodeURIComponent(input.cursor)}` : "";
  const base = `business_permit_leads?select=${SELECT}&company_id=eq.${encodeURIComponent(companyId)}&merged_into_lead_id=is.null&${RESTAURANT_ONLY}${cursor}&order=id.asc`;
  const result: LeadIndustryBatchResult = { mode, apply, read: 0, changed: 0, matched: 0, notFound: 0, nextCursor: null, samples: [] };

  if (mode === "reclassify") {
    const rows = await supabaseRequest<LeadRow[]>(`${base}&limit=${LEAD_INDUSTRY_RECLASSIFY_BATCH}`);
    result.read = rows.length;
    result.nextCursor = rows.length === LEAD_INDUSTRY_RECLASSIFY_BATCH ? rows[rows.length - 1].id : null;
    const changes = rows.flatMap((row) => {
      const next = resolveLeadIndustry({ kakaoCategoryName: row.kakao_category_name, permitRaw: row.industry_raw, businessName: row.business_name });
      if (!row.industry_primary && next.primary === "미분류") return [];
      return sameIndustry(row.industry_primary, next.primary) ? [] : [{ row, next }];
    });
    result.changed = changes.length;
    result.samples = changes.slice(0, 10).map(({ row, next }) => ({
      name: row.business_name || "", before: row.industry_primary || "미분류", after: next.primary,
      evidence: (next.source === "kakao" ? row.kakao_category_name : row.industry_raw) || ""
    }));
    if (apply && changes.length) {
      await backup(companyId, changes.map(({ row }) => row), "reclassify");
      await mapLimit(changes, 5, ({ row, next }) => patchLead(companyId, row.id, { industry_primary: next.primary, industry_tags: next.tags }));
    }
    return result;
  }

  const rows = await supabaseRequest<LeadRow[]>(
    `${base}&kakao_category_name=is.null&kakao_industry_checked_at=is.null&is_active=not.is.false&source=in.(${PERMIT_SOURCES.join(",")})&limit=${LEAD_INDUSTRY_KAKAO_BATCH}`
  );
  result.read = rows.length;
  result.nextCursor = rows.length === LEAD_INDUSTRY_KAKAO_BATCH ? rows[rows.length - 1].id : null;
  const outcomes = await mapLimit(rows, 3, async (row) => {
    const place = await resolveKakaoPlace({
      customerName: row.business_name || "",
      address: row.address || undefined,
      latitude: row.latitude ?? undefined,
      longitude: row.longitude ?? undefined
    });
    return { row, place };
  });
  if (outcomes.length && outcomes.every(({ place }) => place.resultCode === "error")) {
    // 카카오 키·한도 문제로 전부 실패하면 확인 표시를 남기지 않고 멈춘다(다음에 다시 시도).
    return { ...result, nextCursor: null, stoppedReason: "kakao_unavailable" };
  }
  const now = new Date().toISOString();
  for (const { row, place } of outcomes) {
    if (place.resultCode === "error") continue;
    const industry = place.matched ? classifyKakaoCategoryIndustry(place.categoryName) : null;
    if (!industry) {
      result.notFound += 1;
      if (apply) await patchLead(companyId, row.id, { kakao_industry_checked_at: now });
      continue;
    }
    result.matched += 1;
    const changed = !sameIndustry(row.industry_primary, industry.primary);
    if (changed) {
      result.changed += 1;
      if (result.samples.length < 10) {
        result.samples.push({ name: row.business_name || "", before: row.industry_primary || "미분류", after: industry.primary, evidence: place.categoryName });
      }
    }
    if (apply) {
      await backup(companyId, [row], "kakao_match");
      await patchLead(companyId, row.id, {
        kakao_category_name: place.categoryName.slice(0, 500),
        ...(row.kakao_place_url ? {} : { kakao_place_url: place.placeUrl }),
        industry_primary: industry.primary,
        industry_tags: industry.tags,
        is_target_industry: true,
        kakao_industry_checked_at: now
      });
    }
  }
  return result;
}
