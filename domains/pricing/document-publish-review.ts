import type { PrintLine } from "./document";
import { calculatePrice, resolvePriceRule, type PriceState } from "./price-rules";
import { marginPercent } from "./price-health";

export type ReviewPrices = Pick<PriceState, "items" | "groups" | "categories" | "defaultMargin" | "defaultRounding"> & {
  soldOutIds: ReadonlySet<string>;
  stockEnabled: boolean;
};

export function documentPriceEdit(line: PrintLine, shown: number, includesTax: boolean): PrintLine {
  if (line.promotionId) return line;
  const net = includesTax && line.taxType === "taxable" && !line.priceIncludesTax ? Math.round(shown / 1.1) : shown;
  return { ...line, price: net, priceSource: "edited" };
}

export function reviewSheetLines(lines: readonly PrintLine[], state: ReviewPrices | null) {
  const products = new Map(state?.items.map(item => [item.id, item] as const));
  return lines.map((line, index) => {
    const item = products.get(line.productId);
    const rule = state && item ? resolvePriceRule(item, state.groups, state.categories, state.defaultMargin, state.defaultRounding) : null;
    const net = line.priceIncludesTax && line.taxType === "taxable" ? Math.round(line.price / 1.1) : line.price;
    const zero = line.visible && line.price === 0;
    const tax = line.taxType !== "taxable" && line.taxType !== "exempt";
    const soldOut = line.visible && (Boolean(state?.soldOutIds.has(line.productId)) || Boolean(line.promotionId && line.remaining === 0));
    const unchecked = line.visible && (!item || !item.active || !(item.cost > 0));
    const margin = !unchecked && item && !tax && !zero ? marginPercent({ cost: item.cost, price: net }) : null;
    const below = margin !== null && rule !== null && margin + 1e-9 < rule.margin;
    const suggested = item && rule && !unchecked && !line.promotionId && !tax && !line.priceIncludesTax && item.cost <= (1e12 - rule.rounding) / (1 + rule.margin / 100)
      ? calculatePrice(item.cost, rule.margin, rule.rounding) : null;
    return { line, index, zero, tax, soldOut, below, margin, target: rule?.margin, suggested, unchecked,
      needsReview: Boolean(zero || tax || soldOut || below || unchecked) };
  });
}
