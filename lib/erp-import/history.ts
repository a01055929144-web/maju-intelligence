import { isFeatureEnabled } from "@/lib/feature-flags";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { supabaseRequest } from "@/lib/store";

export function erpFileIngestEnabled(companyId: string) {
  return Boolean(companyId) && (process.env.ERP_FILE_INGEST_COMPANY_IDS || "")
    .split(",").some(id => id.trim() === companyId);
}

export function erpImportHistoryKinds(companyId: string, canSell: boolean, canBuy: boolean) {
  if (!erpFileIngestEnabled(companyId)) return [];
  const kinds: Array<"sales" | "purchase"> = [];
  if (canSell && isFeatureEnabled("DELIVERY_ROUTE_IMPORT", companyId)) kinds.push("sales");
  if (canBuy && priceSheetsEnabled() && isFeatureEnabled("PRICING", companyId)) kinds.push("purchase");
  return kinds;
}

type Execution = {
  id: string;
  file_kind: "sales" | "purchase";
  source: "manual" | "bot";
  result: "claimed" | "processed" | "failed" | "needs_review";
  row_count: number;
  review_count: number;
  created_at: string;
};

export function listErpImportHistory(companyId: string, kinds: ReturnType<typeof erpImportHistoryKinds>) {
  if (!kinds.length) return Promise.resolve([]);
  return supabaseRequest<Execution[]>(
    `erp_import_executions?select=id,file_kind,source,result,row_count,review_count,created_at&company_id=eq.${encodeURIComponent(companyId)}&file_kind=in.(${kinds.join(",")})&order=created_at.desc,id.desc&limit=30`,
  );
}
