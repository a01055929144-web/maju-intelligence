import { purchaseMarkupPrice, resolvePriceRule, type PriceItem, type PriceState } from "./price-rules";

export function needsSalesPrice(item: PriceItem) {
  return item.cost > 0 && item.price === 0;
}

export function previewBulkMargin(items: PriceItem[], state: Pick<PriceState, "groups" | "categories" | "defaultMargin" | "defaultRounding">, margin: number | null, nearestWon = false) {
  try {
    return items.map(item => {
      const rule = resolvePriceRule(item, state.groups, state.categories, state.defaultMargin, state.defaultRounding);
      const rate = margin === null ? rule.margin : Math.round(margin * 100) / 100;
      const rounding = nearestWon ? 1 : rule.rounding;
      const price = purchaseMarkupPrice(item.cost, rate, rounding, item.directPrice, nearestWon);
      return { item, price, rate, rounding };
    });
  } catch {
    return null;
  }
}
