// 영업 동선에 넣을 수 있는 리드(기거래·제외·거절·임시 영업·병합·비활성 빼고, 음식점 대상). 동선 만들기(PC)와 자동 추천(기사 휴대폰)이 같이 쓴다.
const quoted = (value: string) => encodeURIComponent(JSON.stringify(value));
export const SALES_REVISIT_DAYS = 14;
export function salesEligibleLeadFilter(companyId: string) {
  return `company_id=eq.${encodeURIComponent(companyId)}&merged_into_lead_id=is.null&is_active=not.is.false&matched_customer_id=is.null` +
    `&and=(or(target_type.is.null,target_type.eq.restaurant),or(status.is.null,status.not.in.(${["제외", "거절", "기존 거래처", "임시 영업"].map(quoted).join(",")})))`;
}
