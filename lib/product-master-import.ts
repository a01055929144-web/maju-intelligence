import { planErpMaster, type ErpMasterProduct, type ErpMasterRow } from "../domains/product/erp-master";
import { PLACEHOLDER_SUPPLIER, resolveExistingSupplierName } from "../domains/pricing/supplier-name";
import { allRows } from "./all-rows";
import { supabaseRequest as db } from "./store";

const enc = encodeURIComponent;
type Row = Record<string, unknown>;
export class ProductMasterError extends Error {}

async function loadProducts(companyId: string) {
  const read = (path: string) => allRows<Row>((next) => db<Row[]>(next), `${path}&company_id=eq.${enc(companyId)}`);
  const [products, matches, sources, suppliers] = await Promise.all([
    read("product_catalog?select=id,product_code,canonical_name,purchase_product_name,sales_unit,purchase_unit,tax_type,is_active,default_supplier_id&order=id"),
    read("supplier_product_matches?select=product_catalog_id,supplier_product_id&match_status=in.(auto,confirmed)&order=id"),
    read("supplier_products?select=id,supplier_id,raw_name,raw_spec&order=id"),
    read("product_suppliers?select=id,name&order=id"),
  ]);
  const names = new Map(suppliers.map((row) => [String(row.id), String(row.name)]));
  const sourceById = new Map(sources.map((row) => [String(row.id), row]));
  const linked = new Map<string, ErpMasterProduct["sources"]>();
  for (const match of matches) {
    const source = sourceById.get(String(match.supplier_product_id));
    if (!source) continue;
    const supplier = names.get(String(source.supplier_id)) || "";
    linked.set(String(match.product_catalog_id), [...(linked.get(String(match.product_catalog_id)) || []),
      { name: String(source.raw_name || ""), spec: String(source.raw_spec || ""), supplier: supplier === PLACEHOLDER_SUPPLIER ? "" : supplier }]);
  }
  return {
    supplierNames: Array.from(names.values()),
    products: products.map((row): ErpMasterProduct => ({
      id: String(row.id), code: String(row.product_code || ""), name: String(row.canonical_name || row.purchase_product_name || ""),
      managementName: String(row.purchase_product_name || ""), unit: String(row.sales_unit || row.purchase_unit || ""),
      taxType: row.tax_type === "taxable" || row.tax_type === "exempt" ? row.tax_type : undefined,
      hidden: row.is_active === false, sources: linked.get(String(row.id)) || [],
      defaultSupplier: row.default_supplier_id ? names.get(String(row.default_supplier_id)) : undefined,
    })),
  };
}

export async function previewProductMaster(companyId: string, rows: readonly ErpMasterRow[], picks: Record<string, string> = {}) {
  const { products } = await loadProducts(companyId);
  return planErpMaster(rows, products, picks);
}

/** 저장 직전에 다시 맞춰 보고, 미리보기와 개수가 다르면 저장하지 않는다. DB 함수가 한 번에 모두 반영하거나 모두 취소한다. */
export async function applyProductMaster(input: { companyId: string; fileName: string; actor: string; rows: readonly ErpMasterRow[]; picks: Record<string, string>; expected: { matched: number; create: number } }) {
  const { products, supplierNames } = await loadProducts(input.companyId);
  const plan = planErpMaster(input.rows, products, input.picks);
  if (plan.matched.length !== input.expected.matched || plan.create.length !== input.expected.create)
    throw new ProductMasterError("미리보기 뒤 상품 목록이 바뀌었습니다. 다시 확인한 뒤 저장해 주세요.");
  // 규격에 단위가 없는 새 상품은 낱개로 등록한다(기존 상품도 같은 경우 대부분 EA). 기존 상품의 단위는 바꾸지 않는다.
  const write = (row: ErpMasterRow, productId: string | null) => ({ ...row, unit: row.unit || (productId ? "" : "EA"), supplier: row.supplier ? resolveExistingSupplierName(row.supplier, supplierNames) : "", productId });
  const payload = [...plan.matched.filter((item) => item.changed).map((item) => write(item.row, item.productId)), ...plan.create.map((row) => write(row, null))];
  if (!payload.length) return { importId: null, updated: 0, created: 0 };
  return db<{ importId: string | null; updated: number; created: number }>("rpc/apply_product_master", {
    method: "POST", body: JSON.stringify({ p_company: input.companyId, p_file_name: input.fileName, p_actor: input.actor, p_rows: payload }),
  });
}

export function restoreProductMaster(companyId: string, importId: string) {
  return db<{ restoredCodes: number; deleted: number; kept: number }>("rpc/restore_product_master_import", {
    method: "POST", body: JSON.stringify({ p_company: companyId, p_import: importId }),
  });
}
