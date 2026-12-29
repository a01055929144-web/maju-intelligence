/**
 * CX-F2 [연락 받기] 회사 스위치. 전역 스위치 없이 FEATURE_STORE_INQUIRY_COMPANY_IDS에 적힌 회사만(기본 OFF).
 * 공개 단가표(버튼 보이기)와 문의 API(저장)가 같은 기준을 쓰도록 한 곳에 둔다.
 */
export function storeInquiryEnabled(companyId: string) {
  return (process.env.FEATURE_STORE_INQUIRY_COMPANY_IDS || "").split(",").some((id) => id.trim() === companyId);
}
