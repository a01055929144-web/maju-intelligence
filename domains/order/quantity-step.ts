/** Sale-unit steps preserve the existing three-decimal order quantity contract. Invalid drafts remain editable. */
export function stepOrderQuantity(value: string | number | null, direction: -1 | 1, min = 0, max = 100000): number | null {
  const current = Number(value);
  if (!Number.isFinite(current) || current < 0 || current > max || Number(current.toFixed(3)) !== current) return null;
  return Math.min(max, Math.max(min, Number((current + direction).toFixed(3))));
}
