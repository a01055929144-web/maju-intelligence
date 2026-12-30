export const categories = {
  general: "종합", seafood: "수산", meat: "축산", liquor: "주류", oil: "유지", ads: "광고대행",
};
export type Category = keyof typeof categories;
export type Membership = {
  id: string; company_id: string; category: Category; region: string; status: "active" | "paused" | "ended";
};

export function membershipRegion(category: Category, value: string) {
  if (category === "ads") return "*";
  const region = value.trim();
  if (!/^[가-힣]+[시군구]$/.test(region)) throw new Error("시·군·구를 확인해 주세요.");
  return region;
}

export function activePartner(rows: Membership[], category: Category, region: string) {
  const target = membershipRegion(category, region);
  return rows.find(row => row.status === "active" && row.category === category && row.region === target);
}
