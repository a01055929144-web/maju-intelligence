import { calculateItemPrice, type PriceItem, type PriceState } from "@/domains/pricing/price-rules";

/** 저장 전 미리보기(읽기만). 판매가 계산은 저장 뒤와 같은 규칙(calculateItemPrice)을 씁니다. */
export function countSalePriceChanges(items: readonly PriceItem[], rules: Pick<PriceState, "groups" | "categories" | "defaultMargin" | "defaultRounding">, newCosts: ReadonlyMap<string, number>) {
  return items.filter((item) => {
    const cost = newCosts.get(item.id);
    if (cost === undefined || !item.active || item.directPrice !== null || cost <= 0) return false;
    return calculateItemPrice({ ...item, cost }, rules.groups, rules.categories, rules.defaultMargin, rules.defaultRounding) !== item.price;
  }).length;
}

export function countAffectedDocuments(documents: ReadonlyArray<{ content: { lines: ReadonlyArray<{ productId: string }> } }>, productIds: ReadonlySet<string>) {
  return documents.filter((document) => document.content.lines.some((line) => productIds.has(line.productId))).length;
}
