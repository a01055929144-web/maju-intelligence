import type { PurchasePriceConflict } from "@/domains/pricing/purchase-import";

/** 같은 날 가격 2개 선택 중 아직 있는 그룹·후보 행("hold" 포함)만 남깁니다. */
export function keepValidConflictChoices(prev: Record<string, string>, conflicts: readonly PurchasePriceConflict[]): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const group of conflicts) {
    const choice = prev[group.key];
    if (choice === "hold" || (choice && group.candidates.some((line) => String(line.rowNumber) === choice))) kept[group.key] = choice;
  }
  return kept;
}
