import { PURCHASE_IMPORT_FIELDS, type PurchaseImportMapping, type PurchaseSheet } from "../../domains/pricing/purchase-import";

export function purchaseColumnKey(companyId: string, sheet: PurchaseSheet) {
  return JSON.stringify(["purchase-columns-v1", companyId, sheet.columns.map(column => column.header)]);
}

export function readPurchaseColumns(companyId: string, sheet: PurchaseSheet): PurchaseImportMapping | undefined {
  if (!companyId) return;
  try {
    const saved = JSON.parse(localStorage.getItem(purchaseColumnKey(companyId, sheet)) ?? "null");
    if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
    const mapping: PurchaseImportMapping = {};
    const used = new Set<number>();
    for (const { key } of PURCHASE_IMPORT_FIELDS) {
      const index = saved[key];
      if (index === undefined) continue;
      if (!Number.isInteger(index) || !sheet.columns[index] || used.has(index)) return;
      mapping[key] = index;
      used.add(index);
    }
    if (mapping.name !== undefined && mapping.cost !== undefined) return mapping;
  } catch { return; }
}
