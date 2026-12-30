type MasterRow = {
  id: string;
  productCode?: string;
  taxType?: string;
  purchaseUnit: string;
  missingPurchaseUnit?: boolean;
  salesUnit?: string;
  category?: string;
};

export function masterQualityIssues(items: readonly MasterRow[]) {
  const counts = new Map<string, number>();
  for (const item of items) {
    const code = item.productCode?.trim();
    if (code) counts.set(code, (counts.get(code) ?? 0) + 1);
  }

  const issues = new Map<string, string[]>();
  for (const item of items) {
    const reasons: string[] = [];
    if ((counts.get(item.productCode?.trim() ?? "") ?? 0) > 1) reasons.push("코드 중복");
    if (!item.taxType?.trim()) reasons.push("과세 미입력");
    if (item.missingPurchaseUnit || !item.purchaseUnit?.trim()) reasons.push("매입 단위 미입력");
    if (!item.salesUnit?.trim()) reasons.push("판매 단위 미입력");
    if (!item.category?.trim() || item.category.trim() === "미분류") reasons.push("구분 없음");
    if (reasons.length) issues.set(item.id, reasons);
  }
  return issues;
}
