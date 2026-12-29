import { supabaseRequest } from "@/lib/store";
import { purchaseCostRepository } from "@/lib/pricing/purchase-cost-repository";
import type { PurchaseFileRepository } from "@/application/pricing/import-purchase-file";

/** Server-only adapter for the authenticated ERP entry; never import into a client component. */
export const purchaseFileRepository: PurchaseFileRepository = {
  async load(companyId) {
    const company = encodeURIComponent(companyId);
    const [catalog, codes, suppliers] = await Promise.all([
      purchaseCostRepository.list(companyId),
      supabaseRequest<Array<{ id: string; code: string; supplier_id: string | null }>>(
        `purchase_cost_excluded_codes?select=id,code,supplier_id&company_id=eq.${company}&order=id&limit=5000`),
      supabaseRequest<Array<{ id: string; name: string }>>(
        `product_suppliers?select=id,name&company_id=eq.${company}&order=id&limit=2000`),
    ]);
    if (codes.length >= 5000 || suppliers.length >= 2000) throw new Error("매입 제외 코드 조회 범위를 확인해 주세요.");
    const names = new Map(suppliers.map(supplier => [supplier.id, supplier.name]));
    return { products: catalog.products, excludedCodes: codes.map(code => {
      const supplierName = code.supplier_id ? names.get(code.supplier_id) : null;
      if (supplierName === undefined) throw new Error("제외 코드의 매입처 연결을 확인해 주세요.");
      return { id: code.id, code: code.code, supplierName };
    }) };
  },
  async saveHistory(companyId, rows) {
    if (rows.some(row => row.company_id !== companyId)) throw new Error("같은 회사의 매입 기록만 저장할 수 있습니다.");
    // Same receipts key and upsert as the manual API, without tax/catalog enrichment,
    // price writes, date-batch replacement or pricing_p0_command(recalculate).
    for (let offset = 0; offset < rows.length; offset += 500) {
      await supabaseRequest("purchase_receipt_lines?on_conflict=company_id,dedupe_key", {
        method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify(rows.slice(offset, offset + 500)),
      });
    }
  },
};
