type Result = {
  skippedRowNumbers?: unknown;
  duplicateWarnings?: unknown;
  normalizedBatchFailures?: unknown;
};

export function customerImportOutcome(total: number, saved: number, result: Result) {
  if (!Number.isSafeInteger(saved) || saved < 0 || saved > total) return null;
  const skipped = new Map<number, string>();
  const empty = Array.isArray(result.skippedRowNumbers) ? result.skippedRowNumbers : [];
  const duplicates = Array.isArray(result.duplicateWarnings) ? result.duplicateWarnings : [];
  for (const line of empty) {
    if (!Number.isSafeInteger(line) || line < 1 || line > total || skipped.has(line)) return null;
    skipped.set(line, "상호명 누락");
  }
  // 서버의 동명 검사는 상호명이 빈 행을 제외한 뒤의 순번을 사용한다.
  const remaining = Array.from({ length: total }, (_, index) => index + 1).filter(line => !skipped.has(line));
  for (const warning of duplicates) {
    const line = remaining[warning?.rowNumber - 1];
    if (!Number.isSafeInteger(warning?.rowNumber) || !line || skipped.has(line)) return null;
    skipped.set(line, "같은 이름의 기존 거래처");
  }
  const failures = Array.isArray(result.normalizedBatchFailures) ? result.normalizedBatchFailures : [];
  const failed = failures.reduce((sum, batch) => sum + (Number.isSafeInteger(batch?.rows) && batch.rows > 0 ? batch.rows : NaN), 0);
  if (saved + skipped.size + failed !== total) return null;
  return {
    empty: empty.length, duplicates: duplicates.length, failed,
    lines: Array.from(skipped).sort(([a], [b]) => a - b).map(([line, reason]) => ({ line, reason })),
  };
}
