import { isSameCustomerPlace } from "./business-identity";

export type Place = {
  id?: string;
  customerName: string;
  address?: string | null;
  businessNumber?: string | null;
  subBusinessNumber?: string | null;
};

function digits(value?: string | null) {
  return (value ?? "").replace(/[\s-]/g, "");
}

/** 회사·담당자 권한을 거친 거래처 원장 안에서만 비교한다. */
export function hasBusinessNumber(current: Place) {
  const number = digits(current.businessNumber);
  return Boolean(current.id && /^\d{10}$/.test(number) && !/^(\d)\1{9}$/.test(number));
}

export function relatedCustomerPlaces<T extends Place>(current: Place, customers: readonly T[]) {
  const number = digits(current.businessNumber);
  if (!hasBusinessNumber(current)) return [];
  const seen = new Set([current.id]);
  return customers.filter(item => {
    if (!item.id || seen.has(item.id) || digits(item.businessNumber) !== number) return false;
    const sub = digits(current.subBusinessNumber);
    const other = digits(item.subBusinessNumber);
    if (!(sub && other && sub !== other) && isSameCustomerPlace(current, item)) return false;
    seen.add(item.id);
    return true;
  });
}

export async function readRelatedPlaces(current: Place, pageSize: number, read: (offset: number) => Promise<{ customers: Place[]; truncated: boolean }>) {
  if (!hasBusinessNumber(current)) return [];
  const matches: Place[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const page = await read(offset);
    matches.push(...relatedCustomerPlaces(current, page.customers));
    if (!page.truncated) return relatedCustomerPlaces(current, matches);
  }
}
