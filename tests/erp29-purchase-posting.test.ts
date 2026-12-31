// ERP-29: run explicitly with ERP29_MEMORY_PG=1 and @electric-sql/pglite 0.3.14
// in a disposable test workspace. No connection URL or persistent data directory.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping } from "../domains/pricing/purchase-import";
import { buildPurchaseDateRows, type PurchaseDateRow } from "../domains/pricing/purchase-cost-date";

const request = vi.hoisted(() => vi.fn());
vi.mock("../lib/store", () => ({ supabaseRequest: request }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: async () => ({ ok: true, companyId, customerSession: { name: "합성 담당" } }) }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: () => true }));
import { POST } from "../app/api/price-sheets/costs/date-batches/route";

const companyId = "00000000-0000-0000-0000-00000000000a";
const productId = "10000000-0000-0000-0000-000000000001";
const supplierId = "20000000-0000-0000-0000-000000000001";
const date = "2026-01-05";
const draft = "docs/sql-drafts/20261230-erp-19-purchase-receipt-documents";
afterEach(() => vi.unstubAllEnvs());

it.skipIf(process.env.ERP29_MEMORY_PG !== "1")("ERP-29 합성 회사 매입 업로드 → 확정 전표 → 입고·매입처 원장", async () => {
  const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
  const db = new PGlite();
  request.mockReset();
  try {
    // ERP-19 fixture: use its schema, actual trigger functions and matched products only.
    const fixture = readFileSync(draft + ".pg17.test.sql", "utf8");
    const end = fixture.indexOf("create function pg_temp.add_receipt");
    expect(end).toBeGreaterThan(0);
    await db.exec(fixture.slice(0, end).replace(/^\\set .*$/m, "")
      .replace(/^\\ir .*$/m, () => readFileSync(draft + ".sql", "utf8")));
    vi.stubEnv("PRICE_SHEETS_ENABLED", "true");
    vi.stubEnv("FEATURE_PRICING_COMPANY_IDS", companyId);
    vi.stubEnv("FEATURE_PURCHASE_COST_DATE_V2_COMPANY_IDS", companyId);
    const supplier = await db.query("select name from product_suppliers where id=$1 and company_id=$2", [supplierId, companyId]);
    const sheet = buildPurchaseSheet([
      ["ERP 코드", "품목", "단위", "구매일", "단가", "수량", "공급가액", "부가세", "합계"],
      ["T-001", "합성 품목", "EA", date, 1000, 3, 3000, 300, 3300],
    ]);
    const { lines } = parsePurchaseLines(sheet, suggestPurchaseMapping(sheet), "excluded");
    expect(lines).toHaveLength(1);
    const rows = buildPurchaseDateRows([{ ...lines[0], productId, supplier: supplier.rows[0].name, taxType: "taxable" }], [2], []);
    expect(rows[0]).toMatchObject({ productId, quantity: 3, unitPrice: 1000, priceDate: date });
    const batchId = crypto.randomUUID();
    const calls: string[] = [];
    request.mockImplementation(async (path: string, options?: RequestInit) => {
      if (path.startsWith("product_catalog?")) {
        expect(path).toContain("company_id=eq." + companyId);
        return [{ id: productId, sales_unit: "EA" }];
      }
      calls.push(path);
      const body = JSON.parse(String(options?.body));
      expect(body.p_company).toBe(companyId);
      // Only emulate the persistence adapter: pass the actual upload payload to ERP-19.
      if (path === "rpc/save_purchase_cost_date_batch_v2") {
        expect(body.p_batch).toBe(batchId);
        expect(body.p_rows).toHaveLength(1);
        const row: PurchaseDateRow = body.p_rows[0];
        await db.query(`insert into purchase_receipt_lines(company_id,receipt_date,dedupe_key,line_key,
          product_catalog_id,supplier_name,erp_code,product_name,unit,quantity,unit_price,
          price_includes_vat,tax_type,unit_cost_ex_vat,source_row_number,source,purchase_cost_date_batch_id)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'upload',$16)`,
          [body.p_company,row.priceDate,batchId,row.lineKey,row.productId,row.supplierName,row.erpCode,
            row.productName,row.unit,row.quantity,row.unitPrice,row.priceIncludesVat,row.taxType,row.cost,
            row.selectedSourceRowNumber,body.p_batch]);
        return { batchId, status: "completed", rowCount: 1, recalcRunId: null, historyOnlyProductCount: 0 };
      }
      expect(path).toBe("rpc/post_purchase_receipt_documents");
      const rpc = await db.query("select public.post_purchase_receipt_documents($1,$2,$3,$4) result",
        [body.p_company, body.p_from, body.p_to, body.p_actor_name]);
      return rpc.rows[0].result;
    });
    const send = async (body: object) => {
      const response = await POST(new NextRequest("http://127.0.0.1/api/price-sheets/costs/date-batches", {
        method: "POST", body: JSON.stringify({ companyId, ...body }),
      }));
      expect(response.status).toBe(200);
      return response.json();
    };
    const save = { action: "save", batchId, receiptDate: date, fileName: "synthetic.csv", rows };
    vi.stubEnv("FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS", "00000000-0000-0000-0000-00000000000b");
    const denied = await POST(new NextRequest("http://127.0.0.1/api/price-sheets/costs/date-batches", {
      method: "POST", body: JSON.stringify({ companyId, action: "post-documents", from: date, to: date }),
    }));
    expect(denied.status).toBe(404);
    expect(request).not.toHaveBeenCalled();
    vi.stubEnv("FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS", companyId);
    const upload = await send(save);
    expect(calls).toEqual(["rpc/save_purchase_cost_date_batch_v2", "rpc/post_purchase_receipt_documents"]);
    expect(upload).toMatchObject({ batchId, rowCount: 1, purchaseDocuments: {
      documentsCreated: 1, linesPosted: 1, inventoryPendingLines: 0, failedWindows: [],
    } });
    const reconcile = async () => {
      const { rows: balances } = await db.query(`
        select d.id, d.total_amount::int as total, l.quantity::int as quantity, b.on_hand_quantity::int as stock,
               m.quantity_delta::int as movement, e.amount::int as payable
        from business_documents d
        join business_document_lines l on l.company_id=d.company_id and l.document_id=d.id
        join supplier_product_matches s on s.company_id=d.company_id and s.supplier_product_id=l.supplier_product_id
          and s.match_status='confirmed'
        join inventory_balances b on b.company_id=d.company_id and b.product_catalog_id=s.product_catalog_id
        join inventory_movements m on m.company_id=d.company_id and m.source_document_id=d.id and m.product_catalog_id=s.product_catalog_id
        join partner_ledger_entries e on e.company_id=d.company_id and e.source_document_id=d.id and e.supplier_id=d.supplier_id
        where d.company_id=$1 and d.supplier_id=$2 and d.document_date=$3 and s.product_catalog_id=$4 and m.movement_type='purchase_in'
          and d.document_type='purchase' and d.status='confirmed' and d.source_type='upload'
          and e.entry_type='purchase' and e.partner_type='supplier'`, [companyId, supplierId, date, productId]);
      expect(balances).toEqual([{ id: expect.any(String), total: 3300, quantity: 3, stock: 3, movement: 3, payable: 3300 }]);
      const net = await db.query(`select sum(amount)::int as payable from partner_ledger_entries
        where company_id=$1 and supplier_id=$2`, [companyId, supplierId]);
      expect(net.rows).toEqual([{ payable: 3300 }]);
      return balances[0].id;
    };
    const original = await reconcile();
    const retry = await send({ action: "post-documents", from: date, to: date });
    expect(retry.purchaseDocuments).toMatchObject({ documentsCreated: 1, documentsCancelled: 1, failedWindows: [] });
    expect(await reconcile()).not.toBe(original);
    const other = await db.query(`select count(*)::int as n from (
      select company_id from business_documents union all select company_id from inventory_balances
      union all select company_id from partner_ledger_entries
    ) effects where company_id <> $1`, [companyId]);
    expect(other.rows).toEqual([{ n: 0 }]);
    expect((await db.query("select count(*)::int as n from purchase_receipt_lines")).rows).toEqual([{ n: 1 }]);
  } finally {
    await db.close();
  }
}, 60_000);
