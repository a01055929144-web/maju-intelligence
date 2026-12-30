import { kstToday, isIsoDate } from "@/domains/shared/kst-date";
import { stockLevel } from "@/domains/inventory/availability";
import { conversionPlan, unitKey } from "@/domains/inventory/purchase-conversion";
import { allRows } from "./all-rows";
import { supabaseRequest } from "./store";

const enc = encodeURIComponent;
const rpc = <T>(name: string, body: Record<string, unknown>) =>
  supabaseRequest<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(body) });
const INVENTORY_PAGE_SIZE = 100;
const ISSUE_PAGE_SIZE = 50;

type ProductRow = { category?: string | null; id: string; product_code: string | null; canonical_name: string | null; purchase_product_name: string; sales_unit: string | null };
type BalanceRow = {
  product_catalog_id: string; on_hand_quantity: number; inventory_value: number;
  average_unit_cost: number | null; negative_cost_estimate: boolean; updated_at: string;
  product_catalog: ProductRow | ProductRow[] | null;
};
type InventoryFilter = "all" | "negative" | "in_stock" | "tracked";

function embeddedProduct(row: Pick<BalanceRow, "product_catalog">) {
  return Array.isArray(row.product_catalog) ? row.product_catalog[0] : row.product_catalog;
}

async function listConfirmedInventoryBaseUnits(scope: string) {
  const units = await supabaseRequest<Array<{ product_catalog_id: string; unit_name: string }>>(
    `product_unit_conversions?select=product_catalog_id,unit_name&${scope}&is_base=eq.true&is_confirmed=eq.true`,
  );
  return new Map(units.map((unit) => [unit.product_catalog_id, unit.unit_name]));
}

export async function listInventory(companyId: string, input: { cursor?: string; search?: string; filter?: InventoryFilter } = {}) {
  const filter = input.filter || "all";
  const search = input.search?.trim() || "";
  const trackedSettings = filter === "tracked" ? await supabaseRequest<Array<{ product_catalog_id: string; tracking_enabled: boolean; safety_stock_quantity: number }>>(
    `product_inventory_settings?select=product_catalog_id,tracking_enabled,safety_stock_quantity&company_id=eq.${enc(companyId)}&tracking_enabled=eq.true${input.cursor ? `&product_catalog_id=gt.${enc(input.cursor)}` : ""}&order=product_catalog_id.asc&limit=${INVENTORY_PAGE_SIZE + 1}`,
  ) : null;
  if (trackedSettings && trackedSettings.length === 0) return { items: [], nextCursor: null };
  const productSelect = "product_catalog!inventory_balances_product_fk!inner(id,product_code,canonical_name,purchase_product_name,sales_unit,category)";
  const query = [
    `select=product_catalog_id,on_hand_quantity,inventory_value,average_unit_cost,negative_cost_estimate,updated_at,${productSelect}`,
    `company_id=eq.${enc(companyId)}`, "order=product_catalog_id.asc", `limit=${INVENTORY_PAGE_SIZE + 1}`,
  ];
  if (input.cursor) query.push(`product_catalog_id=gt.${enc(input.cursor)}`);
  if (filter === "negative") query.push("on_hand_quantity=lt.0");
  if (filter === "in_stock") query.push("on_hand_quantity=gt.0");
  if (trackedSettings) query.push(`product_catalog_id=in.(${trackedSettings.slice(0, INVENTORY_PAGE_SIZE).map((setting) => enc(setting.product_catalog_id)).join(",")})`);
  if (search) {
    const term = search.replace(/[(),]/g, " ").trim();
    query.push(`product_catalog.or=(canonical_name.ilike.*${enc(term)}*,purchase_product_name.ilike.*${enc(term)}*,product_code.ilike.*${enc(term)}*,category.ilike.*${enc(term)}*)`);
  }
  let balances = await supabaseRequest<BalanceRow[]>(`inventory_balances?${query.join("&")}`);
  const hasMore = trackedSettings ? trackedSettings.length > INVENTORY_PAGE_SIZE : balances.length > INVENTORY_PAGE_SIZE;
  balances = balances.slice(0, INVENTORY_PAGE_SIZE);
  const productIds = balances.map((row) => row.product_catalog_id);
  const scope = `company_id=eq.${enc(companyId)}&product_catalog_id=in.(${productIds.map(enc).join(",")})`;
  const [settings, baseUnitById] = await Promise.all([
    trackedSettings?.slice(0, INVENTORY_PAGE_SIZE) || (productIds.length ? supabaseRequest<Array<{ product_catalog_id: string; tracking_enabled: boolean; safety_stock_quantity: number }>>(
      `product_inventory_settings?select=product_catalog_id,tracking_enabled,safety_stock_quantity&${scope}`,
    ) : []),
    productIds.length ? listConfirmedInventoryBaseUnits(scope) : new Map<string, string>(),
  ]);
  const settingById = new Map(settings.map((setting) => [setting.product_catalog_id, setting]));
  const items = balances.map((balance) => {
    const product = embeddedProduct(balance); const setting = settingById.get(balance.product_catalog_id);
    return {
      id: balance.product_catalog_id, code: product?.product_code || null, category: product?.category?.trim() || null,
      name: product?.canonical_name || product?.purchase_product_name || "이름 없는 상품",
      baseUnit: baseUnitById.get(balance.product_catalog_id) || product?.sales_unit || "EA", onHand: Number(balance.on_hand_quantity || 0),
      inventoryValue: Number(balance.inventory_value || 0), averageUnitCost: balance.average_unit_cost == null ? null : Number(balance.average_unit_cost),
      negativeCostEstimate: Boolean(balance.negative_cost_estimate), safetyStock: Number(setting?.safety_stock_quantity || 0),
      stockLevel: stockLevel(Number(balance.on_hand_quantity), Number(setting?.safety_stock_quantity ?? 0), setting?.tracking_enabled ?? true, product?.category),
      trackingEnabled: setting?.tracking_enabled ?? true, updatedAt: balance.updated_at || null,
    };
  });
  const nextCursor = hasMore ? (trackedSettings ? trackedSettings[INVENTORY_PAGE_SIZE - 1]?.product_catalog_id : balances.at(-1)?.product_catalog_id) || null : null;
  return { items, nextCursor };
}

export async function listInventoryMovements(companyId: string, productId: string) {
  if (process.env.CI_LAYOUT_FIXTURES === "enabled" && process.env.VERCEL_ENV !== "production") return inventoryMovementFixtures;
  const rows = await supabaseRequest<Array<InventoryMovementRow>>(
    `inventory_movements?select=id,movement_type,quantity_delta,value_delta,unit_cost,business_date,source_document_id,source_document_number_snapshot,reason,actor_name,created_at,business_documents!inventory_movements_document_fk(partner_name_snapshot)&company_id=eq.${enc(companyId)}&product_catalog_id=eq.${enc(productId)}&order=created_at.desc&limit=200`,
  );
  return rows.map(({ business_documents, ...row }) => ({
    ...row,
    store_name: row.movement_type === "sale_out" ? embeddedDocument(business_documents)?.partner_name_snapshot || null : null,
  }));
}

type InventoryMovementDocument = { partner_name_snapshot: string };
export type InventoryMovement = { id: string; movement_type: string; quantity_delta: number; value_delta: number; unit_cost: number | null; business_date: string; source_document_id: string | null; source_document_number_snapshot: string | null; reason: string | null; actor_name: string | null; created_at: string; store_name: string | null };
type InventoryMovementRow = Omit<InventoryMovement, "store_name"> & { business_documents: InventoryMovementDocument | InventoryMovementDocument[] | null };
const embeddedDocument = (value: InventoryMovementRow["business_documents"]) => Array.isArray(value) ? value[0] : value;
const inventoryMovementFixtures: InventoryMovement[] = [
  { id: "movement-1", movement_type: "sale_out", quantity_delta: -4, value_delta: -48000, unit_cost: 12000, business_date: "2026-11-17", source_document_id: null, source_document_number_snapshot: "매출-20261117-001", reason: null, actor_name: "CI 담당자", created_at: "2026-11-17T01:00:00Z", store_name: "테스트 한식당" },
  { id: "movement-2", movement_type: "purchase_in", quantity_delta: 10, value_delta: 90000, unit_cost: 9000, business_date: "2026-11-16", source_document_id: null, source_document_number_snapshot: "매입-20261116-001", reason: null, actor_name: "CI 담당자", created_at: "2026-11-16T01:00:00Z", store_name: null },
];

export async function searchStocktakeProducts(companyId: string, search = "") {
  const productQuery = [
    "select=id,product_code,canonical_name,purchase_product_name,sales_unit",
    `company_id=eq.${enc(companyId)}`,
    "order=canonical_name.asc",
    "limit=50",
  ];
  const term = search.trim().replace(/[(),]/g, " ");
  if (term) productQuery.push(`or=(canonical_name.ilike.*${enc(term)}*,purchase_product_name.ilike.*${enc(term)}*,product_code.ilike.*${enc(term)}*)`);
  const products = await supabaseRequest<ProductRow[]>(`product_catalog?${productQuery.join("&")}`);
  if (!products.length) return [];
  const scope = `company_id=eq.${enc(companyId)}&product_catalog_id=in.(${products.map((product) => enc(product.id)).join(",")})`;
  const [balances, baseUnitById] = await Promise.all([
    supabaseRequest<Array<{ product_catalog_id: string; on_hand_quantity: number }>>(
      `inventory_balances?select=product_catalog_id,on_hand_quantity&${scope}`,
    ),
    listConfirmedInventoryBaseUnits(scope),
  ]);
  const onHandById = new Map(balances.map((balance) => [balance.product_catalog_id, Number(balance.on_hand_quantity || 0)]));
  return products.map((product) => ({
    id: product.id,
    code: product.product_code,
    name: product.canonical_name || product.purchase_product_name,
    baseUnit: baseUnitById.get(product.id) || product.sales_unit || "EA",
    onHand: onHandById.get(product.id) || 0,
  }));
}

export async function listUnitConversions(companyId: string, input: { search?: string; productId?: string } = {}) {
  const search = input.search?.trim() || "";
  const productQuery = ["select=id,product_code,canonical_name,purchase_product_name,sales_unit", `company_id=eq.${enc(companyId)}`, "order=canonical_name.asc", "limit=50"];
  if (search) {
    const term = search.replace(/[(),]/g, " ").trim();
    productQuery.push(`or=(canonical_name.ilike.*${enc(term)}*,purchase_product_name.ilike.*${enc(term)}*,product_code.ilike.*${enc(term)}*)`);
  }
  if (input.productId) productQuery.push(`id=eq.${enc(input.productId)}`);
  const products = await supabaseRequest<ProductRow[]>(`product_catalog?${productQuery.join("&")}`);
  const conversions = input.productId ? await supabaseRequest<Array<{ id: string; product_catalog_id: string; unit_name: string; base_quantity: number; is_base: boolean; is_confirmed: boolean; source: string }>>(
    `product_unit_conversions?select=*&company_id=eq.${enc(companyId)}&product_catalog_id=eq.${enc(input.productId)}&order=is_base.desc,unit_name.asc&limit=100`,
  ) : [];
  return {
    products: products.map((product) => ({ id: product.id, code: product.product_code, name: product.canonical_name || product.purchase_product_name, salesUnit: product.sales_unit })),
    conversions: conversions.map((conversion) => ({ ...conversion, base_quantity: Number(conversion.base_quantity) })),
  };
}

export async function saveUnitConversion(companyId: string, input: { id?: string; productId: string; unitName: string; baseQuantity: number; isBase: boolean; isConfirmed: boolean; masterUnit?: string }, actorName: string) {
  if (!input.productId || !input.unitName.trim() || !Number.isFinite(input.baseQuantity) || input.baseQuantity <= 0) throw new Error("단위와 기본 수량을 확인해 주세요.");
  const body = { company_id: companyId, product_catalog_id: input.productId, unit_name: input.unitName.trim(), base_quantity: input.baseQuantity, is_base: input.isBase, is_confirmed: input.isConfirmed, source: "manual", created_by_name: actorName, updated_at: new Date().toISOString() };
  if (input.masterUnit !== undefined) {
    if (typeof input.masterUnit !== "string" || input.isConfirmed !== true || input.isBase !== false || input.id)
      throw new Error("환산 수량을 확인해 주세요.");
    const { products, conversions } = await listUnitConversions(companyId, { productId: input.productId });
    const master = products.find(product => product.id === input.productId)?.salesUnit || "";
    if (unitKey(master) !== unitKey(input.masterUnit)) throw new Error("상품의 마스터 단위가 변경되었습니다. 새로고침해 주세요.");
    const { existing, addBase } = conversionPlan(master, input.unitName, input.baseQuantity, conversions);
    if (existing?.is_confirmed) return;
    if (existing) {
      const saved = await supabaseRequest<{ id: string }[]>(
        `product_unit_conversions?company_id=eq.${enc(companyId)}&product_catalog_id=eq.${enc(input.productId)}&id=eq.${enc(existing.id)}&is_confirmed=eq.false&select=id`,
        { method: "PATCH", headers: { Prefer: "return=representation" },
          body: JSON.stringify({ base_quantity: input.baseQuantity, is_confirmed: true, updated_at: body.updated_at }) });
      if (!saved.length) throw new Error("다른 사용자가 먼저 등록했습니다. 다시 확인해 주세요.");
      return;
    }
    // 첫 환산을 추가하면 재고의 판매 단위 1:1 기본값이 사라지므로 두 행을 함께 저장한다.
    if (addBase) return supabaseRequest("product_unit_conversions", { method: "POST", body: JSON.stringify([
      { ...body, unit_name: master.trim(), base_quantity: 1, is_base: true }, body,
    ]) });
  }
  if (input.id) return supabaseRequest(`product_unit_conversions?company_id=eq.${enc(companyId)}&id=eq.${enc(input.id)}`, { method: "PATCH", body: JSON.stringify(body) });
  return supabaseRequest("product_unit_conversions", { method: "POST", body: JSON.stringify(body) });
}

export async function getDocumentInventoryStatus(companyId: string, documentId: string) {
  return rpc<Array<{ resolve_status: string; line_count: number }>>("inventory_document_status", { p_company_id: companyId, p_document_id: documentId });
}
export async function getRecordedDocumentInventoryStatus(companyId: string, documentId: string) {
  const status = await getDocumentInventoryStatus(companyId, documentId);
  if (!status.some((entry) => entry.resolve_status === "ok")) return status;

  const movements = await supabaseRequest<Array<{ id: string }>>(
    `inventory_movements?select=id&company_id=eq.${enc(companyId)}&source_document_id=eq.${enc(documentId)}&limit=1`,
  );
  return movements.length ? status : status.map((entry) => entry.resolve_status === "ok"
    ? { ...entry, resolve_status: "pending_application" }
    : entry);
}

export async function reapplyDocumentInventory(companyId: string, documentId: string, actorName: string) {
  await rpc("reapply_inventory_for_document", { p_company_id: companyId, p_document_id: documentId, p_actor_name: actorName });
  return getDocumentInventoryStatus(companyId, documentId);
}

async function mapWithConcurrency<T, R>(items: T[], concurrency: number, mapper: (item: T) => Promise<R>) {
  const result = new Array<R>(items.length); let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (nextIndex < items.length) { const index = nextIndex++; result[index] = await mapper(items[index]); }
  }));
  return result;
}

export async function listInventoryIssues(companyId: string, page = 0) {
  const since = new Date(); since.setUTCDate(since.getUTCDate() - 30);
  const offset = Math.max(0, page) * ISSUE_PAGE_SIZE;
  const documents = await supabaseRequest<Array<{ id: string; document_number: string; document_date: string; partner_name_snapshot: string }>>(
    `business_documents?select=id,document_number,document_date,partner_name_snapshot&company_id=eq.${enc(companyId)}&status=eq.confirmed&document_date=gte.${enc(since.toISOString().slice(0, 10))}&order=document_date.desc,id.desc&limit=${ISSUE_PAGE_SIZE + 1}&offset=${offset}`,
  );
  const hasMore = documents.length > ISSUE_PAGE_SIZE; const pageDocuments = documents.slice(0, ISSUE_PAGE_SIZE);
  const statuses = await mapWithConcurrency(pageDocuments, 5, async (document) => ({ document, status: await getRecordedDocumentInventoryStatus(companyId, document.id) }));
  return {
    items: statuses.flatMap(({ document, status }) => status.filter((entry) => entry.resolve_status !== "ok").map((entry) => ({ ...document, resolveStatus: entry.resolve_status, lineCount: Number(entry.line_count) }))),
    hasMore, nextPage: hasMore ? page + 1 : null,
  };
}

export async function createAndPostStocktake(companyId: string, input: { countedOn: string; reason: string; lines: Array<{ productId: string; countedQuantity: number }> }, actorName: string) {
  if (!input.reason.trim() || !input.lines.length) throw new Error("실사 사유와 상품을 입력해 주세요.");
  const headers = await supabaseRequest<Array<{ id: string }>>("inventory_stocktakes", { method: "POST", headers: { Prefer: "return=representation" }, body: JSON.stringify({ company_id: companyId, counted_on: input.countedOn, reason: input.reason.trim(), created_by_name: actorName }) });
  const id = headers[0]?.id; if (!id) throw new Error("실사를 만들지 못했습니다.");
  try {
    await supabaseRequest("inventory_stocktake_lines", { method: "POST", body: JSON.stringify(input.lines.map((line) => ({ company_id: companyId, stocktake_id: id, product_catalog_id: line.productId, counted_quantity: line.countedQuantity }))) });
    return await rpc("post_inventory_stocktake", { p_company_id: companyId, p_stocktake_id: id, p_actor_name: actorName });
  } catch (error) {
    await supabaseRequest(`inventory_stocktakes?company_id=eq.${enc(companyId)}&id=eq.${enc(id)}&status=eq.draft`, { method: "DELETE" }).catch(() => null);
    throw error;
  }
}


export async function inventoryCatalog(companyId: string) {
  const scope = `company_id=eq.${enc(companyId)}`;
  const [products, settings] = await Promise.all([
    allRows<ProductRow & { category: string | null }>(
      path => supabaseRequest(path),
      `product_catalog?select=id,product_code,canonical_name,purchase_product_name,sales_unit,category&${scope}&order=id`,
    ),
    allRows<{ product_catalog_id: string; tracking_enabled: boolean }>(
      path => supabaseRequest(path),
      `product_inventory_settings?select=product_catalog_id,tracking_enabled&${scope}&order=product_catalog_id`,
    ),
  ]);
  const tracking = new Map(settings.map(row => [row.product_catalog_id, row.tracking_enabled]));
  return products.map(row => ({
    id: row.id,
    code: row.product_code,
    name: row.canonical_name || row.purchase_product_name,
    category: row.category?.trim() || "",
    enabled: tracking.get(row.id) ?? true,
  }));
}

export async function setInventoryTracking(companyId: string, ids: string[], enabled: boolean, actor: string) {
  if (!Array.isArray(ids) || !ids.length || typeof enabled !== "boolean" ||
      ids.some(id => typeof id !== "string" || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id))) {
    throw new Error("품목과 재고 관리 여부를 확인해 주세요.");
  }
  const updated_at = new Date().toISOString();
  const rows = Array.from(new Set(ids)).sort().map(product_catalog_id => ({
    company_id: companyId, product_catalog_id, tracking_enabled: enabled, updated_by_name: actor, updated_at,
  }));
  await supabaseRequest("product_inventory_settings?on_conflict=company_id,product_catalog_id", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
}


// 매장 주문 조회용. 잔액 행이 없는 품목은 품절로 추정하지 않는다.
export async function listOrderStockLevels(companyId: string, productIds: string[]) {
  const result = new Map<string, { level: NonNullable<ReturnType<typeof stockLevel>>; asOf: string }>();
  const ids = Array.from(new Set(productIds));
  for (let offset = 0; offset < ids.length; offset += INVENTORY_PAGE_SIZE) {
    const batch = ids.slice(offset, offset + INVENTORY_PAGE_SIZE);
    const scope = `company_id=eq.${enc(companyId)}&product_catalog_id=in.(${batch.map(enc).join(",")})`;
    const [balances, settings] = await Promise.all([
      supabaseRequest<Pick<BalanceRow, "product_catalog_id" | "on_hand_quantity" | "updated_at" | "product_catalog">[]>(
        `inventory_balances?select=product_catalog_id,on_hand_quantity,updated_at,product_catalog!inventory_balances_product_fk!inner(category)&${scope}`,
      ),
      supabaseRequest<{ product_catalog_id: string; tracking_enabled: boolean; safety_stock_quantity: number }[]>(
        `product_inventory_settings?select=product_catalog_id,tracking_enabled,safety_stock_quantity&${scope}`,
      ),
    ]);
    const byId = new Map(settings.map(setting => [setting.product_catalog_id, setting]));
    for (const balance of balances) {
      const setting = byId.get(balance.product_catalog_id);
      const product = embeddedProduct(balance);
      const level = stockLevel(Number(balance.on_hand_quantity), Number(setting?.safety_stock_quantity ?? 0), setting?.tracking_enabled ?? true, product?.category);
      if (level && balance.updated_at) result.set(balance.product_catalog_id, { level, asOf: balance.updated_at });
    }
  }
  return result;
}

type LedgerMovement = {
  id: string;
  product_catalog_id: string;
  business_date: string;
  quantity_delta: number;
};

export async function inventoryLedger(companyId: string, start: string, end: string) {
  if (!isIsoDate(start) || !isIsoDate(end) || start > end) throw new Error("수불부 조회 기간을 확인해 주세요.");
  const scope = `company_id=eq.${enc(companyId)}`;
  const totals = new Map<string, { opening: number; received: number; issued: number }>();
  let cursor = "";
  // 실사와 전표 수정도 원장의 증감 부호대로 합산한다. 수량은 소수 셋째 자리까지 저장된다.
  for (;;) {
    const page: LedgerMovement[] = await supabaseRequest(
      `inventory_movements?select=id,product_catalog_id,business_date,quantity_delta&${scope}&business_date=lte.${end}&order=id.asc&limit=500${cursor}`,
    );
    for (const movement of page) {
      const id = movement.product_catalog_id;
      const total = totals.get(id) ?? { opening: 0, received: 0, issued: 0 };
      const delta = Math.round(Number(movement.quantity_delta) * 1000);
      if (movement.business_date < start) total.opening += delta;
      else if (delta > 0) total.received += delta;
      else total.issued -= delta;
      totals.set(id, total);
    }
    if (page.length < 500) break;
    cursor = `&id=gt.${enc(page[page.length - 1].id)}`;
  }
  const ids = Array.from(totals.keys());
  const rows = [];
  for (let offset = 0; offset < ids.length; offset += INVENTORY_PAGE_SIZE) {
    const batch = ids.slice(offset, offset + INVENTORY_PAGE_SIZE).map(enc).join(",");
    const [products, units] = await Promise.all([
      supabaseRequest<ProductRow[]>(`product_catalog?select=id,product_code,canonical_name,purchase_product_name,sales_unit&${scope}&id=in.(${batch})&order=id`),
      listConfirmedInventoryBaseUnits(`${scope}&product_catalog_id=in.(${batch})`),
    ]);
    for (const product of products) {
      const { opening, received, issued } = totals.get(product.id)!;
      rows.push({
        id: product.id, code: product.product_code || "", name: product.canonical_name || product.purchase_product_name,
        unit: units.get(product.id) || product.sales_unit || "EA",
        opening: opening / 1000, received: received / 1000, issued: issued / 1000,
        closing: (opening + received - issued) / 1000,
      });
    }
  }
  return rows;
}


export async function monthValuation(companyId: string, month: string, actor?: string) {
  if (!isIsoDate(month + "-01") || month > kstToday().slice(0, 7)) throw new Error("평가 월을 확인해 주세요.");
  if (actor && month >= kstToday().slice(0, 7)) throw new Error("지난달까지 마감할 수 있습니다.");
  try {
    return await rpc("inventory_month_valuation", { p_company: companyId, p_month: month + "-01", p_actor: actor ?? null });
  } catch (error) {
    if (error instanceof Error && /PGRST202|42883/.test(error.message)) return { unavailable: true };
    throw error;
  }
}
