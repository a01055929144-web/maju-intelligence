import { NextRequest, NextResponse } from "next/server";
import { gateByPermission } from "@/domains/organization/permission-gate";
import { getCustomerOperationalName, getRequestAuthScope } from "@/lib/auth";
import { StoreReviewError, confirmNewCustomer, linkExistingCustomer, reviewCandidates } from "../../../lib/pricing/store-customer-review";
import { isFeatureEnabled } from "@/lib/feature-flags";
import { canManagePriceSheets } from "@/domains/pricing/access";
import { priceSheetsEnabled } from "@/lib/pricing/feature";
import { storeOrderingEnabled } from "@/lib/pricing/store-order-feature";
import { erpOrderDocumentsEnabled, orderReceiptDraftEnabled } from "@/lib/erp-order-documents-feature";
import { readConfirmedOrderSaleDocuments, readOrderSaleDocuments, receiveStoreOrderWithSaleDocument, syncStoreOrderSaleDocument } from "@/lib/pricing/store-order-sale-document";
import { supabaseRequest } from "@/lib/store";
import { kstOrderDay, pastDeliveryFilter } from "@/domains/order/past-delivery";
import { STORE_ORDER_STATUSES, isStoreOrderStatus } from "../../../domains/order/store-order-status";
import { markNewOrderNotificationProcessed } from "@/lib/store/07-company-notifications";
import { orderListExportEnabled } from "@/lib/order-list-export-feature";
import { isMissingColumnError } from "@/lib/store/00-supabase-helpers";
import { completeDeliveryErrorMessage, customerAddErrorMessage } from "@/lib/pricing/store-order-error-message";
import { orderLineRequestsEnabled } from "@/lib/order-line-requests-feature";
import { readOrderDeliveryStatuses } from "@/application/delivery/order-delivery-status-read";

export const dynamic = "force-dynamic";

const LEGACY_PAGE_SIZE = 20;
const EXPORT_PAGE_SIZE = 500;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MEMBER_ROLE: Record<string, string> = { owner: "점주", manager: "관리자", staff: "직원" };
const ORDER_SELECT = "id,customer_id,delivery_date,status,known_total,taxable_supply,exempt_supply,tax_amount,has_market_price,request_memo,submitted_at,updated_at,revision,ordered_by_member_id,store_account_id";
const DELIVERY_SNAPSHOT_SELECT = "delivery_customer_name_snapshot,delivery_address_snapshot,delivery_address_detail_snapshot,delivery_recipient_phone_snapshot,delivery_loading_position_snapshot";
const ORDER_LINES_SELECT = "store_order_lines(id,line_memo,product_name,specification,sales_unit,quantity,unit_price,supply_amount,tax_amount,total_amount,is_market_price,promotion_id)";
const ORDER_LINES_WITH_TAGS_SELECT = ORDER_LINES_SELECT.replace("line_memo,", "line_memo,memo_kind,memo_tags,");
const DELIVERY_SNAPSHOT_COLUMNS = DELIVERY_SNAPSHOT_SELECT.split(",");

type OrderRow = {
  id: string; customer_id: string; delivery_date: string | null; status: string;
  known_total: number; taxable_supply: number; exempt_supply: number; tax_amount: number;
  has_market_price: boolean; request_memo: string; submitted_at: string; updated_at: string; revision: number;
  ordered_by_member_id: string | null; store_account_id: string | null;
  delivery_customer_name_snapshot: string | null; delivery_address_snapshot: string | null;
  delivery_address_detail_snapshot: string | null; delivery_recipient_phone_snapshot: string | null;
  delivery_loading_position_snapshot: string | null;
  store_order_lines: Array<{ id: string; line_memo: string | null; memo_kind?: string | null; memo_tags?: string[] | null; product_name: string; specification: string; sales_unit: string;
    quantity: number; unit_price: number | null; supply_amount: number | null; tax_amount: number | null;
    total_amount: number | null; is_market_price: boolean; promotion_id: string | null }>;
};
type CustomerRow = { id: string; customer_name: string; address: string | null;
  delivery_base_address: string | null; delivery_address_detail: string | null };

function unavailable() {
  return NextResponse.json({ message: "사용할 수 없는 기능입니다." }, { status: 404 });
}

function sameOrigin(request: NextRequest) {
  const raw = request.headers.get("origin");
  if (!raw) return true;
  try {
    const origin = new URL(raw);
    return ["http:", "https:"].includes(origin.protocol) &&
      origin.host.toLowerCase() === (request.headers.get("host") || request.nextUrl.host).toLowerCase();
  } catch { return false; }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
function nextDate(value: string) {
  return new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}
function kstDate(offsetDays = 0) {
  const shifted = new Date(Date.now() + offsetDays * 86_400_000);
  return kstOrderDay(shifted);
}

function isMissingSelectedColumnError(error: unknown, columns: string[]) {
  const message = error instanceof Error ? error.message : String(error);
  return isMissingColumnError(error) && columns.some((column) => message.includes(column));
}

async function readOrders(path: string, lineRequestsEnabled = false) {
  const lines = lineRequestsEnabled ? ORDER_LINES_WITH_TAGS_SELECT : ORDER_LINES_SELECT;
  try {
    return await supabaseRequest<OrderRow[]>(`${path}&select=${ORDER_SELECT},${DELIVERY_SNAPSHOT_SELECT},${lines}`);
  } catch (error) {
    if (!isMissingSelectedColumnError(error, DELIVERY_SNAPSHOT_COLUMNS)) throw error;
    return supabaseRequest<OrderRow[]>(`${path}&select=${ORDER_SELECT},${lines}`);
  }
}

type Extras = { reconfirm: Set<string>; lineActivity: Map<string, Array<Record<string, unknown>>>; history: Map<string, Array<Record<string, unknown>>> };
/** CX-157: 열린 주문 한 줄 기능을 켠 회사만 새 열·표를 읽는다. 읽기에 실패해도 주문 목록은 그대로 나간다. */
async function readOneOrderExtras(company: string, orderIds: string[], labelOf: (ids: string[]) => Promise<Map<string, string>>): Promise<Extras | undefined> {
  if (!orderIds.length) return undefined;
  try {
    const ids = orderIds.join(",");
    const [flags, lines, events] = await Promise.all([
      supabaseRequest<Array<{ id: string; needs_reconfirm: boolean }>>(`store_orders?company_id=eq.${company}&id=in.(${ids})&select=id,needs_reconfirm`),
      supabaseRequest<Array<{ id: string; order_id: string; product_name: string; added_by_member_id: string | null; added_by_user_id: string | null; added_at: string | null; updated_by_member_id: string | null; line_updated_at: string | null }>>(
        `store_order_lines?company_id=eq.${company}&order_id=in.(${ids})&select=id,order_id,product_name,added_by_member_id,added_by_user_id,added_at,updated_by_member_id,line_updated_at&limit=2000`),
      supabaseRequest<Array<{ order_id: string; kind: string; actor_member_id: string | null; detail: Record<string, unknown>; created_at: string }>>(
        `store_order_change_events?company_id=eq.${company}&order_id=in.(${ids})&select=order_id,kind,actor_member_id,detail,created_at&order=created_at.asc&limit=1000`),
    ]);
    const labels = await labelOf(Array.from(new Set([...lines.flatMap(l => [l.added_by_member_id, l.updated_by_member_id]), ...events.map(e => e.actor_member_id)]
      .filter((id): id is string => Boolean(id)))));
    const who = (id: string | null, byUser = false) => (id ? labels.get(id) ?? "작성자 확인 필요" : byUser ? "유통사 직원" : "기존 주문");
    const lineActivity = new Map<string, Array<Record<string, unknown>>>(), history = new Map<string, Array<Record<string, unknown>>>();
    for (const l of lines) lineActivity.set(l.order_id, [...(lineActivity.get(l.order_id) ?? []), { lineId: l.id, name: l.product_name, addedBy: who(l.added_by_member_id, Boolean(l.added_by_user_id)), addedAt: l.added_at,
      ...(l.updated_by_member_id ? { updatedBy: who(l.updated_by_member_id), updatedAt: l.line_updated_at } : {}) }]);
    for (const e of events) history.set(e.order_id, [...(history.get(e.order_id) ?? []), { kind: e.kind, by: e.kind === "customer_added" ? `${typeof e.detail.actorName === "string" && e.detail.actorName ? e.detail.actorName : "담당자"} · 유통사` : who(e.actor_member_id), at: e.created_at, detail: e.detail }]);
    return { reconfirm: new Set(flags.filter(f => f.needs_reconfirm).map(f => f.id)), lineActivity, history };
  } catch { return undefined; }
}

async function readDeliveryPasswordProfiles(company: string, accountIds: string[]) {
  const path = `store_accounts?company_id=eq.${company}&id=in.(${accountIds.join(",")})`;
  try {
    return await supabaseRequest<Array<{ id: string; store_profiles: { access_password_updated_at: string | null } | null }>>(
      `${path}&select=id,store_profiles(access_password_updated_at)`,
    );
  } catch (error) {
    if (!isMissingSelectedColumnError(error, ["access_password_updated_at"])) throw error;
    return (await supabaseRequest<Array<{ id: string }>>(`${path}&select=id`)).map((row) => ({ ...row, store_profiles: null }));
  }
}

function orderDateFilter(params: URLSearchParams) {
  const field = params.get("dateField") || "submitted";
  const today = kstDate();
  const from = params.get("from") || kstDate(-29);
  const to = params.get("to") || today;
  if (!DATE.test(from) || !DATE.test(to) || from > to || !["submitted", "delivery"].includes(field)) return null;
  return field === "delivery"
    ? `&delivery_date=gte.${from}&delivery_date=lte.${to}`
    : `&submitted_at=gte.${encodeURIComponent(`${from}T00:00:00+09:00`)}&submitted_at=lt.${encodeURIComponent(`${nextDate(to)}T00:00:00+09:00`)}`;
}

async function authorize(request: NextRequest, write: boolean, companyId?: string) {
  if (!priceSheetsEnabled() || !storeOrderingEnabled()) return unavailable();
  if (write && !sameOrigin(request))
    return NextResponse.json({ message: "같은 화면에서 다시 시도해 주세요." }, { status: 403 });
  const auth = await getRequestAuthScope(request, companyId);
  if (!auth.ok) return NextResponse.json({ message: "로그인이 필요합니다." }, { status: 401 });
  if (!auth.companyId || !(isFeatureEnabled("PRICING", auth.companyId) && isFeatureEnabled("STORE_ORDERING", auth.companyId)))
    return unavailable();
  const customer = auth.customerSession;
  // 조회: 대표·관리자·영업. 확인 처리: 대표·관리자. MAJU 관리자 미리보기는 보기만.
  // 권한 설정이 켜진 사람은 "주문관리 · 출고 준비" 권한이 조회·확인 기준. 꺼져 있으면 기존 규칙.
  const permissionsOn = process.env.ROLE_PERMISSIONS_ENABLED === "true";
  const canView = !customer || gateByPermission(customer, "orders_fulfillment", canManagePriceSheets(customer) || customer.workspaceRole === "sales", permissionsOn);
  const canConfirm = !customer || (canManagePriceSheets(customer) && gateByPermission(customer, "orders_fulfillment", true, permissionsOn));
  const canViewAmounts = !customer || gateByPermission(customer, "cost_prices", true, permissionsOn);
  if (!canView || (write && !canConfirm))
    return NextResponse.json({ message: write ? "주문 확인 권한이 없습니다." : "주문을 볼 권한이 없습니다." }, { status: 403 });
  if (write && !customer)
    return NextResponse.json({ message: "고객사 계정으로 확인해 주세요." }, { status: 403 });
  return { canViewAmounts, companyId: auth.companyId, customerSession: customer };
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const auth = await authorize(request, false, params.get("companyId") || undefined);
  if (auth instanceof NextResponse) return auth;
  const scope = auth.companyId;
  const company = encodeURIComponent(scope);
  const lineRequestsEnabled = orderLineRequestsEnabled(scope);
  const orderId = params.has("orderId") ? (params.get("orderId") ?? "").toLowerCase() : null;
  if (orderId !== null && (!UUID.test(orderId) || params.getAll("orderId").length !== 1))
    return NextResponse.json({ message: "조회할 주문을 다시 선택해 주세요." }, { status: 400 });
  if (params.get("action") === "products") return searchProducts(scope, params.get("q") || "");
  const page = Math.max(1, Math.min(500, Number.parseInt(params.get("page") || "1", 10) || 1));
  const status = orderId ? "all" : params.get("status") || "all";
  const storeQuery = orderId ? "" : (params.get("q") || "").trim();
  const dateFilter = orderId ? "" : orderDateFilter(params);
  const dateField = params.get("dateField") === "delivery" ? "delivery" : "submitted";
  if (status !== "all" && status !== "overdue" && !isStoreOrderStatus(status))
    return NextResponse.json({ message: "주문 상태를 다시 선택해 주세요." }, { status: 400 });
  if (dateFilter === null) return NextResponse.json({ message: "조회 기간을 다시 선택해 주세요." }, { status: 400 });
  if (storeQuery && (storeQuery.length < 2 || storeQuery.length > 50 || /[%*,()]/.test(storeQuery)))
    return NextResponse.json({ message: "매장 이름을 두 글자 이상 입력해 주세요." }, { status: 400 });
  try {
    let customerFilter = "";
    if (storeQuery) {
      // shortcut: 이름이 맞는 매장 200곳까지만 찾는다. 매장이 수천 곳이 되면 서버 검색 RPC로 바꾼다.
      const matched = await supabaseRequest<Array<{ id: string }>>(
        `normalized_customers?company_id=eq.${company}&customer_name=ilike.*${encodeURIComponent(storeQuery)}*&select=id&limit=200`,
      );
      if (!matched.length) return NextResponse.json({ hasMore: false, items: [] }, { headers: { "Cache-Control": "no-store" } });
      customerFilter = `&customer_id=in.(${matched.map((row) => row.id).join(",")})`;
    }
    const pageSize = orderId ? 1 : orderListExportEnabled(scope) ? EXPORT_PAGE_SIZE : LEGACY_PAGE_SIZE;
    const orderScope = orderId ? `company_id=eq.${company}&id=eq.${orderId}` : `company_id=eq.${company}${dateFilter}${customerFilter}`;
    const [orders, statusRows] = await Promise.all([
      readOrders(`store_orders?${orderScope}${status === "all" ? "" : status === "overdue" ? `&${pastDeliveryFilter(kstDate())}` : `&status=eq.${status}`}` +
        `&order=${dateField === "delivery" ? "delivery_date" : "submitted_at"}.desc,id.desc&limit=${orderId ? 1 : pageSize + 1}&offset=${orderId ? 0 : (page - 1) * pageSize}`, lineRequestsEnabled),
      orderId ? Promise.resolve([]) : supabaseRequest<Array<{ status: string }>>(`store_orders?${orderScope}&select=status&limit=5000`),
    ]);
    if (orderId && !orders.length)
      return NextResponse.json({ message: "주문을 찾을 수 없습니다." }, { status: 404, headers: { "Cache-Control": "no-store" } });
    const items = orders.slice(0, pageSize);
    const customerIds = Array.from(new Set(items.map((order) => order.customer_id)));
    const memberIds = Array.from(new Set(items.map((order) => order.ordered_by_member_id).filter((id): id is string => Boolean(id))));
    const accountIds = Array.from(new Set(items.map((order) => order.store_account_id).filter((id): id is string => Boolean(id))));
    const erpEnabled = erpOrderDocumentsEnabled(scope);
    const draftReceipt = orderReceiptDraftEnabled(scope);
    const [customers, members, pending, profiles, documents] = await Promise.all([
      customerIds.length ? supabaseRequest<CustomerRow[]>(
        `normalized_customers?company_id=eq.${company}&id=in.(${customerIds.join(",")})&select=id,customer_name,address,delivery_base_address,delivery_address_detail`,
      ) : Promise.resolve([]),
      memberIds.length ? supabaseRequest<Array<{ id: string; role: string; app_users: { name: string | null } | null }>>(
        `store_account_members?company_id=eq.${company}&id=in.(${memberIds.join(",")})&select=id,role,app_users(name)`,
      ) : Promise.resolve([]),
      accountIds.length ? supabaseRequest<Array<{ id: string }>>(
        `store_accounts?company_id=eq.${company}&id=in.(${accountIds.join(",")})&customer_review_status=eq.needs_review&select=id`,
      ) : Promise.resolve([]),
      accountIds.length ? readDeliveryPasswordProfiles(company, accountIds) : Promise.resolve([]),
      draftReceipt ? readOrderSaleDocuments(scope, items.map(order => order.id))
        : erpEnabled ? readConfirmedOrderSaleDocuments(scope, items.map(order => order.id)) : undefined,
    ]);
    const extras = isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", scope)
      ? await readOneOrderExtras(company, items.map(order => order.id), async (ids) => {
        const known = ids.filter(id => !memberIds.includes(id));
        const more = known.length ? await supabaseRequest<Array<{ id: string; role: string; app_users: { name: string | null } | null }>>(
          `store_account_members?company_id=eq.${company}&id=in.(${known.join(",")})&select=id,role,app_users(name)`) : [];
        return new Map([...members, ...more].map((member) => [member.id, `${member.app_users?.name?.trim().slice(0, 80) || "이름 미등록"} · ${MEMBER_ROLE[member.role] || "구성원"}`]));
      })
      : undefined;
    const deliveryStatuses = isFeatureEnabled("CUSTOMER_ORDER_DELIVERY_STATUS", scope)
      ? await readOrderDeliveryStatuses(scope, items.filter((order) => order.status === "delivered" && order.delivery_date).map((order) => ({
          customerId: order.customer_id, deliveryDate: order.delivery_date!, id: order.id, revision: order.revision,
        }))).catch(() => new Map())
      : new Map();
    const needsReview = new Set(pending.map((row) => row.id));
    const passwordSet = new Map(profiles.map((row) => [row.id, Boolean(row.store_profiles?.access_password_updated_at)]));
    const customerById = new Map(customers.map((customer) => [customer.id, customer]));
    const memberLabel = new Map(members.map((member) => [member.id,
      `${member.app_users?.name?.trim().slice(0, 80) || "이름 미등록"} · ${MEMBER_ROLE[member.role] || "구성원"}`]));
    const statusCounts = Object.fromEntries(STORE_ORDER_STATUSES.map((key) => [key, 0])) as Record<string, number>;
    for (const row of statusRows) if (row.status in statusCounts) statusCounts[row.status] += 1;
    // 주문서 인쇄용: 고객사(유통사) 대표번호. 매장 번호는 내려주지 않는다. 읽기 실패해도 목록은 그대로.
    const companyPhone = (await supabaseRequest<Array<{ main_phone: string | null }>>(`company_profiles?company_id=eq.${company}&select=main_phone&limit=1`).catch(() => []))[0]?.main_phone?.trim().slice(0, 30) || null;
    return NextResponse.json({
      companyPhone,
      hasMore: orders.length > pageSize,
      statusCounts,
      items: items.map((order) => {
        const customer = customerById.get(order.customer_id);
        const base = customer?.delivery_base_address?.trim();
        const document = documents?.get(order.id);
        const snapshotAddress = order.delivery_address_snapshot?.trim();
        const recipientDigits = order.delivery_recipient_phone_snapshot?.replace(/\D/g, "") || "";
        return {
          id: order.id,
          storeAccountId: order.store_account_id && needsReview.has(order.store_account_id) ? order.store_account_id : null,
          customerName: order.delivery_customer_name_snapshot?.trim() || customer?.customer_name || "이름 없는 거래처",
          // 예전 주문은 snapshot이 없으므로 현재 거래처 주소로만 폴백한다. 금액은 어느 경우에도 다시 계산하지 않는다.
          deliveryAddress: snapshotAddress
            ? [snapshotAddress, order.delivery_address_detail_snapshot?.trim()].filter(Boolean).join(" ")
            : base ? [base, customer?.delivery_address_detail?.trim()].filter(Boolean).join(" ") : customer?.address?.trim() || null,
          loadingPosition: order.delivery_loading_position_snapshot?.trim() || null,
          recipientPhoneLast4: recipientDigits ? recipientDigits.slice(-4) : null,
          ...(orderId ? { recipientPhone: order.delivery_recipient_phone_snapshot?.trim() || null } : {}),
          deliveryPasswordSet: order.store_account_id ? passwordSet.get(order.store_account_id) === true : false,
          orderedBy: order.ordered_by_member_id ? memberLabel.get(order.ordered_by_member_id) ?? "작성자 확인 필요" : "기존 링크 주문",
          deliveryDate: order.delivery_date,
          status: order.status,
          ...(auth.canViewAmounts ? { knownTotal: order.known_total, hasMarketPrice: order.has_market_price } : {}),
          requestMemo: order.request_memo,
          submittedAt: order.submitted_at,
          updatedAt: order.updated_at,
          revision: order.revision,
          ...(deliveryStatuses.has(order.id) ? { deliveryStatus: deliveryStatuses.get(order.id) } : {}),
          ...(auth.canViewAmounts ? { supplyAmount: order.taxable_supply + order.exempt_supply, taxAmount: order.tax_amount } : {}),
          ...(draftReceipt || erpEnabled ? {
             ...(draftReceipt ? { draftReceipt: true } : {}),
            orderDocument: document?.customer_id === order.customer_id
              ? {
                  status: "status" in document ? document.status : "confirmed",
                  number: document.document_number,
                  ...("receipt" in document && document.receipt ? { receipt: document.receipt } : {}),
                }
              : { status: "unlinked" },
          } : {}),
          ...(extras ? { needsReconfirm: extras.reconfirm.has(order.id), lineActivity: extras.lineActivity.get(order.id) ?? [], history: extras.history.get(order.id) ?? [] } : {}),
          lines: order.store_order_lines.map((line) => ({
            id: line.id, memo: line.line_memo ?? "", ...(lineRequestsEnabled ? { memoKind: line.memo_kind ?? null, memoTags: line.memo_tags ?? [] } : {}), name: line.product_name, spec: line.specification, unit: line.sales_unit,
            quantity: line.quantity,
            ...(auth.canViewAmounts ? { unitPrice: line.unit_price, supply: line.supply_amount,
              tax: line.tax_amount, total: line.total_amount, marketPrice: line.is_market_price } : {}),
            promotion: Boolean(line.promotion_id),
          })),
        };
      }),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "주문을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}

// CX-157b: 주문 상세 [품목 추가]의 품목 찾기. 판매 중인 품목만, 이름·코드 두 글자 이상, 최대 20건.
async function searchProducts(scope: string, rawQuery: string) {
  if (!isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", scope)) return unavailable();
  const q = rawQuery.trim();
  if (q.length < 2 || q.length > 50 || /[%*,()]/.test(q))
    return NextResponse.json({ message: "품목 이름을 두 글자 이상 입력해 주세요." }, { status: 400 });
  try {
    const rows = await supabaseRequest<Array<{ id: string; sales_product_name: string | null; canonical_name: string | null; purchase_product_name: string; sales_spec: string | null; sales_unit: string | null }>>(
      `product_catalog?company_id=eq.${encodeURIComponent(scope)}&is_active=eq.true` +
      `&or=(canonical_name.ilike.*${encodeURIComponent(q)}*,sales_product_name.ilike.*${encodeURIComponent(q)}*,purchase_product_name.ilike.*${encodeURIComponent(q)}*)` +
      "&select=id,sales_product_name,canonical_name,purchase_product_name,sales_spec,sales_unit&order=canonical_name.asc&limit=20");
    return NextResponse.json({ items: rows.map((row) => ({ id: row.id, name: row.sales_product_name?.trim() || row.canonical_name?.trim() || row.purchase_product_name,
      spec: row.sales_spec ?? "", unit: row.sales_unit ?? "" })) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ message: "품목을 찾지 못했습니다. 잠시 후 다시 시도해 주세요." }, { status: 500 });
  }
}

// CX-157b: 마감 뒤에도 유통사(대표·관리자)가 접수된 주문에 품목을 직접 추가. 마감·멱등·잠김 판정은 DB 함수가 한다.
async function addLines(scope: string, body: Record<string, unknown>, session: { userId?: string | null } | null | undefined) {
  if (!isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", scope)) return unavailable();
  const { orderId, revision, idempotencyKey, lines } = body;
  const valid = typeof orderId === "string" && UUID.test(orderId) && typeof idempotencyKey === "string" && UUID.test(idempotencyKey) &&
    typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 1 && Array.isArray(lines) && lines.length >= 1 && lines.length <= 50 &&
    lines.every((line) => line && typeof line === "object" && typeof (line as { productId?: unknown }).productId === "string" && UUID.test((line as { productId: string }).productId) &&
      typeof (line as { quantity?: unknown }).quantity === "number" && (line as { quantity: number }).quantity > 0 && (line as { quantity: number }).quantity <= 100000);
  if (!valid) return NextResponse.json({ message: customerAddErrorMessage("order_add_invalid_request") }, { status: 400 });
  try {
    const result = await supabaseRequest<Record<string, unknown>>("rpc/customer_add_store_order_lines_v1", { method: "POST", body: JSON.stringify({
      p_company: scope, p_order: orderId, p_expected_revision: revision, p_idempotency_key: idempotencyKey,
      p_lines: (lines as Array<{ productId: string; quantity: number }>).map((line) => ({ productId: line.productId, quantity: line.quantity })),
      p_actor_user: session?.userId ?? null, p_actor_name: getCustomerOperationalName(session as never) || "고객사 담당자" }) });
    await markNewOrderNotificationProcessed(scope, orderId as string).catch(() => undefined);
    return NextResponse.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    // DB 함수가 아직 운영에 없을 때(적용 전 배포·롤백)는 500이 아니라 준비 중 안내.
    if (/PGRST202|42883|Could not find the function|customer_add_store_order_lines_v1.*does not exist/i.test(message))
      return NextResponse.json({ code: "order_add_not_ready", message: customerAddErrorMessage("order_add_not_ready") }, { status: 503 });
    return NextResponse.json({ message: customerAddErrorMessage(message) }, { status: 409 });
  }
}

// N2: 시스템 밖으로 배송된 확인된 주문을 고객사(대표·관리자)가 직접 배송 완료 처리. 전이·이력·감사는 DB 함수가 한 트랜잭션으로 한다.
async function completeDelivery(scope: string, body: Record<string, unknown>, session: { userId?: string | null } | null | undefined) {
  if (!isFeatureEnabled("STORE_ONE_ORDER_PER_DAY", scope)) return unavailable();
  const { orderId, revision, idempotencyKey, reason, completedAt } = body;
  const when = typeof completedAt === "string" ? Date.parse(completedAt) : NaN;
  const valid = typeof orderId === "string" && UUID.test(orderId) && typeof idempotencyKey === "string" && UUID.test(idempotencyKey) &&
    typeof revision === "number" && Number.isSafeInteger(revision) && revision >= 1 && typeof reason === "string" && reason.trim().length >= 2 && reason.trim().length <= 300 && Number.isFinite(when);
  if (!valid) return NextResponse.json({ message: completeDeliveryErrorMessage("order_complete_invalid_request") }, { status: 400 });
  try {
    const result = await supabaseRequest<Record<string, unknown>>("rpc/customer_complete_store_order_v1", { method: "POST", body: JSON.stringify({
      p_company: scope, p_order: orderId, p_expected_revision: revision, p_reason: (reason as string).trim(), p_completed_at: new Date(when).toISOString(),
      p_idempotency_key: idempotencyKey, p_actor_user: session?.userId ?? null, p_actor_name: getCustomerOperationalName(session as never) || "고객사 담당자" }) });
    return NextResponse.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/PGRST202|42883|Could not find the function/i.test(message))
      return NextResponse.json({ code: "order_complete_not_ready", message: "배송 완료 처리 기능을 준비 중입니다. 잠시 뒤 다시 시도해 주세요." }, { status: 503 });
    return NextResponse.json({ message: completeDeliveryErrorMessage(message) }, { status: 409 });
  }
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error();
    body = parsed as Record<string, unknown>;
  } catch { return NextResponse.json({ message: "입력값을 확인해 주세요." }, { status: 400 }); }
  const auth = await authorize(request, true, typeof body.companyId === "string" ? body.companyId : undefined);
  if (auth instanceof NextResponse) return auth;
  const scope = auth.companyId;
  if (body.action === "candidates" || body.action === "confirm_customer" || body.action === "link_customer") return reviewAction(request, scope, body);
  if (body.action === "add_lines") return addLines(scope, body, auth.customerSession);
  if (body.action === "complete_delivery") return completeDelivery(scope, body, auth.customerSession);
  const { orderId, revision } = body;
  const retryDocument = body.action === "retry_order_document";
  if ((!retryDocument && body.action !== "confirm") || typeof orderId !== "string" || !UUID.test(orderId) ||
    typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1)
    return NextResponse.json({ message: "확인할 주문을 다시 선택해 주세요." }, { status: 400 });
  const erpEnabled = erpOrderDocumentsEnabled(scope);
  const draftReceipt = orderReceiptDraftEnabled(scope);
  if (retryDocument && !erpEnabled && !draftReceipt) return unavailable();
  try {
    if (draftReceipt) {
      const order = await receiveStoreOrderWithSaleDocument(scope, orderId, revision, {
        userId: auth.customerSession?.userId ?? null,
        name: getCustomerOperationalName(auth.customerSession) || "고객사 주문 확인",
      });
      if (order?.id !== orderId || order.status !== "received" || order.revision !== revision + 1)
        throw new Error("order_receipt_document_unlinked");
      await markNewOrderNotificationProcessed(scope, orderId).catch(() => undefined);
      return NextResponse.json({ order });
    }
    if (erpEnabled) {
      const [current] = await supabaseRequest<Array<{ id: string; customer_id: string }>>(
        `store_orders?company_id=eq.${encodeURIComponent(scope)}&id=eq.${orderId}&status=eq.submitted&revision=eq.${revision}&select=id,customer_id&limit=1`,
      );
      if (!current) return NextResponse.json({ message: "주문이 변경됐습니다. 새로고침 후 다시 시도해 주세요." }, { status: 409 });
      const linked = async () => (await readConfirmedOrderSaleDocuments(scope, [orderId])).get(orderId)?.customer_id === current.customer_id;
      if (!retryDocument && !await linked())
        return NextResponse.json({ message: "전표가 연결되지 않았습니다. 전표 연결을 다시 시도한 뒤 접수해 주세요." }, { status: 409 });

      // A saved amendment can outlive a failed ERP update. Reconcile at the expected revision before receipt.
      if (retryDocument || revision > 1) {
        const result = await syncStoreOrderSaleDocument(scope, { id: current.id, revision },
          auth.customerSession?.userId ?? null, getCustomerOperationalName(auth.customerSession) || "고객사 주문 확인");
        if (result !== "confirmed" || !await linked())
          return NextResponse.json({ message: "전표 연결에 실패했습니다. 주문 상태는 그대로입니다." }, { status: 409 });
      }
      if (retryDocument) return NextResponse.json({ orderDocumentStatus: "confirmed" });
    }
    // status·revision 조건을 한 번의 UPDATE에 넣어 점주 수정과 동시에 눌려도 한쪽만 성공한다.
    const updated = await supabaseRequest<Array<{ id: string; status: string; revision: number }>>(
      `store_orders?company_id=eq.${encodeURIComponent(scope)}&id=eq.${orderId}&status=eq.submitted&revision=eq.${revision}&select=id,status,revision`,
      { method: "PATCH", body: JSON.stringify({ status: "received", revision: revision + 1, updated_at: new Date().toISOString() }) },
    );
    const order = updated?.[0];
    if (!order)
      return NextResponse.json({ message: "점주가 방금 수정했거나 이미 처리된 주문입니다. 새로고침 후 다시 확인해 주세요." }, { status: 409 });
    await markNewOrderNotificationProcessed(scope, orderId).catch(() => undefined);
    return NextResponse.json({ order });
  } catch (error) {
    if (error instanceof Error && error.message.includes("store_customer_review_required"))
      return NextResponse.json({ message: "이 매장은 첫 거래 거래처 확인이 필요합니다. 주문 줄의 '거래처 확인'을 먼저 해 주세요." }, { status: 409 });
    if (draftReceipt) {
      if (error instanceof Error && error.message.includes("order_receipt_conflict"))
        return NextResponse.json({ message: "주문이 변경됐습니다. 새로고침 후 다시 시도해 주세요." }, { status: 409 });
      if (error instanceof Error && error.message.includes("order_receipt_amount_mismatch"))
        return NextResponse.json({ code: "order_document_failed", message: "주문과 전표 금액이 달라 접수하지 않았습니다. 금액을 확인해 주세요." }, { status: 409 });
      return NextResponse.json({ code: "order_document_failed", message: "전표 연결에 실패했습니다. 주문을 접수하지 않았습니다." }, { status: 409 });
    }
    return NextResponse.json({ message: "주문을 확인 처리하지 못했습니다. 다시 시도해 주세요." }, { status: 500 });
  }
}

// CC-08: 첫 거래 거래처 확인(후보 보기·새 거래처로 확인·기존 거래처에 연결). 대표·관리자만(authorize가 막음).
async function reviewAction(request: NextRequest, companyId: string, body: Record<string, unknown>) {
  const auth = await getRequestAuthScope(request, companyId);
  const accountId = body.storeAccountId;
  if (typeof accountId !== "string" || !UUID.test(accountId)) return NextResponse.json({ message: "매장을 다시 선택해 주세요." }, { status: 400 });
  const actor = { userId: auth.ok ? auth.customerSession?.userId : null, name: (auth.ok && getCustomerOperationalName(auth.customerSession)) || "운영자" };
  try {
    if (body.action === "candidates") return NextResponse.json({ candidates: await reviewCandidates(companyId, accountId) });
    if (body.action === "confirm_customer") return NextResponse.json(await confirmNewCustomer(companyId, accountId, actor));
    if (typeof body.customerId !== "string" || !UUID.test(body.customerId)) return NextResponse.json({ message: "연결할 거래처를 다시 선택해 주세요." }, { status: 400 });
    return NextResponse.json(await linkExistingCustomer(companyId, accountId, body.customerId, actor));
  } catch (error) {
    if (error instanceof StoreReviewError) return NextResponse.json({ message: error.message }, { status: error.status });
    return NextResponse.json({ message: "거래처 확인을 처리하지 못했습니다. 다시 시도해 주세요." }, { status: 500 });
  }
}
