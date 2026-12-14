import { STANDARD_LEAD_INDUSTRIES } from "../domains/lead/industry-classification";
import { normalizeKakaoCategoryIndustry } from "./leads";

export const KAKAO_INDUSTRY_BUCKETS = new Set<string>(STANDARD_LEAD_INDUSTRIES.filter((industry) => industry !== "기타"));

export function resolveKakaoIndustryBackfill(currentValue: unknown): string | null {
  const current = typeof currentValue === "string" ? currentValue.trim() : "";
  if (!current || KAKAO_INDUSTRY_BUCKETS.has(current)) return null;
  const normalized = normalizeKakaoCategoryIndustry(current);
  return normalized !== current && KAKAO_INDUSTRY_BUCKETS.has(normalized) ? normalized : null;
}

export function hasCustomerKakaoIndustryEvidence(row: { kakao_place_url?: unknown; place_links_checked_at?: unknown }) {
  return Boolean(cleanText(row.kakao_place_url) || row.place_links_checked_at);
}

export function hasLeadKakaoIndustryEvidence(row: { kakao_place_url?: unknown; source?: unknown }) {
  return cleanText(row.source).toLowerCase().includes("kakao") || Boolean(cleanText(row.kakao_place_url));
}

export function replaceIndustryTag(tagsValue: unknown, current: string, normalized: string) {
  const tags = Array.isArray(tagsValue) ? tagsValue.map(cleanText).filter(Boolean) : [];
  return Array.from(new Set(tags.filter((tag) => tag !== current).concat(normalized)));
}

function cleanText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}
