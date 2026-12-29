export type DongCustomer = {
  id: string;
  company_id: string;
  address: string | null;
  administrative_dong: string | null;
  duplicate_of: string | null;
};

// #2459 지역 선택값과 동일한 주소 앞 두 토큰을 사용한다.
function getLeadSigunguLabel(address?: string | null) {
  const tokens = (address || "").trim().split(/\s+/);
  if (tokens.length < 2) return "";
  const province = tokens[0].replace(/(특별자치시|특별자치도|특별시|광역시|도)$/, "");
  return `${province} ${tokens[1]}`;
}

export function countDongCustomers(customers: readonly DongCustomer[], companyId: string, region: string, allowedIds?: ReadonlySet<string>) {
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  for (const customer of customers) {
    if (!companyId || customer.company_id !== companyId || customer.duplicate_of || seen.has(customer.id)) continue;
    if (allowedIds && !allowedIds.has(customer.id)) continue;
    if (!region || getLeadSigunguLabel(customer.address) !== region) continue;
    seen.add(customer.id);
    const dong = customer.administrative_dong?.trim() || "";
    counts.set(dong, (counts.get(dong) ?? 0) + 1);
  }
  return Array.from(counts);
}
