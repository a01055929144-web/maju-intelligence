/** 공개 문서에는 다른 회사의 식별자·내부 메모·비용을 내보내지 않는다. */
export const publicCategories = {
  general: "종합식자재", meat: "축산", seafood: "수산", liquor: "주류", oil: "식용유", ads: "광고",
} as const;
export type PublicCategory = keyof typeof publicCategories;
export type PublicPartnerMenu = { region: string; categories: PublicCategory[] };
export type PublicMembership = {
  company_id: string; category: string; region: string; status: string; starts_on: string; ends_on: string | null;
};

/** D1에 저장된 정규화 키만 허용한다. 동명 구는 시도까지 일치해야 한다. */
export function isPartnerRegion(region: string) {
  return /^[가-힣]+(특별시|광역시|특별자치시|도|특별자치도) [가-힣]+[시군구]$/.test(region);
}

export function partnerMenu(rows: PublicMembership[], source: string, today: string): PublicPartnerMenu[] | null {
  const current = rows.filter(row => row.status === "active" && row.starts_on <= today &&
    (!row.ends_on || row.ends_on >= today) && Object.hasOwn(publicCategories, row.category));
  const issuer = current.filter(row => row.company_id === source && row.category !== "ads" && isPartnerRegion(row.region));
  if (!issuer.length) return null;
  const regions = new Set(issuer.map(row => row.region));
  const visible = current.filter(row => row.company_id !== source && !issuer.some(item => item.region === row.region && item.category === row.category) &&
    (row.category === "ads" ? row.region === "*" : regions.has(row.region)));
  const ads = visible.some(row => row.category === "ads");
  const byRegion = Array.from(regions).map(region => ({
    region, categories: (Object.keys(publicCategories) as PublicCategory[]).filter(category =>
      category === "ads" ? ads : visible.some(row => row.region === region && row.category === category)),
  })).filter(entry => entry.categories.length);
  return byRegion.length ? byRegion : null;
}
