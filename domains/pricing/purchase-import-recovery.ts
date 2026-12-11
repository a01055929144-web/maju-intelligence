export type PurchaseImportRecoveryRow = {
  id: string;
  sourceFileName: string;
  sourceSheetName: string;
  sourceHeaders: string[];
  sourceRowNumber: number;
  rawValues: string[];
  errorColumns: string[];
  reasons: string[];
  status: "pending" | "resolved";
  createdAt: string;
};

export type PendingPurchaseImportRow = Omit<PurchaseImportRecoveryRow, "id" | "status" | "createdAt">;

const textList = (value: unknown, max: number, itemMax: number) => Array.isArray(value) && value.length <= max
  && value.every(item => typeof item === "string" && item.length <= itemMax);

export function validPendingPurchaseImportRows(value: unknown): value is PendingPurchaseImportRow[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 5000 && value.every(row => {
    if (!row || typeof row !== "object" || Array.isArray(row)) return false;
    const item = row as Record<string, unknown>;
    return typeof item.sourceFileName === "string" && item.sourceFileName.length > 0 && item.sourceFileName.length <= 255
      && typeof item.sourceSheetName === "string" && item.sourceSheetName.length <= 255
      && Number.isInteger(item.sourceRowNumber) && Number(item.sourceRowNumber) > 0
      && textList(item.sourceHeaders, 200, 255) && textList(item.rawValues, 200, 5000)
      && textList(item.errorColumns, 20, 100) && textList(item.reasons, 20, 500);
  });
}

export function recoveryCsv(rows: PurchaseImportRecoveryRow[]) {
  if (!rows.length) return "";
  const originalHeaders = rows[0].sourceHeaders;
  const cell = (value: unknown) => `"${String(value ?? "").replace(/"/g, '""')}"`;
  const headers = ["MAJU 복구 ID", "MAJU 원본 파일", "MAJU 원본 시트", "MAJU 원본 행", "MAJU 오류 열", "MAJU 사유", ...originalHeaders];
  return [headers, ...rows.map(row => [row.id, row.sourceFileName, row.sourceSheetName, row.sourceRowNumber,
    row.errorColumns.join(" · "), row.reasons.join(" · "), ...row.rawValues])]
    .map(line => line.map(cell).join(",")).join("\r\n");
}
