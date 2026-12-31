export const categories = {
  general: "종합", seafood: "수산", meat: "축산", liquor: "주류", oil: "유지", ads: "광고대행",
};
export type Category = keyof typeof categories;
export type Membership = {
  id: string; company_id: string; category: Category; region: string; status: "active" | "paused" | "ended";
};

export function membershipRegion(category: Category, value: string) {
  if (category === "ads") return "*";
  // 같은 이름 구가 여러 시에 있어(중구·서구·동구…) 시도까지 붙인다: "서울특별시 강남구", "경기도 평택시".
  const region = value.trim().replace(/\s+/g, " ");
  if (!/^[가-힣]+(특별시|광역시|특별자치시|도|특별자치도) [가-힣]+[시군구]$/.test(region)) throw new Error("시도와 시군구를 함께 적어 주세요(예: 서울특별시 강남구).");
  return region;
}

export function regionFromAddress(address: string) {
  const [province, district] = address.trim().split(/\s+/);
  if (!province || !district) return null;
  try { return membershipRegion("general", province + " " + district); }
  catch { return null; }
}

export function activePartner(rows: Membership[], category: Category, region: string) {
  const target = membershipRegion(category, region);
  return rows.find(row => row.status === "active" && row.category === category && row.region === target);
}
