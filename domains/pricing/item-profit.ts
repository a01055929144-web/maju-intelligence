import { marginPercent } from "./price-health";
import { resolvePriceRule, type PriceItem, type PriceState } from "./price-rules";
import type { PurchaseHistoryItem } from "./purchase-receipt";

export type CostHistory = Pick<PurchaseHistoryItem, "productId" | "supplier" | "latestDate" | "latestCost" | "previousCost">;

export function isFreshCategory(category: string) {
  return !/냉동|가공|건조|통조림/.test(category)
    && /신선|농산|청과|채소|야채|과일|축산|정육|수산|생선|해산|계란|달걀/.test(category);
}

export function profitRows(items: readonly PriceItem[], state: PriceState, history: readonly CostHistory[]) {
  const recent = new Map<string, CostHistory>();
  for (const entry of history) {
    if (!entry.productId || !(entry.latestCost > 0)) continue;
    const previous = recent.get(entry.productId);
    if (!previous || previous.latestDate < entry.latestDate ||
      (previous.latestDate === entry.latestDate && entry.latestCost < previous.latestCost)) {
      recent.set(entry.productId, entry);
    }
  }
  return items.filter(item => item.active).map(item => {
    const rule = resolvePriceRule(item, state.groups, state.categories, state.defaultMargin, state.defaultRounding);
    const priced = item.price > 0 && item.cost > 0;
    const profit = priced ? item.price - item.cost : null;
    const receipt = recent.get(item.id);
    const change = receipt && receipt.previousCost !== undefined && receipt.previousCost > 0
      ? (receipt.latestCost - receipt.previousCost) / receipt.previousCost * 100 : null;
    // 0%도 명시한 기준이다. 화면 표시용 소수점 반올림 전에 비교한다.
    const below = profit !== null && Math.round(profit * 100) * 10000
      < Math.round(item.cost * 100) * Math.round(rule.margin * 100);
    return {
      ...item, category: item.category.trim() || "미분류", profit,
      margin: priced ? marginPercent(item) : null,
      profitRate: profit !== null ? profit / item.price * 100 : null,
      target: rule.margin, below, history: receipt, change, fresh: isFreshCategory(item.category)
    };
  });
}

export type ProfitRow = ReturnType<typeof profitRows>[number];

export function profitCategories(rows: ProfitRow[]) {
  const groups = new Map<string, ProfitRow[]>();
  for (const row of rows) {
    const items = groups.get(row.category) ?? [];
    items.push(row);
    groups.set(row.category, items);
  }
  return Array.from(groups, ([category, items]) => {
    const priced = items.filter(row => row.profit !== null);
    const mean = (value: (row: ProfitRow) => number) =>
      priced.length ? priced.reduce((sum, row) => sum + value(row), 0) / priced.length : null;
    return {
      category, count: items.length, priced: priced.length, below: items.filter(row => row.below).length,
      cost: mean(row => row.cost), price: mean(row => row.price),
      margin: mean(row => row.margin!), profitRate: mean(row => row.profitRate!)
    };
  });
}
