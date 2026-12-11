import { supabaseRequest } from "@/lib/store";
import type { PendingPurchaseImportRow, PurchaseImportRecoveryRow } from "@/domains/pricing/purchase-import-recovery";

type RecoveryRow = {
  id: string; source_file_name: string; source_sheet_name: string; source_headers: string[];
  source_row_number: number; raw_values: string[]; error_columns: string[]; reasons: string[];
  status: "pending" | "resolved"; created_at: string;
};

export function purchaseImportRecoveryEnabled(companyId: string) {
  return (process.env.FEATURE_PURCHASE_IMPORT_RECOVERY_COMPANY_IDS || "").split(",").some(id => id.trim() === companyId);
}

const fromRow = (row: RecoveryRow): PurchaseImportRecoveryRow => ({
  id: row.id, sourceFileName: row.source_file_name, sourceSheetName: row.source_sheet_name,
  sourceHeaders: row.source_headers, sourceRowNumber: row.source_row_number, rawValues: row.raw_values,
  errorColumns: row.error_columns, reasons: row.reasons, status: row.status, createdAt: row.created_at
});

export async function listPendingPurchaseImportRows(companyId: string) {
  const rows = await supabaseRequest<RecoveryRow[]>(`purchase_cost_import_pending_rows?select=id,source_file_name,source_sheet_name,source_headers,source_row_number,raw_values,error_columns,reasons,status,created_at&company_id=eq.${encodeURIComponent(companyId)}&status=eq.pending&order=created_at.desc,source_row_number.asc&limit=5000`);
  return rows.map(fromRow);
}

export async function savePendingPurchaseImportRows(companyId: string, digest: string, rows: PendingPurchaseImportRow[]) {
  const saved = await supabaseRequest<RecoveryRow[]>("purchase_cost_import_pending_rows?on_conflict=company_id,source_digest,source_row_number", {
    method: "POST", headers: { Prefer: "resolution=ignore-duplicates,return=representation" },
    body: JSON.stringify(rows.map(row => ({ company_id: companyId, source_digest: digest,
      source_file_name: row.sourceFileName, source_sheet_name: row.sourceSheetName, source_headers: row.sourceHeaders,
      source_row_number: row.sourceRowNumber, raw_values: row.rawValues, error_columns: row.errorColumns,
      reasons: row.reasons, status: "pending" })))
  });
  const existing = await supabaseRequest<RecoveryRow[]>(`purchase_cost_import_pending_rows?select=id,source_file_name,source_sheet_name,source_headers,source_row_number,raw_values,error_columns,reasons,status,created_at&company_id=eq.${encodeURIComponent(companyId)}&source_digest=eq.${digest}&source_row_number=in.(${rows.map(row => row.sourceRowNumber).join(",")})&status=eq.pending`);
  return [...saved, ...existing.filter(row => !saved.some(item => item.id === row.id))].map(fromRow);
}

export async function resolvePendingPurchaseImportRows(companyId: string, ids: string[], batchId: string) {
  const batches = await supabaseRequest<Array<{ id: string; status: string; rows: Array<{ recoveryId?: string }> }>>(
    `purchase_cost_date_batches_v2?select=id,status,rows&company_id=eq.${encodeURIComponent(companyId)}&id=eq.${batchId}&status=eq.completed&limit=1`);
  const storedIds = new Set((batches[0]?.rows || []).flatMap(row => row.recoveryId ? [row.recoveryId] : []));
  const verified = ids.filter(id => storedIds.has(id));
  if (!verified.length) return 0;
  const resolved = await supabaseRequest<Array<{ id: string }>>(`purchase_cost_import_pending_rows?select=id&company_id=eq.${encodeURIComponent(companyId)}&id=in.(${verified.map(id => encodeURIComponent(id)).join(",")})&status=eq.pending`, {
    method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "resolved", resolved_batch_id: batchId, resolved_at: new Date().toISOString() })
  });
  const alreadyResolved = await supabaseRequest<Array<{ id: string }>>(`purchase_cost_import_pending_rows?select=id&company_id=eq.${encodeURIComponent(companyId)}&id=in.(${verified.map(id => encodeURIComponent(id)).join(",")})&status=eq.resolved&resolved_batch_id=eq.${batchId}`);
  return new Set([...resolved.map(row => row.id), ...alreadyResolved.map(row => row.id)]).size;
}
