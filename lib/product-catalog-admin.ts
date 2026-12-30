import { convertedUnitCost } from "../domains/product/catalog-import";
import { cleanErpCodeInput, customerErpCode, isAutoProductCode } from "../domains/product/customer-erp-code";
import { productOrderCutoff } from "../domains/product/order-cutoff";
import { cleanCategory, suggestCategory } from "../domains/pricing/product-category";
import { PLACEHOLDER_SUPPLIER } from "../domains/pricing/supplier-name";
import { allRows as readAllRows } from "./all-rows";
import { isFeatureEnabled } from "./feature-flags";
import { supabaseRequest as request } from "./store";
import { ciLayoutProducts, isCiLayoutFixturesEnabled } from "./ci-layout-fixtures";

export type ProductTaxType = "taxable" | "exempt";
export type ProductCatalogAdminItem = {
  id: string;
  productCode?: string;
  name: string;
  managementName?: string;
  brand?: string;
  barcodes?: string[];
  origin?: string;
  specValue?: number;
  specUnit?: string;
  spec?: string;
  unit: string;
  salesName?: string;
  salesSpec?: string;
  salesUnit?: string;
  purchaseUnit: string;
  missingPurchaseUnit?: boolean;
  purchaseToSalesRatio?: number;
  taxType?: ProductTaxType;
  category?: string;
  photoUrl?: string;
  isActive: boolean;
  matchStatus: "inactive" | "matched" | "requested" | "unmatched";
  salesPrice?: number;
  purchasePrice: number;
  linkedSupplierCount: number;
  minimumUnitCost?: number;
  hasUnconfirmedConversion: boolean;
  costOptions?: Array<{
    cost: number;
    isDefault: boolean;
    supplierName: string;
  }>;
  supplierNames?: string[];
  trackingEnabled?: boolean;
  onHand?: number;
  createdAt?: string;
  /** CC-20b: 오늘 진행 중인 행사·임박(여러 개면 종료가 가장 빠른 것). 읽기 전용. */
  promotion?: { badge: "행사" | "임박"; price: number; startsOn: string; endsOn: string };
  /** 12/15: 품절 표시(품절 기능이 켜진 회사만 채움). */
  soldOut?: boolean;
  orderCutoffDaysBefore?: number | null;
  orderCutoffTime?: string | null;
};
export type SaveProductCatalogInput = Omit<
  ProductCatalogAdminItem,
  | "id"
  | "productCode"
  | "linkedSupplierCount"
  | "minimumUnitCost"
  | "hasUnconfirmedConversion"
  | "supplierNames"
  | "trackingEnabled"
  | "onHand"
  | "createdAt"
> & {
  /** 자동 번호 상품에만: 고객사 ERP 코드를 한 번 등록한다. 이미 ERP 코드가 있으면 무시하지 않고 거절한다. */
  erpCode?: string;
};

type Row = Record<string, unknown>;
const enc = encodeURIComponent;
const allRows = <T>(path: string) => readAllRows<T>((next) => request<T[]>(next), path);
const select =
  "id,product_code,canonical_name,purchase_product_name,brand_name,barcodes,origin_name,spec_value,spec_unit,sales_unit,purchase_unit,purchase_to_sales_ratio,tax_type,category,photo_url,is_active,default_sales_price,purchase_price,created_at";
const num = (v: unknown) => (v == null ? undefined : Number(v));
const cutoffFields = "id,order_cutoff_days_before,order_cutoff_time";

export function productOrderCutoffEnabled(companyId: string) {
  return Boolean(companyId) && (process.env.FEATURE_PRODUCT_ORDER_CUTOFF_COMPANY_IDS || "").split(",").some((id) => id.trim() === companyId);
}

/** A missing S-3b column hides the controls without changing the existing catalog path. */
export async function listProductOrderCutoffsForAdmin(companyId: string, limit?: number, query = "") {
  if (!productOrderCutoffEnabled(companyId)) return null;
  const search = query.trim() ? `&or=(canonical_name.ilike.*${enc(query.trim())}*,purchase_product_name.ilike.*${enc(query.trim())}*,product_code.ilike.*${enc(query.trim())}*)` : "";
  try {
    type Cutoff = { id: string; order_cutoff_days_before: number | null; order_cutoff_time: string | null };
    const path = `product_catalog?select=${cutoffFields}&company_id=eq.${enc(companyId)}${search}&order=updated_at.desc,id`;
    return await (limit ? request<Cutoff[]>(`${path}&limit=${limit}`) : allRows<Cutoff>(path));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/order_cutoff_(days_before|time)/.test(message) && /42703|does not exist|PGRST204|schema cache/i.test(message)) return null;
    throw error;
  }
}

function cutoffWrite(input: SaveProductCatalogInput, enabled: boolean) {
  const hasDays = Object.prototype.hasOwnProperty.call(input, "orderCutoffDaysBefore"), hasTime = Object.prototype.hasOwnProperty.call(input, "orderCutoffTime");
  if (!hasDays && !hasTime) return {};
  if (!enabled) throw new Error("상품별 주문 마감을 사용할 수 없습니다.");
  if (!hasDays || !hasTime) throw new Error("주문 마감은 며칠 전과 시각을 함께 입력해 주세요.");
  return productOrderCutoff(input.orderCutoffDaysBefore ?? null, input.orderCutoffTime ?? null);
}

export async function updateProductOrderCutoffsForAdmin(companyId: string, ids: readonly string[], days: number | null, time: string | null) {
  if (!ids.length || ids.length > 50 || !ids.every((id) => productId.test(id))) throw new Error("상품을 1~50개 골라 주세요.");
  const values = productOrderCutoff(days, time);
  const rows = await request<Array<{ id: string }>>(
    `product_catalog?company_id=eq.${enc(companyId)}&id=in.(${Array.from(new Set(ids)).join(",")})&select=id`,
    { method: "PATCH", body: JSON.stringify({ ...values, updated_at: new Date().toISOString() }) },
  );
  return rows.map((row) => row.id);
}
function toItem(r: Row): ProductCatalogAdminItem {
  const name = String(r.canonical_name || r.purchase_product_name || "");
  const spec =
    [r.spec_value, r.spec_unit].filter((v) => v != null && v !== "").join("") ||
    undefined;
  const isActive = Boolean(r.is_active);
  return {
    id: String(r.id),
    productCode: customerErpCode(r.product_code ? String(r.product_code) : null) || undefined,
    name,
    managementName:
      r.purchase_product_name && r.purchase_product_name !== name
        ? String(r.purchase_product_name)
        : undefined,
    brand: r.brand_name ? String(r.brand_name) : undefined,
    barcodes: Array.isArray(r.barcodes) ? r.barcodes.map(String) : [],
    origin: r.origin_name ? String(r.origin_name) : undefined,
    specValue: num(r.spec_value),
    specUnit: r.spec_unit ? String(r.spec_unit) : undefined,
    spec,
    unit: String(r.sales_unit || r.purchase_unit || "EA"),
    salesName: name,
    salesSpec: spec,
    salesUnit: r.sales_unit ? String(r.sales_unit) : undefined,
    purchaseUnit: String(r.purchase_unit || "EA"),
    missingPurchaseUnit: !String(r.purchase_unit ?? "").trim(),
    purchaseToSalesRatio: num(r.purchase_to_sales_ratio),
    taxType: r.tax_type as ProductTaxType | undefined,
    category: r.category ? String(r.category) : undefined,
    photoUrl: r.photo_url ? String(r.photo_url) : undefined,
    isActive,
    matchStatus: isActive ? "matched" : "inactive",
    salesPrice: num(r.default_sales_price),
    purchasePrice: Number(r.purchase_price) || 0,
    linkedSupplierCount: 0,
    hasUnconfirmedConversion: false,
    createdAt: r.created_at ? String(r.created_at) : undefined,
  };
}
export async function listProductCatalogForAdmin(
  companyId: string,
  query = "",
) {
  if (isCiLayoutFixturesEnabled()) {
    const normalized = query.trim().toLocaleLowerCase("ko");
    return normalized
      ? ciLayoutProducts.filter((item) =>
          `${item.productCode || ""} ${item.name} ${item.managementName || ""}`
            .toLocaleLowerCase("ko")
            .includes(normalized),
        )
      : ciLayoutProducts;
  }
  const search = query.trim()
    ? `&or=(canonical_name.ilike.*${enc(query.trim())}*,purchase_product_name.ilike.*${enc(query.trim())}*,product_code.ilike.*${enc(query.trim())}*)`
    : "";
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); // 한국 날짜
  const [rows, matches, supplierProducts, supplierRows, inventorySettings, balances, effective, promotions] = await Promise.all([
    allRows<Row>(
      `product_catalog?select=${select}${isFeatureEnabled("PRODUCT_MASTER_IMPORT", companyId) ? ",default_supplier_id" : ""}&company_id=eq.${enc(companyId)}${search}&order=updated_at.desc,id`,
    ),
    allRows<Row>(
      `supplier_product_matches?select=product_catalog_id,supplier_product_id,purchase_to_sales_ratio,conversion_confirmed&company_id=eq.${enc(companyId)}&match_status=in.(auto,confirmed)&order=id`,
    ).catch(() => []),
    allRows<Row>(
      `supplier_products?select=id,supplier_id,latest_cost,cost_confirmed&company_id=eq.${enc(companyId)}&is_active=eq.true&order=id`,
    ).catch(() => []),
    allRows<Row>(
      `product_suppliers?select=id,name&company_id=eq.${enc(companyId)}&is_active=eq.true&order=id`,
    ).catch(() => []),
    allRows<Row>(
      `product_inventory_settings?select=product_catalog_id,tracking_enabled&company_id=eq.${enc(companyId)}&order=product_catalog_id`,
    ).catch(() => []),
    allRows<Row>(
      `inventory_balances?select=product_catalog_id,on_hand_quantity&company_id=eq.${enc(companyId)}&order=product_catalog_id`,
    ).catch(() => []),
    // 11/5: 마진 설정으로 계산된 판매가(단가표·주문 링크와 같은 값)
    allRows<Row>(
      `pricing_p0_effective?select=product_id,price&company_id=eq.${enc(companyId)}&order=product_id`,
    ).catch(() => []),
    // CC-20b: 오늘 진행 중인 행사(읽기만). 못 읽어도 상품 목록은 그대로.
    allRows<Row>(
      `pricing_promotions?select=product_id,badge,price,starts_on,ends_on&company_id=eq.${enc(companyId)}&starts_on=lte.${today}&ends_on=gte.${today}&order=ends_on.asc,id`,
    ).catch(() => []),
  ]);
  const promotionByProduct = new Map<string, NonNullable<ProductCatalogAdminItem["promotion"]>>();
  for (const x of promotions) {
    const id = String(x.product_id);
    if (!promotionByProduct.has(id)) promotionByProduct.set(id, { badge: x.badge === "임박" ? "임박" : "행사", price: Number(x.price), startsOn: String(x.starts_on), endsOn: String(x.ends_on) });
  }
  const effectivePrice = new Map(effective.map((x) => [String(x.product_id), x.price == null ? undefined : Number(x.price)]));
  const sp = new Map(supplierProducts.map((x) => [String(x.id), x])),
    supplierNames = new Map(supplierRows.map((x) => [String(x.id), String(x.name)])),
    settings = new Map(inventorySettings.map((x) => [String(x.product_catalog_id), x])),
    balanceByProduct = new Map(balances.map((x) => [String(x.product_catalog_id), Number(x.on_hand_quantity) || 0])),
    grouped = new Map<string, Row[]>();
  for (const m of matches) {
    const list = grouped.get(String(m.product_catalog_id)) || [];
    list.push(m);
    grouped.set(String(m.product_catalog_id), list);
  }
  return rows.map((r) => {
    const item = toItem(r),
      linked = grouped.get(item.id) || [],
      costs: Array<{ cost: number; isDefault: boolean; supplierName: string }> = [],
      linkedSupplierNames = new Set<string>();
    const defaultSupplier = supplierNames.get(String(r.default_supplier_id || ""));
    if (defaultSupplier) linkedSupplierNames.add(defaultSupplier); // ERP 마스터의 기본 구매처를 맨 앞에 둔다.
    let pending = false;
    for (const m of linked) {
      const s = sp.get(String(m.supplier_product_id));
      if (s) linkedSupplierNames.add(
        supplierNames.get(String(s.supplier_id)) || "매입처 미확인",
      );
      if (!s?.cost_confirmed || s.latest_cost == null) continue;
      const c = convertedUnitCost(
        Number(s.latest_cost),
        num(m.purchase_to_sales_ratio),
        Boolean(m.conversion_confirmed),
      );
      if (c == null) pending = true;
      else costs.push({
        cost: c,
        isDefault: false,
        supplierName: supplierNames.get(String(s.supplier_id)) || "매입처 미확인",
      });
    }
    const minimum = costs.length ? Math.min(...costs.map((x) => x.cost)) : undefined;
    // 파일에 매입처가 없던 첫 등록용 이름이라 실제 매입처로 보지 않는다.
    const names = Array.from(linkedSupplierNames).filter((name) => name !== PLACEHOLDER_SUPPLIER);
    const setting = settings.get(item.id);
    return {
      ...item,
      // 12/22: 현재 매입가는 상품 원장 값이다. 매입처별 최저가는 오래된 단가일 수 있어 원장이 비었을 때만 쓴다.
      purchasePrice: item.purchasePrice || minimum,
      salesPrice: item.salesPrice ?? effectivePrice.get(item.id),
      linkedSupplierCount: linked.length,
      minimumUnitCost: minimum,
      hasUnconfirmedConversion: pending && minimum === undefined && !item.purchasePrice,
      costOptions: costs.map((x) => ({ ...x, isDefault: x.cost === minimum })),
      supplierNames: names,
      trackingEnabled: setting == null ? undefined : Boolean(setting.tracking_enabled),
      onHand: balanceByProduct.get(item.id),
      promotion: promotionByProduct.get(item.id),
    };
  });
}
function validate(i: SaveProductCatalogInput) {
  if (!i.name.trim()) throw new Error("품목명은 필수입니다.");
  // 수정 창 한 건 저장도 일괄 분류 저장과 같은 규칙(대·중·소 3단계, 단계마다 30자)으로 받는다.
  const category = cleanCategory(i.category ?? null);
  if (category && typeof category === "object") throw new Error(category.error);
  if (!i.purchaseUnit.trim() || !i.salesUnit?.trim())
    throw new Error("매입·판매 단위는 필수입니다.");
  if (
    i.purchaseToSalesRatio != null &&
    (!Number.isFinite(i.purchaseToSalesRatio) || i.purchaseToSalesRatio <= 0)
  )
    throw new Error("환산 비율은 0보다 커야 합니다.");
  if (
    i.salesPrice != null &&
    (!Number.isFinite(i.salesPrice) || i.salesPrice < 0)
  )
    throw new Error("판매가는 0 이상이어야 합니다.");
}
function write(i: SaveProductCatalogInput) {
  return {
    canonical_name: i.name.trim(),
    purchase_product_name: i.managementName?.trim() || i.name.trim(),
    brand_name: i.brand?.trim() || null,
    barcodes: i.barcodes || [],
    origin_name: i.origin?.trim() || null,
    spec_value: i.specValue ?? null,
    spec_unit: i.specUnit?.trim() || null,
    sales_unit: i.salesUnit?.trim() || null,
    purchase_unit: i.purchaseUnit.trim(),
    purchase_to_sales_ratio: i.purchaseToSalesRatio ?? null,
    tax_type: i.taxType || null,
    category: cleanCategory(i.category ?? null) as string | null, // validate()가 오류 값을 먼저 막는다.
    photo_url: i.photoUrl?.trim() || null,
    is_active: i.isActive,
    default_sales_price: i.salesPrice ?? null,
    purchase_price: i.purchasePrice || 0,
    updated_at: new Date().toISOString(),
  };
}
type Actor = { userId?: string; name: string };
async function recordPrice(
  companyId: string,
  id: string,
  previous: number | undefined,
  next: number,
  actor: Actor,
) {
  await request("product_sales_price_history", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      company_id: companyId,
      product_catalog_id: id,
      previous_price: previous ?? null,
      next_price: next,
      changed_by_user_id: actor.userId || null,
      changed_by_name: actor.name,
    }),
  });
}
export async function createProductCatalogForAdmin(
  companyId: string,
  input: SaveProductCatalogInput,
  actor: Actor,
  cutoffEnabled = false,
) {
  validate(input);
  const cutoff = cutoffWrite(input, cutoffEnabled);
  const code = await request<string>("rpc/next_product_code", {
    method: "POST",
    body: JSON.stringify({ p_company_id: companyId }),
  });
  const rows = await request<Row[]>(`product_catalog?select=${select}`, {
    method: "POST",
    body: JSON.stringify({
      ...write(input), ...cutoff,
      company_id: companyId,
      source: "manual",
      source_key: `manual:${crypto.randomUUID()}`,
      product_code: code,
      match_status: "matched",
      created_by_name: actor.name,
    }),
  });
  if (!rows[0]) throw new Error("품목을 생성하지 못했습니다.");
  if (input.salesPrice != null)
    await recordPrice(
      companyId,
      String(rows[0].id),
      undefined,
      input.salesPrice,
      actor,
    );
  return { ...toItem(rows[0]), ...(cutoffEnabled ? { orderCutoffDaysBefore: input.orderCutoffDaysBefore ?? null, orderCutoffTime: input.orderCutoffTime ?? null } : {}) };
}
export async function updateProductCatalogForAdmin(
  companyId: string,
  id: string,
  input: SaveProductCatalogInput,
  actor: Actor,
  cutoffEnabled = false,
) {
  validate(input);
  const cutoff = cutoffWrite(input, cutoffEnabled);
  const before = await request<Row[]>(
    `product_catalog?select=${select}&id=eq.${enc(id)}&company_id=eq.${enc(companyId)}`,
  );
  if (!before[0]) throw new Error("품목을 찾을 수 없습니다.");
  const codeWrite = await erpCodeWrite(companyId, id, before[0].product_code, input.erpCode);
  const rows = await request<Row[]>(
    `product_catalog?id=eq.${enc(id)}&company_id=eq.${enc(companyId)}&select=${select}`,
    { method: "PATCH", body: JSON.stringify({ ...write(input), ...cutoff, ...codeWrite }) },
  );
  if (!rows[0]) throw new Error("품목을 수정하지 못했습니다.");
  const previous = num(before[0].default_sales_price);
  if (input.salesPrice != null && previous !== input.salesPrice)
    await recordPrice(companyId, id, previous, input.salesPrice, actor);
  return { ...toItem(rows[0]), ...(cutoffEnabled && Object.keys(cutoff).length ? { orderCutoffDaysBefore: input.orderCutoffDaysBefore ?? null, orderCutoffTime: input.orderCutoffTime ?? null } : {}) };
}

async function erpCodeWrite(companyId: string, id: string, current: unknown, requested: string | undefined) {
  if (requested === undefined || requested.trim() === customerErpCode(current ? String(current) : null)) return {};
  if (!isAutoProductCode(current ? String(current) : null)) throw new Error("이미 등록된 ERP 코드는 바꿀 수 없습니다. 매입·단가표 기록이 이 코드로 이어져 있습니다.");
  const cleaned = cleanErpCodeInput(requested);
  if ("error" in cleaned) throw new Error(cleaned.error);
  const taken = await request<Row[]>(`product_catalog?select=id,canonical_name&company_id=eq.${enc(companyId)}&product_code=eq.${enc(cleaned.code)}&id=neq.${enc(id)}&limit=1`);
  if (taken[0]) throw new Error(`ERP 코드 ${cleaned.code}는 이미 다른 상품(${String(taken[0].canonical_name || "")})이 쓰고 있습니다.`);
  return { product_code: cleaned.code };
}

export type ProductCategoryUpdate = { id: string; category: string; expectedCategory: string };
export type ProductCategorySuggestion = { id: string; name: string; category: string; suggestion: string };

export async function listProductCategorySuggestions(
  companyId: string,
  page: number,
  pageSize = 200,
) {
  const offset = (Math.max(1, page) - 1) * pageSize;
  const source: Row[] = isCiLayoutFixturesEnabled()
    ? ciLayoutProducts.slice(offset, offset + pageSize).map((item): Row => ({ id: item.id, canonical_name: item.name, category: item.category, spec_value: item.specValue, spec_unit: item.specUnit }))
    : await request<Row[]>(`product_catalog?select=id,canonical_name,purchase_product_name,spec_value,spec_unit,category&company_id=eq.${enc(companyId)}&order=id&limit=${pageSize}&offset=${offset}`);
  const candidates = source.map((row) => {
    const name = String(row.canonical_name || row.purchase_product_name || "");
    const spec = [row.spec_value, row.spec_unit].filter((value) => value != null).join("");
    return { id: String(row.id), name, category: String(row.category || ""), suggestion: suggestCategory(name, spec) };
  }).filter((item) => item.suggestion && item.suggestion !== item.category);
  return { candidates, hasMore: source.length === pageSize };
}

const productId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function cleanProductIds(ids: readonly string[]) {
  const unique = Array.from(new Set(ids));
  if (!unique.length || unique.length > 500 || !unique.every((id) => productId.test(id))) throw new Error("상품을 1~500개 골라 주세요.");
  return unique;
}

/** CC-24: 안 쓴 상품은 완전 삭제, 쓴 상품은 숨김(DB 함수 cc24_delete_products). apply=false면 숫자만 센다(확인창용). */
export async function deleteProductsForAdmin(companyId: string, ids: readonly string[], apply: boolean) {
  return request<{ requested: number; found: number; deletable: number; hideOnly: number; applied: boolean }>("rpc/cc24_delete_products", {
    method: "POST", body: JSON.stringify({ p_company: companyId, p_ids: cleanProductIds(ids), p_apply: apply }),
  });
}

/** 숨긴(is_active=false) 상품을 되살린다. 이 회사 상품만. */
export async function restoreProductsForAdmin(companyId: string, ids: readonly string[]) {
  const rows = await request<Array<{ id: string }>>(`product_catalog?company_id=eq.${enc(companyId)}&id=in.(${cleanProductIds(ids).join(",")})&is_active=eq.false&select=id`, {
    method: "PATCH", body: JSON.stringify({ is_active: true, updated_at: new Date().toISOString() }),
  });
  return rows.length;
}

/** 선택·확인된 추천만 회사 범위 안에서 저장합니다. 한 행 실패가 나머지를 막지 않습니다. */
export async function updateProductCategoriesForAdmin(
  companyId: string,
  updates: readonly ProductCategoryUpdate[],
) {
  if (!updates.length || updates.length > 50)
    throw new Error("한 번에 1~50개 품목을 저장할 수 있습니다.");
  const unique = Array.from(new Map(updates.map((item) => [item.id, item])).values());
  const results: Array<{ id: string; category?: string; ok: boolean; message?: string }> = [];
  for (let start = 0; start < unique.length; start += 5) {
    results.push(...await Promise.all(unique.slice(start, start + 5).map(async ({ id, category, expectedCategory }) => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return { id, ok: false as const, message: "품목 번호를 확인해 주세요." };
    const cleaned = cleanCategory(category);
    if (typeof cleaned !== "string") return { id, ok: false as const, message: cleaned && typeof cleaned === "object" ? cleaned.error : "추천 분류를 확인해 주세요." };
    try {
      const expected = cleanCategory(expectedCategory);
      if (expected && typeof expected === "object") return { id, ok: false as const, message: expected.error };
      const categoryCondition = expected === null ? "category=is.null" : `category=eq.${enc(expected)}`;
      const rows = await request<Row[]>(
        `product_catalog?id=eq.${enc(id)}&company_id=eq.${enc(companyId)}&${categoryCondition}&select=id,category`,
        { method: "PATCH", body: JSON.stringify({ category: cleaned, updated_at: new Date().toISOString() }) },
      );
      return rows[0]
        ? { id, category: cleaned, ok: true as const }
        : { id, ok: false as const, message: "다른 사용자가 분류를 변경했습니다. 새로고침 후 다시 검토해 주세요." };
    } catch (error) {
      return { id, ok: false as const, message: error instanceof Error ? error.message : "저장하지 못했습니다." };
    }
    })));
  }
  return results;
}


/** Send a single sparse update; never overwrite prices or the unit ratio. */
export async function patchCatalogField(companyId: string, ids: string[], field: string, value: string) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))) {
    throw new Error("상품을 1~50개 선택해 주세요.");
  }
  if (typeof value !== "string" || !value.trim() || value.length > 30 ||
      (field === "taxType" ? !["taxable", "exempt"].includes(value) : field !== "salesUnit" && field !== "purchaseUnit")) {
    throw new Error("수정 항목과 값을 확인해 주세요.");
  }
  const column = field === "taxType" ? "tax_type" : field === "salesUnit" ? "sales_unit" : "purchase_unit";
  const rows = await request<{ id: string }[]>(
    `product_catalog?company_id=eq.${enc(companyId)}&id=in.(${ids.join(",")})&select=id`,
    { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ [column]: value.trim() }) });
  return rows.map(row => row.id);
}
