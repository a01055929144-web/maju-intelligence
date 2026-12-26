// 12/27: 받아 둔 리드(점수 상위 1,000~3,000곳)에 없는 매장도 검색되게, 검색어가 있으면 서버(DB)에서 상호·전화로 찾는다.
// PostgREST 필터에 섞이면 안 되는 문자(쉼표·괄호·별표·따옴표·역슬래시·%)는 빼고, 2글자 미만이면 쓰지 않는다.
export const LEAD_SERVER_SEARCH_MIN_LENGTH = 2;

export function normalizeLeadServerSearch(value: string | null | undefined): string {
  const cleaned = (value || "").replace(/[,()*"\\%]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  return cleaned.length >= LEAD_SERVER_SEARCH_MIN_LENGTH ? cleaned : "";
}

/** 숫자·하이픈만이면 전화번호, 아니면 상호명으로 찾는다(or 조건을 쓰지 않아 다른 필터와 겹치지 않는다). */
export function leadServerSearchParam(search: string): string {
  const term = normalizeLeadServerSearch(search);
  if (!term) return "";
  const digits = term.replace(/[^0-9]/g, "");
  if (/^[0-9\s-]+$/.test(term) && digits.length >= 3) return `phone=ilike.${encodeURIComponent(`*${digits.length >= 4 ? digits.slice(-4) : digits}*`)}`;
  return `business_name=ilike.${encodeURIComponent(`*${term}*`)}`;
}

/** 화면에 받아 둔 리드가 서버 전체보다 적을 때만 서버 검색을 쓴다(다 받아 둔 탭은 화면에서 바로 거른다). */
export function shouldUseLeadServerSearch(search: string, loadedCount: number, serverTotal: number): boolean {
  return Boolean(normalizeLeadServerSearch(search)) && serverTotal > loadedCount;
}
