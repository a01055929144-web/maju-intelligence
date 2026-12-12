/** Keep the order quantity precision identical in editors and submission. */
export function hasOrderQuantityPrecision(value: number): boolean {
  return Number.isFinite(value) && Number(value.toFixed(3)) === value;
}

/** Sale-unit steps preserve invalid drafts for the editor to handle. */
export function stepOrderQuantity(value: string | number | null, direction: -1 | 1, min = 0, max = 100000): number | null {
  const current = Number(value);
  if (!hasOrderQuantityPrecision(current) || current < 0 || current > max) return null;
  return Math.min(max, Math.max(min, Number((current + direction).toFixed(3))));
}
