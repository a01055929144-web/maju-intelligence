/** 공개 문서에는 다른 회사의 식별자(회사 id)·내부 메모·비용을 내보내지 않는다.
 *  상담 요청(D3)에는 참여 번호(membershipId)와 동의 화면에 보일 참여사 이름만 준다(12/31 관제탑). */
export const publicCategories = {
  general: "종합식자재", meat: "축산", seafood: "수산", liquor: "주류", oil: "식용유", ads: "광고",
} as const;
export type PublicCategory = keyof typeof publicCategories;
export type PublicPartnerOption = { category: PublicCategory; membershipId: string; partner: string };
export type PublicPartnerMenu = { region: string; categories: PublicCategory[]; options: PublicPartnerOption[] };
export type PublicMembership = {
  id?: string; companies?: { name?: string | null } | null;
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
  const option = (row: PublicMembership | undefined) => row?.id
    ? [{ category: row.category as PublicCategory, membershipId: row.id, partner: row.companies?.name?.trim() || publicCategories[row.category as PublicCategory] + " 제휴사" }] : [];
  const byRegion = Array.from(regions).map(region => {
    const categories = (Object.keys(publicCategories) as PublicCategory[]).filter(category =>
      category === "ads" ? ads : visible.some(row => row.region === region && row.category === category));
    const options = categories.flatMap(category => option(visible.find(row => row.category === category &&
      (category === "ads" ? row.region === "*" : row.region === region))));
    return { region, categories, options };
  }).filter(entry => entry.categories.length);
  return byRegion.length ? byRegion : null;
}

/** S15c 공개 조회가 승인·지역·기간을 확인한 행. 홈에는 허용된 참여 번호와 일치하는 카드만 보낸다. */
export type PublicBenefitRow = {
  id: string;
  partner_membership_id: string;
  title: string;
  condition_text: string | null;
  starts_at: string;
  ends_at: string;
};

export function partnerBenefits(entry: PublicPartnerMenu, rows: PublicBenefitRow[]) {
  const partners = new Map(entry.options.map(option => [option.membershipId, option]));
  return rows.flatMap(row => {
    const option = partners.get(row.partner_membership_id);
    if (!option || !row.title.trim()) return [];
    return [{
      id: row.id, option, title: row.title.trim(), condition: row.condition_text?.trim() || null,
      startsAt: row.starts_at, endsAt: row.ends_at,
    }];
  });
}
