// inventory_stocktake_lines.counted_quantity stores numeric(14,3).
export const STOCKTAKE_QUANTITY_ERROR = "실사 수량은 0 이상이며 소수 셋째 자리까지만 입력할 수 있습니다.";

export function isStocktakeQuantity(value: number) {
  return Number.isFinite(value)
    && value >= 0
    && value <= 99_999_999_999.999
    && Math.round(value * 1000) / 1000 === value;
}
