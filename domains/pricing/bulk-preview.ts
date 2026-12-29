import { calculatePrice, resolvePriceRule, type PriceItem, type PriceState } from "./price-rules";

export function needsSalesPrice(item: PriceItem) {
  return item.cost > 0 && item.price === 0;
}

export function previewBulkMargin(items: PriceItem[], state: Pick<PriceState, "groups" | "categories" | "defaultMargin" | "defaultRounding">, margin: number) {
  try {
    return items.map(item => {
      const { rounding } = resolvePriceRule(item, state.groups, state.categories, state.defaultMargin, state.defaultRounding);
      const price = calculatePrice(item.cost, Math.round(margin * 100) / 100, rounding, item.directPrice);
      return { item, price };
    });
  } catch {
    return null;
  }
}
