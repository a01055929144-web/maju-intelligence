/** Pure KRW rules. Markup = added amount / purchase cost. Null means inherit; zero is explicit. */
export const PRICE_ROUNDING_UNITS: readonly number[] = [1, 10, 50, 100];
export type MarginGroup = { id: string; name: string; margin: number; rounding: number };
export type MarginCategory = { category: string; groupId: string };
export type PriceItem = {
  id: string; name: string; category: string; groupId: string | null; itemMargin: number | null; cost: number;
  price: number; appliedCost: number | null; appliedMargin: number | null;
  appliedRounding: number | null; active: boolean; directPrice: number | null;
};
export type PriceState = {
  groups: MarginGroup[]; categories: MarginCategory[]; items: PriceItem[];
  defaultMargin: number; defaultRounding: number; pendingCount: number;
  total: number; page: number; pageSize: number; lastBatch: string | null; restored: boolean;
};
export type PriceQuery = { search: string; page: number };
export type PriceBasis = "purchase_markup" | "legacy_sales_gross_margin";

/** Compatibility facade: P0/P1 rates are purchase-cost markup, never sales gross margin. */
export function calculatePrice(cost: number, margin: number, rounding = 10, directPrice: number | null = null) {
  return calculatePriceForBasis(cost, margin, "purchase_markup", rounding, directPrice);
}

/** Explicit internal basis; no request/DB value is allowed to choose it implicitly. */
export function calculatePriceForBasis(cost: number, margin: number, basis: PriceBasis, rounding = 10, directPrice: number | null = null) {
  if (basis === "legacy_sales_gross_margin") {
    if (directPrice !== null) throw new Error("기존 견적 계산에는 직접 단가를 함께 적용할 수 없습니다.");
    // Preserve the legacy facade's integer-cost sanitization and rate clamp exactly.
    const legacyCost = Number.isFinite(cost) && cost > 0 ? Math.round(cost) : 0;
    const legacyRate = Math.min(99, Math.max(0, Number.isFinite(margin) ? margin : 0));
    if (!legacyCost) return 0;
    return Math.ceil((legacyCost / (1 - legacyRate / 100)) / rounding) * rounding;
  }
  if (basis !== "purchase_markup") throw new Error("가격 계산 기준을 확인해 주세요.");
  return purchaseMarkupPrice(cost, margin, rounding, directPrice);
}

export function purchaseMarkupPrice(cost: number, margin: number, rounding: number, directPrice: number | null, nearestWon = false) {
  if (directPrice !== null) {
    if (!Number.isSafeInteger(directPrice) || directPrice < 0 || directPrice > 1e12) throw new Error("직접 단가 범위를 확인해 주세요.");
    return directPrice;
  }
  if (!Number.isFinite(cost) || cost < 0 || cost > 1e12) throw new Error("매입가 범위를 확인해 주세요.");
  if (!Number.isFinite(margin) || margin < 0 || margin > 1000) throw new Error("마진율은 0 이상 1000 이하이어야 합니다.");
  if (!PRICE_ROUNDING_UNITS.includes(rounding)) throw new Error("올림 단위를 확인해 주세요.");
  const basisPoints = Math.round(margin * 100);
  if (Math.abs(margin * 100 - basisPoints) > 1e-8) throw new Error("마진율은 소수 둘째 자리까지 입력해 주세요.");
  if (Number(cost.toFixed(2)) !== cost) throw new Error("매입가는 소수 둘째 자리까지 입력해 주세요.");
  const cents = BigInt(cost.toFixed(2).replace(".", ""));
  const numerator = cents * BigInt(10000 + basisPoints);
  const divisor = BigInt(100) * BigInt(10000) * BigInt(rounding);
  const adjustment = nearestWon ? divisor / BigInt(2) : divisor - BigInt(1);
  const result = Number((numerator + adjustment) / divisor) * rounding;
  if (!Number.isSafeInteger(result) || result > 1e12) throw new Error("판매가 범위를 초과했습니다.");
  return result;
}
export function resolvePriceRule(item: PriceItem, groups: readonly MarginGroup[], categories: readonly MarginCategory[] = [], defaultMargin = 0, defaultRounding = 10) {
  const groupId = item.groupId ?? categories.find(c => c.category === item.category)?.groupId;
  const group = groups.find(g => g.id === groupId);
  return {
    margin: item.itemMargin ?? group?.margin ?? defaultMargin,
    rounding: group?.rounding ?? defaultRounding,
    source: item.directPrice !== null ? "direct" : item.itemMargin !== null ? "item" : group ? "group" : "default"
  };
}
export function calculateItemPrice(item: PriceItem, groups: readonly MarginGroup[], categories: readonly MarginCategory[] = [], defaultMargin = 0, defaultRounding = 10) {
  const rule = resolvePriceRule(item, groups, categories, defaultMargin, defaultRounding);
  return calculatePrice(item.cost, rule.margin, rule.rounding, item.directPrice);
}
export function needsRecalculation(item: PriceItem, groups: readonly MarginGroup[], categories: readonly MarginCategory[] = [], defaultMargin = 0, defaultRounding = 10) {
  const rule = resolvePriceRule(item, groups, categories, defaultMargin, defaultRounding);
  return Boolean(item.directPrice === null && item.active && item.cost > 0 && (
    item.appliedCost !== item.cost || item.appliedMargin !== rule.margin || item.appliedRounding !== rule.rounding
  ));
}
