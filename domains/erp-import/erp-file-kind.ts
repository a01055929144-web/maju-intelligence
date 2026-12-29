export type ErpFileKind = "sales" | "purchase";

const SALES_SHEETS = new Set(["판매현황내역", "판매조회"]);
const PURCHASE_SHEETS = new Set(["구매현황내역"]);

export function erpFileKind(sheetNames: readonly string[]): ErpFileKind | null {
  const kinds = new Set(sheetNames.map(name => name.trim()).flatMap(name =>
    SALES_SHEETS.has(name) ? ["sales" as const] : PURCHASE_SHEETS.has(name) ? ["purchase" as const] : [],
  ));
  if (kinds.size > 1) throw new Error("erp_file_kind_ambiguous");
  return kinds.values().next().value ?? null;
}
