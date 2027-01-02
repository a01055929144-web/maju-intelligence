import { customerErpCode } from "../domains/product/customer-erp-code";
import { planErpMaster, type ErpMasterPlan, type ErpMasterProduct, type ErpMasterRow } from "../domains/product/erp-master";
import { PLACEHOLDER_SUPPLIER, resolveExistingSupplierName } from "../domains/pricing/supplier-name";
import { allRows } from "./all-rows";
import { supabaseRequest as db } from "./store";

const enc = encodeURIComponent;
type Row = Record<string, unknown>;
export class ProductMasterError extends Error {}

async function mergedSources(companyId: string) {
  if (!process.env.FEATURE_PRODUCT_MASTER_MERGE_COMPANY_IDS?.split(",").some(id => id.trim() === companyId)) return null;
  try {
    const ids = await db<string[]>("rpc/merge_product_master_v1", { method: "POST", body: JSON.stringify({ p_company: companyId }) });
    return new Set(ids);
  } catch (error) {
    if (error instanceof Error && /PGRST202|42883/.test(error.message)) return null;
    throw error;
  }
}

async function loadProducts(companyId: string) {
  const read = (path: string) => allRows<Row>((next) => db<Row[]>(next), `${path}&company_id=eq.${enc(companyId)}`);
  const [products, matches, sources, merged, suppliers] = await Promise.all([
    read("product_catalog?select=id,product_code,canonical_name,purchase_product_name,sales_unit,purchase_unit,tax_type,is_active,default_supplier_id&order=id"),
    read("supplier_product_matches?select=product_catalog_id,supplier_product_id&match_status=in.(auto,confirmed)&order=id"),
    read("supplier_products?select=id,supplier_id,raw_name,raw_spec&order=id"),
    mergedSources(companyId),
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
    // 일반 숨김 상품의 재매칭은 유지하고 합친 원본만 제외한다.
    mergeEnabled: merged !== null,
    products: products.filter(row => !merged?.has(String(row.id))).map((row): ErpMasterProduct => ({
      id: String(row.id), code: String(row.product_code || ""), name: String(row.canonical_name || row.purchase_product_name || ""),
      managementName: String(row.purchase_product_name || ""), unit: String(row.sales_unit || row.purchase_unit || ""),
      taxType: row.tax_type === "taxable" || row.tax_type === "exempt" ? row.tax_type : undefined,
      hidden: row.is_active === false, sources: linked.get(String(row.id)) || [],
      defaultSupplier: row.default_supplier_id ? names.get(String(row.default_supplier_id)) : undefined,
    })),
  };
}

export async function previewProductMaster(companyId: string, rows: readonly ErpMasterRow[], picks: Record<string, string> = {}): Promise<ErpMasterPlan & { owners?: { id: string; code: string; name: string }[] }> {
  const { products, mergeEnabled } = await loadProducts(companyId);
  const plan = planErpMaster(rows, products, picks);
  if (!mergeEnabled) return plan;
  const counts = new Map<string, number>();
  for (const { code } of products) counts.set(code.trim(), (counts.get(code.trim()) || 0) + 1);
  const uploaded = new Set(rows.map(row => row.code));
  const owners = products.filter(product => !product.hidden && customerErpCode(product.code) &&
    uploaded.has(product.code.trim()) && counts.get(product.code.trim()) === 1)
    .map(product => ({ id: product.id, name: product.name, code: product.code.trim() }));
  return { ...plan, owners };
}

export async function mergeProductMaster(companyId: string, rows: readonly ErpMasterRow[], sourceId: string, sourceName: string, targetId: string, targetName: string, code: string) {
  const plan = await previewProductMaster(companyId, rows);
  if (!plan.owners || !plan.review.some(row => row.productId === sourceId && row.name === sourceName)
    || !plan.owners.some(item => item.id === targetId && item.code === code && item.name === targetName)) {
    throw new ProductMasterError("상품과 사용 중인 코드를 다시 확인해 주세요.");
  }
  await db("rpc/merge_product_master_v1", { method: "POST", body: JSON.stringify({
    p_company: companyId, p_source: sourceId, p_target: targetId, p_code: code, p_old_name: sourceName, p_target_name: targetName,
  }) });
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
