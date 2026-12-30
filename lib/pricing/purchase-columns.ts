import { PURCHASE_IMPORT_FIELDS, type PurchaseImportMapping, type PurchaseSheet } from "../../domains/pricing/purchase-import";

export async function purchaseColumnKey(sheet: PurchaseSheet) {
  const headers = JSON.stringify(sheet.columns.map(column => column.header));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(headers));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

export function validPurchaseColumns(value: unknown, count: number): value is PurchaseImportMapping {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const mapping = value as PurchaseImportMapping;
  const entries = Object.entries(mapping);
  return mapping.name !== undefined && mapping.cost !== undefined
    && new Set(Object.values(mapping)).size === entries.length
    && entries.every(([key, index]) => PURCHASE_IMPORT_FIELDS.some(field => field.key === key)
      && Number.isInteger(index) && index >= 0 && index < count);
}

export async function purchaseColumns(companyId: string, sheet: PurchaseSheet, mapping?: PurchaseImportMapping) {
  const key = await purchaseColumnKey(sheet);
  const query = new URLSearchParams({ companyId, key, count: String(sheet.columns.length) });
  const response = await fetch(`/api/price-sheets/costs/columns?${query}`, {
    method: mapping ? "PUT" : "GET",
    signal: AbortSignal.timeout(5000),
    ...(mapping && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(mapping) })
  });
  if (!response.ok) throw new Error("열 연결 요청 실패");
  const result = await response.json();
  return validPurchaseColumns(result.mapping, sheet.columns.length) ? result.mapping : undefined;
}
