type Line = { rowNumber: number; cost: number; productId?: string; purchaseDate?: string };

/** 현재가로 고른 0원 줄이 있으면 그 품목·날짜 전체를 보류(이력만 저장)로 돌립니다. */
export function holdZeroPriceRows(lines: readonly Line[], selectedRows: readonly number[]) {
  const groupKey = (line: Line) => `${line.productId}|${line.purchaseDate}`;
  const zero = lines.filter((line) => line.cost <= 0 && selectedRows.includes(line.rowNumber));
  const zeroGroups = new Set(zero.map(groupKey));
  const blocked = lines.filter((line) => zeroGroups.has(groupKey(line)));
  const blockedRows = new Set(blocked.map((line) => line.rowNumber));
  const remaining = lines.filter((line) => selectedRows.includes(line.rowNumber) && !blockedRows.has(line.rowNumber));
  return {
    zeroCount: zero.length,
    selectedRows: selectedRows.filter((row) => !blockedRows.has(row)),
    /** 품목·날짜마다 대표 한 줄 */
    heldRows: blocked.filter((line, index) => blocked.findIndex((other) => groupKey(other) === groupKey(line)) === index).map((line) => line.rowNumber),
    productIds: new Set(remaining.map((line) => line.productId))
  };
}
