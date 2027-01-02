import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), enabled: vi.fn(() => true), manage: vi.fn(() => true), notifications: vi.fn(), supabase: vi.fn() }));
vi.mock("@/lib/feature-flags", async (original) => {
  const real = await original<typeof import("../lib/feature-flags")>();
  return { isFeatureEnabled: (name: Parameters<typeof real.isFeatureEnabled>[0], companyId: string) =>
    name === "ERP_ORDER_DOCUMENTS" || name === "STORE_ONE_ORDER_PER_DAY" ? real.isFeatureEnabled(name, companyId) : mocks.enabled() };
});
vi.mock("@/lib/pricing/feature", () => ({ priceSheetsEnabled: () => true }));
vi.mock("@/lib/pricing/store-order-feature", () => ({ storeOrderingEnabled: () => true }));
vi.mock("@/domains/pricing/access", () => ({ canManagePriceSheets: mocks.manage }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, getCustomerOperationalName: () => "합성 담당자" }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.supabase }));
vi.mock("@/lib/store/07-company-notifications", () => ({ markNewOrderNotificationProcessed: mocks.notifications }));
import { GET, POST } from "../app/api/orders/route";
import { STORE_ORDER_STATUSES, canConfirmStoreOrder, storeOrderStatusBadgeTone, storeOrderStatusLabel } from "../domains/order/store-order-status";

const companyId = "00000000-0000-4000-8000-000000000001";
const orderId = "00000000-0000-4000-8000-0000000000aa";
const customer = { ok: true, companyId, customerSession: { role: "owner", workspaceRole: "owner" } };
const confirm = (body: Record<string, unknown> = {}) => POST(new NextRequest("http://localhost/api/orders", {
  method: "POST", body: JSON.stringify({ action: "confirm", orderId, revision: 2, ...body }),
}));

describe("order inbox API", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.supabase.mockReset();
    mocks.enabled.mockReturnValue(true);
    mocks.manage.mockReturnValue(true);
    mocks.notifications.mockResolvedValue(undefined);
    mocks.auth.mockResolvedValue(customer);
  });

  const orderRow = (member: string | null) => ({ id: orderId, customer_id: "c1", delivery_date: "2026-11-12", status: "submitted", known_total: 12000,
    taxable_supply: 10000, exempt_supply: 1000, tax_amount: 1000, has_market_price: false, request_memo: "", submitted_at: "2026-11-10T01:00:00Z",
    updated_at: "2026-11-10T01:00:00Z", revision: 1, ordered_by_member_id: member, store_account_id: "a1",
    delivery_customer_name_snapshot: "주문 당시 매장", delivery_address_snapshot: "서울 송파구 주문로 2", delivery_address_detail_snapshot: "202호",
    delivery_recipient_phone_snapshot: "010-1234-5678", delivery_loading_position_snapshot: "뒷문", store_order_lines: [{ product_name: "합성 상품", specification: "1kg", sales_unit: "봉", quantity: 2, unit_price: 5000, supply_amount: 10000, tax_amount: 1000, total_amount: 11000, is_market_price: false, promotion_id: "p1" }] });
  const routeFor = (path: string) => {
    if (path.startsWith("store_orders?") && path.includes("select=status")) return [{ status: "submitted" }, { status: "received" }];
    if (path.startsWith("store_orders?")) return [orderRow("m1")];
    if (path.startsWith("normalized_customers?") && path.includes("ilike")) return [{ id: "c1" }];
    if (path.startsWith("normalized_customers?")) return [{ id: "c1", customer_name: "송파 시험 매장", address: "옛 주소", delivery_base_address: "서울 송파구 합성로 1", delivery_address_detail: "101호" }];
    if (path.startsWith("store_account_members?")) return [{ id: "m1", role: "owner", app_users: { name: "합성 점주" } }];
    if (path.startsWith("store_accounts?") && path.includes("customer_review_status=eq.needs_review")) return [];
    if (path.startsWith("store_accounts?")) return [{ id: "a1", store_profiles: { access_password_updated_at: "2026-11-01T00:00:00Z" } }];
    if (path.startsWith("business_documents?")) return [];
    throw new Error(`unexpected ${path}`);
  };

  it("배송일 지남은 타회사 지정 없이 세션 회사와 한국 자정 기준을 페이지 조회 전에 적용한다", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2027-01-01T15:00:00Z"));
      mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
      const response = await GET(new NextRequest("http://localhost/api/orders?status=overdue"));
      expect(response.status).toBe(200);
      expect(mocks.supabase.mock.calls.some(([path]) =>
        path.startsWith(`store_orders?company_id=eq.${companyId}&`) &&
        path.includes("status=in.(submitted,received,in_delivery)&delivery_date=lt.2027-01-02&order=")
      )).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists this company's recent orders from stored snapshots without recalculating amounts", async () => {
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    const response = await GET(new NextRequest("http://localhost/api/orders"));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.items[0]).toMatchObject({ customerName: "주문 당시 매장", status: "submitted", knownTotal: 12000,
      supplyAmount: 11000, taxAmount: 1000, deliveryAddress: "서울 송파구 주문로 2 202호", loadingPosition: "뒷문",
      recipientPhoneLast4: "5678", deliveryPasswordSet: true, orderedBy: "합성 점주 · 점주" });
    expect(result.items[0]).not.toHaveProperty("recipientPhone");
    expect(result.items[0].lines[0]).toMatchObject({ unitPrice: 5000, supply: 10000, tax: 1000, total: 11000, promotion: true });
    expect(result.statusCounts).toMatchObject({ submitted: 1, received: 1 });
    expect(mocks.supabase.mock.calls[0][0]).toContain(`company_id=eq.${companyId}&submitted_at=gte.`);
    expect(mocks.supabase.mock.calls[0][0]).not.toContain("status=eq.");
    for (const [path] of mocks.supabase.mock.calls) expect(path).toContain(`company_id=eq.${companyId}`);
  });

  it.each(["", `?orderId=${orderId}`])("removes every money field when role permissions deny amount access (%s)", async (suffix) => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
    mocks.auth.mockResolvedValue({
      ...customer,
      customerSession: { ...customer.customerSession, rolePermissionGroup: "delivery", rolePermissions: ["orders_fulfillment"] },
    });
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));

    const result = await (await GET(new NextRequest(`http://localhost/api/orders${suffix}`))).json();
    const item = result.items[0];
    expect(item).not.toHaveProperty("knownTotal");
    expect(item).not.toHaveProperty("hasMarketPrice");
    expect(item).not.toHaveProperty("supplyAmount");
    expect(item).not.toHaveProperty("taxAmount");
    expect(item.lines[0]).not.toHaveProperty("unitPrice");
    expect(item.lines[0]).not.toHaveProperty("supply");
    expect(item.lines[0]).not.toHaveProperty("tax");
    expect(item.lines[0]).not.toHaveProperty("total");
    expect(item.lines[0]).not.toHaveProperty("marketPrice");
    expect(item.lines[0]).toMatchObject({ name: "합성 상품", quantity: 2 });
  });

  it("reads one exact company order independently of list filters without writes", async () => {
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    const response = await GET(new NextRequest(`http://localhost/api/orders?orderId=${orderId}&page=99&status=paid&from=bad&to=bad&q=*`));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ id: orderId, knownTotal: 12000, revision: 1, recipientPhone: "010-1234-5678" });
    expect(result.items[0].lines[0]).toMatchObject({ unitPrice: 5000, total: 11000 });
    expect(result.hasMore).toBe(false);
    const orderReads = mocks.supabase.mock.calls.filter(([path]) => path.startsWith("store_orders?"));
    expect(orderReads).toHaveLength(1);
    expect(orderReads[0][0]).toContain(`company_id=eq.${companyId}&id=eq.${orderId}&order=submitted_at.desc,id.desc&limit=1&offset=0`);
    expect(orderReads[0][0]).not.toMatch(/submitted_at=gte|delivery_date=gte|customer_id=in|status=eq/);
    for (const [path, init] of mocks.supabase.mock.calls) {
      expect(path).toContain(`company_id=eq.${companyId}`);
      expect(init?.method ?? "GET").toBe("GET");
    }
    expect(mocks.notifications).not.toHaveBeenCalled();
  });

  it("returns null for a detail without a stored delivery phone instead of using the account phone", async () => {
    mocks.auth.mockResolvedValue({ ...customer, customerSession: { ...customer.customerSession, ownerMobile: "010-9999-9999" } });
    mocks.supabase.mockImplementation(async (path: string) => {
      if (path.startsWith("store_orders?")) return [{ ...orderRow("m1"), delivery_recipient_phone_snapshot: null }];
      return routeFor(path);
    });

    const result = await (await GET(new NextRequest(`http://localhost/api/orders?orderId=${orderId}`))).json();
    expect(result.items[0]).toHaveProperty("recipientPhone", null);
    expect(JSON.stringify(result.items[0])).not.toContain("010-9999-9999");
  });

  it.each(["", "not-a-uuid", "1,id.neq.0", `${orderId}&orderId=${orderId}`])("rejects invalid or repeated detail IDs before DB access: %s", async (id) => {
    const response = await GET(new NextRequest(`http://localhost/api/orders?orderId=${id}`));
    expect(response.status).toBe(400);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it.each(["missing", "other-company"])("returns the same 404 for a %s order without related reads", async (kind) => {
    const otherCompany = "00000000-0000-4000-8000-000000000002";
    const rows = kind === "missing" ? [] : [{ ...orderRow("m1"), company_id: otherCompany }];
    mocks.supabase.mockImplementation(async (path: string) => {
      const params = new URLSearchParams(path.split("?")[1]);
      return rows.filter(row => params.get("company_id") === `eq.${row.company_id}` && params.get("id") === `eq.${row.id}`);
    });
    const response = await GET(new NextRequest(`http://localhost/api/orders?orderId=${orderId}`));
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ message: "주문을 찾을 수 없습니다." });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.supabase).toHaveBeenCalledTimes(1);
    expect(mocks.supabase.mock.calls[0][0]).toContain(`company_id=eq.${companyId}&id=eq.${orderId}`);
    expect(mocks.notifications).not.toHaveBeenCalled();
  });

  it("keeps detail reads behind login, existing order permission and company flags", async () => {
    const request = () => new NextRequest(`http://localhost/api/orders?orderId=${orderId}`);
    mocks.auth.mockResolvedValue({ ok: false });
    expect((await GET(request())).status).toBe(401);
    mocks.auth.mockResolvedValue(customer);
    mocks.manage.mockReturnValue(false);
    expect((await GET(request())).status).toBe(403);
    mocks.manage.mockReturnValue(true);
    mocks.enabled.mockReturnValue(false);
    expect((await GET(request())).status).toBe(404);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("reads item request tags only for a company in the OFF-by-default allowlist", async () => {
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    await GET(new NextRequest("http://localhost/api/orders"));
    expect(mocks.supabase.mock.calls[0][0]).not.toContain("memo_tags");

    vi.stubEnv("FEATURE_ORDER_LINE_REQUESTS", "true");
    vi.stubEnv("FEATURE_ORDER_LINE_REQUESTS_COMPANY_IDS", "00000000-0000-4000-8000-000000000002");
    mocks.supabase.mockClear();
    await GET(new NextRequest("http://localhost/api/orders"));
    expect(mocks.supabase.mock.calls[0][0]).not.toContain("memo_tags");

    vi.stubEnv("FEATURE_ORDER_LINE_REQUESTS_COMPANY_IDS", companyId);
    mocks.supabase.mockReset();
    mocks.supabase.mockImplementation(async (path: string) => {
      if (path.startsWith("store_orders?") && !path.includes("select=status"))
        return [{ ...orderRow("m1"), store_order_lines: [{ ...orderRow("m1").store_order_lines[0], line_memo: "작은 것", memo_kind: "product", memo_tags: ["급함"] }] }];
      return routeFor(path);
    });
    const result = await (await GET(new NextRequest("http://localhost/api/orders"))).json();
    expect(mocks.supabase.mock.calls[0][0]).toContain("memo_kind,memo_tags");
    expect(result.items[0].lines[0]).toMatchObject({ memo: "작은 것", memoKind: "product", memoTags: ["급함"] });
  });

  it("falls back to legacy order and profile columns without changing stored amounts", async () => {
    const legacyOrder = { ...orderRow("m1"), delivery_customer_name_snapshot: undefined, delivery_address_snapshot: undefined,
      delivery_address_detail_snapshot: undefined, delivery_recipient_phone_snapshot: undefined, delivery_loading_position_snapshot: undefined };
    mocks.supabase.mockImplementation(async (path: string) => {
      if (path.startsWith("store_orders?") && path.includes("select=status")) return [{ status: "submitted" }];
      if (path.startsWith("store_orders?") && path.includes("delivery_address_snapshot")) {
        throw new Error("PGRST204 Could not find the 'delivery_address_snapshot' column of 'store_orders' in the schema cache");
      }
      if (path.startsWith("store_orders?")) return [legacyOrder];
      if (path.startsWith("normalized_customers?")) return [{ id: "c1", customer_name: "기존 매장", address: "옛 주소",
        delivery_base_address: "서울 송파구 기존로 1", delivery_address_detail: "101호" }];
      if (path.startsWith("store_account_members?")) return [{ id: "m1", role: "owner", app_users: { name: "합성 점주" } }];
      if (path.includes("customer_review_status=eq.needs_review")) return [];
      if (path.includes("access_password_updated_at")) throw new Error('42703 column "access_password_updated_at" does not exist');
      if (path.startsWith("store_accounts?")) return [{ id: "a1" }];
      throw new Error(`unexpected ${path}`);
    });

    const response = await GET(new NextRequest("http://localhost/api/orders"));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.items[0]).toMatchObject({ customerName: "기존 매장", status: "submitted", knownTotal: 12000,
      supplyAmount: 11000, taxAmount: 1000, deliveryAddress: "서울 송파구 기존로 1 101호", deliveryPasswordSet: false });
    expect(result.items[0].lines[0]).toMatchObject({ unitPrice: 5000, supply: 10000, tax: 1000, total: 11000 });
    expect(mocks.supabase.mock.calls.filter(([path]) => path.startsWith("store_orders?") && !path.includes("select=status"))).toHaveLength(2);
    for (const [path] of mocks.supabase.mock.calls) expect(path).toContain(`company_id=eq.${companyId}`);
  });

  it("CX-157: reads reconfirm flag, line authors and change history only for an allowed company, and survives a failed read", async () => {
    // 꺼진 회사: 새 열·표를 읽지 않는다(미적용 SQL 보호).
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    const off = await (await GET(new NextRequest("http://localhost/api/orders"))).json();
    expect(off.items[0]).not.toHaveProperty("needsReconfirm");
    expect(mocks.supabase.mock.calls.some(([path]) => /needs_reconfirm|store_order_change_events/.test(path))).toBe(false);

    vi.stubEnv("FEATURE_STORE_ONE_ORDER_PER_DAY_COMPANY_IDS", companyId);
    mocks.supabase.mockReset();
    mocks.supabase.mockImplementation(async (path: string) => {
      if (path.includes("select=id,needs_reconfirm")) return [{ id: orderId, needs_reconfirm: true }];
      if (path.startsWith("store_order_lines?")) return [{ order_id: orderId, product_name: "합성 상품", added_by_member_id: "m1", added_at: "2026-11-10T01:00:00Z",
        updated_by_member_id: null, line_updated_at: null }];
      if (path.startsWith("store_order_change_events?")) return [{ order_id: orderId, kind: "merged", actor_member_id: "m1", detail: { previousLineCount: 4, lineCount: 6 }, created_at: "2026-11-10T02:00:00Z" }];
      return routeFor(path);
    });
    const on = await (await GET(new NextRequest("http://localhost/api/orders"))).json();
    expect(on.items[0]).toMatchObject({ needsReconfirm: true,
      lineActivity: [{ name: "합성 상품", addedBy: "합성 점주 · 점주" }],
      history: [{ kind: "merged", by: "합성 점주 · 점주", detail: { previousLineCount: 4, lineCount: 6 } }] });

    mocks.supabase.mockReset();
    mocks.supabase.mockImplementation(async (path: string) => {
      if (/needs_reconfirm|store_order_lines\?|store_order_change_events/.test(path)) throw new Error("42703 column does not exist");
      return routeFor(path);
    });
    const failed = await GET(new NextRequest("http://localhost/api/orders"));
    expect(failed.status).toBe(200);
    expect((await failed.json()).items[0]).not.toHaveProperty("needsReconfirm");
  });

  it("does not hide a missing-column error outside the compatibility fields", async () => {
    mocks.supabase.mockImplementation(async (path: string) => {
      if (path.startsWith("store_orders?") && path.includes("select=status")) return [];
      if (path.startsWith("store_orders?")) throw new Error('42703 column "unrelated_column" does not exist');
      throw new Error(`unexpected ${path}`);
    });

    expect((await GET(new NextRequest("http://localhost/api/orders"))).status).toBe(500);
    expect(mocks.supabase.mock.calls.filter(([path]) => path.startsWith("store_orders?") && !path.includes("select=status"))).toHaveLength(1);
  });

  it("loads a 500-order window only for an explicitly enabled company", async () => {
    vi.stubEnv("ORDER_LIST_EXPORT_ENABLED", "true");
    vi.stubEnv("FEATURE_ORDER_LIST_EXPORT_COMPANY_IDS", companyId);
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    const exported = await GET(new NextRequest("http://localhost/api/orders?page=2"));
    expect(mocks.supabase.mock.calls[0][0]).toContain("limit=501&offset=500");
    expect((await exported.json()).items[0]).not.toHaveProperty("recipientPhone");

    vi.stubEnv("FEATURE_ORDER_LIST_EXPORT_COMPANY_IDS", "another-company");
    mocks.supabase.mockClear();
    await GET(new NextRequest("http://localhost/api/orders?page=2"));
    expect(mocks.supabase.mock.calls[0][0]).toContain("limit=21&offset=20");
  });

  it("filters by any of the five statuses or all, and rejects unknown statuses", async () => {
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    await GET(new NextRequest("http://localhost/api/orders?status=delivered"));
    expect(mocks.supabase.mock.calls[0][0]).toContain("&status=eq.delivered");
    mocks.supabase.mockClear();
    await GET(new NextRequest("http://localhost/api/orders?status=all"));
    expect(mocks.supabase.mock.calls[0][0]).not.toContain("status=eq.");
    mocks.supabase.mockClear();
    expect((await GET(new NextRequest("http://localhost/api/orders?status=paid"))).status).toBe(400);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("supports delivery date ranges and rejects invalid ranges", async () => {
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    await GET(new NextRequest("http://localhost/api/orders?dateField=delivery&from=2026-11-01&to=2026-11-30"));
    expect(mocks.supabase.mock.calls[0][0]).toContain("delivery_date=gte.2026-11-01&delivery_date=lte.2026-11-30");
    expect(mocks.supabase.mock.calls[0][0]).toContain("order=delivery_date.desc,id.desc");
    mocks.supabase.mockClear();
    await GET(new NextRequest("http://localhost/api/orders"));
    expect(mocks.supabase.mock.calls[0][0]).toContain("order=submitted_at.desc,id.desc");
    mocks.supabase.mockClear();
    expect((await GET(new NextRequest("http://localhost/api/orders?from=2026-12-01&to=2026-11-01"))).status).toBe(400);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("searches by store name inside the company and skips the order query when nothing matches", async () => {
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    await GET(new NextRequest(`http://localhost/api/orders?q=${encodeURIComponent("송파")}`));
    expect(mocks.supabase.mock.calls[0][0]).toContain(`normalized_customers?company_id=eq.${companyId}&customer_name=ilike.*`);
    expect(mocks.supabase.mock.calls[1][0]).toContain("customer_id=in.(c1)");
    mocks.supabase.mockReset().mockResolvedValueOnce([]);
    const empty = await GET(new NextRequest(`http://localhost/api/orders?q=${encodeURIComponent("없는매장")}`));
    expect((await empty.json()).items).toEqual([]);
    expect(mocks.supabase).toHaveBeenCalledTimes(1);
    expect((await GET(new NextRequest("http://localhost/api/orders?q=a*b"))).status).toBe(400);
  });


  it("retains legacy ERP receipt when the old allowlist is set and the CX-62 switch is off", async () => {
    vi.stubEnv("ERP_ORDER_DOCUMENTS", "true");
    vi.stubEnv("ERP_ORDER_DOCUMENTS_COMPANY_IDS", companyId);
    vi.stubEnv("FEATURE_ORDER_RECEIPT_DRAFT_COMPANY_IDS", "");
    mocks.supabase.mockResolvedValueOnce([{ id: orderId, customer_id: "c1" }])
      .mockResolvedValueOnce([]);
    const response = await confirm();
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ message: "전표가 연결되지 않았습니다. 전표 연결을 다시 시도한 뒤 접수해 주세요." });
    expect(mocks.supabase.mock.calls.map(([path]) => path)).not.toContain("rpc/receive_store_order_with_sale_document");
  });

  it("shows a pending document and accepts only the atomic receipt response", async () => {
    vi.stubEnv("FEATURE_ORDER_RECEIPT_DRAFT_COMPANY_IDS", companyId);
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    const listed = await (await GET(new NextRequest("http://localhost/api/orders"))).json();
    expect(listed.items[0].orderDocument).toEqual({ status: "unlinked" });

    const saved = { id: orderId, status: "received", revision: 3 };
    mocks.supabase.mockClear().mockResolvedValue(saved);
    for (const action of ["confirm", "retry_order_document"]) {
      const response = await confirm({ action, actorUserId: "forged" });
      expect(await response.json()).toEqual({ order: saved });
    }
    expect(mocks.supabase.mock.calls.map(([path]) => path)).toEqual([
      "rpc/receive_store_order_with_sale_document", "rpc/receive_store_order_with_sale_document",
    ]);
    expect(JSON.parse(mocks.supabase.mock.calls[0][1].body)).toMatchObject({
      p_company_id: companyId, p_order_id: orderId, p_expected_revision: 2, p_actor_user_id: null,
    });
  });

  it("shows only the current sale document revision receipt status and time", async () => {
    vi.stubEnv("FEATURE_ORDER_RECEIPT_DRAFT_COMPANY_IDS", companyId);
    mocks.supabase.mockImplementation(async (path: string) => {
      if (path.startsWith("business_documents?")) return [{
        id: "document-1", source_id: orderId, source_key: `order:${orderId}`, customer_id: "c1",
        document_number: "SALE-1", revision: 3, status: "confirmed",
      }];
      if (path.startsWith("business_document_receipts?")) return [{
        document_id: "document-1", revision: 3, status: "confirmed", confirmed_at: "2026-12-04T01:00:00Z",
      }];
      return routeFor(path);
    });

    const listed = await (await GET(new NextRequest("http://localhost/api/orders"))).json();

    expect(listed.items[0].orderDocument).toEqual({
      status: "confirmed",
      number: "SALE-1",
      receipt: { status: "confirmed", confirmedAt: "2026-12-04T01:00:00Z" },
    });
  });

  it("keeps the legacy confirmed-document response free of the receipt projection", async () => {
    vi.stubEnv("ERP_ORDER_DOCUMENTS", "true");
    vi.stubEnv("ERP_ORDER_DOCUMENTS_COMPANY_IDS", companyId);
    vi.stubEnv("FEATURE_ORDER_RECEIPT_DRAFT_COMPANY_IDS", "");
    mocks.supabase.mockImplementation(async (path: string) => {
      if (path.startsWith("business_documents?")) return [{
        source_id: orderId, source_key: `order:${orderId}`, customer_id: "c1", document_number: "SALE-1",
      }];
      return routeFor(path);
    });

    const listed = await (await GET(new NextRequest("http://localhost/api/orders"))).json();

    expect(listed.items[0].orderDocument).toEqual({ status: "confirmed", number: "SALE-1" });
    expect(mocks.supabase.mock.calls.map(([path]) => path)).not.toEqual(expect.arrayContaining([
      expect.stringContaining("business_document_receipts?"),
    ]));
  });

  it.each(["order_receipt_conflict", "order_receipt_document_unlinked", "order_receipt_amount_mismatch"])("does not patch order on RPC failure %s", async error => {
    vi.stubEnv("FEATURE_ORDER_RECEIPT_DRAFT_COMPANY_IDS", companyId);
    mocks.supabase.mockRejectedValueOnce(new Error(error));
    const response = await confirm();
    expect(response.status).toBe(409);
    if (error !== "order_receipt_conflict") expect(await response.json()).toMatchObject({ code: "order_document_failed" });
    expect(mocks.supabase).toHaveBeenCalledTimes(1);
    expect(mocks.notifications).not.toHaveBeenCalled();
  });

  it("lets sales staff view orders but not confirm them", async () => {
    mocks.manage.mockReturnValue(false);
    mocks.auth.mockResolvedValue({ ok: true, companyId, customerSession: { role: "member", workspaceRole: "sales" } });
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    expect((await GET(new NextRequest("http://localhost/api/orders"))).status).toBe(200);
    mocks.supabase.mockClear();
    expect((await confirm()).status).toBe(403);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("keeps a delivery account from confirming orders when role permissions are on", async () => {
    vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
    mocks.manage.mockReturnValue(false);
    mocks.auth.mockResolvedValue({
      ...customer,
      customerSession: { role: "member", workspaceRole: "driver", rolePermissionGroup: "delivery", rolePermissions: ["orders_fulfillment"] },
    });
    mocks.supabase.mockImplementation(async (path: string) => routeFor(path));
    expect((await GET(new NextRequest("http://localhost/api/orders"))).status).toBe(200);
    mocks.supabase.mockClear();
    expect((await confirm()).status).toBe(403);
    expect(mocks.supabase).not.toHaveBeenCalled();

    mocks.manage.mockReturnValue(true);
    mocks.auth.mockResolvedValue({
      ...customer,
      customerSession: { role: "owner", workspaceRole: "owner", rolePermissionGroup: "owner", rolePermissions: ["orders_fulfillment"] },
    });
    mocks.supabase.mockResolvedValueOnce([{ id: orderId, status: "received", revision: 3 }]);
    expect((await confirm()).status).toBe(200);
  });

  it("hides the feature when store ordering is off for the company", async () => {
    mocks.enabled.mockReturnValue(false);
    expect((await GET(new NextRequest("http://localhost/api/orders"))).status).toBe(404);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("blocks staff without order permission", async () => {
    mocks.manage.mockReturnValue(false);
    expect((await confirm()).status).toBe(403);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("does not let a MAJU admin preview confirm a customer's order", async () => {
    mocks.auth.mockResolvedValue({ ok: true, companyId, customerSession: null, adminSession: { id: "a" } });
    expect((await confirm()).status).toBe(403);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });

  it("confirms only a still-new order at the revision the staff saw", async () => {
    mocks.supabase.mockResolvedValueOnce([{ id: orderId, status: "received", revision: 3 }]);
    expect((await confirm()).status).toBe(200);
    const [path, init] = mocks.supabase.mock.calls[0];
    expect(path).toContain(`company_id=eq.${companyId}&id=eq.${orderId}&status=eq.submitted&revision=eq.2`);
    expect(JSON.parse(init.body)).toMatchObject({ status: "received", revision: 3 });
    expect(mocks.notifications).toHaveBeenCalledWith(companyId, orderId);
  });

  it("reports a conflict when the owner edited or someone already confirmed", async () => {
    mocks.supabase.mockResolvedValueOnce([]);
    expect((await confirm()).status).toBe(409);
  });

  it("rejects a malformed order id before touching the database", async () => {
    expect((await confirm({ orderId: "1,id.neq.0" })).status).toBe(400);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });
});

describe("store order status", () => {
  it("labels every status in Korean and only lets new orders be confirmed", () => {
    expect(storeOrderStatusLabel("received")).toBe("확인됨");
    expect(storeOrderStatusLabel("unknown")).toBe("확인 필요");
    expect(canConfirmStoreOrder("submitted")).toBe(true);
    expect(canConfirmStoreOrder("received")).toBe(false);
  });

  it("uses the shared status meaning for every order state", () => {
    expect(STORE_ORDER_STATUSES.map(status => [status, storeOrderStatusBadgeTone(status)])).toEqual([
      ["submitted", "warning"], ["received", "active"], ["in_delivery", "active"], ["delivered", "success"], ["cancelled", "neutral"],
    ]);
    expect(storeOrderStatusBadgeTone("unknown")).toBe("warning");
  });
});

describe("CX-157b customer add lines API", () => {
  const productId = "00000000-0000-4000-8000-0000000000bb";
  const key = "00000000-0000-4000-8000-0000000000cc";
  const add = (body: Record<string, unknown> = {}) => POST(new NextRequest("http://localhost/api/orders", {
    method: "POST", body: JSON.stringify({ action: "add_lines", orderId, revision: 2, idempotencyKey: key, lines: [{ productId, quantity: 2 }], ...body }),
  }));
  beforeEach(() => vi.stubEnv("FEATURE_STORE_ONE_ORDER_PER_DAY_COMPANY_IDS", companyId));
  afterEach(() => vi.unstubAllEnvs());

  it("calls the DB function once with the key and actor, and passes the result through", async () => {
    mocks.supabase.mockResolvedValueOnce({ id: orderId, revision: 3, reopened: true });
    const response = await add();
    expect(response.status).toBe(200);
    expect((await response.json()).result).toMatchObject({ revision: 3, reopened: true });
    const [path, init] = mocks.supabase.mock.calls[0];
    expect(path).toBe("rpc/customer_add_store_order_lines_v1");
    expect(JSON.parse(init.body)).toMatchObject({ p_company: companyId, p_order: orderId, p_expected_revision: 2, p_idempotency_key: key, p_lines: [{ productId, quantity: 2 }] });
  });
  it("answers 503 (준비 중) instead of 500 when the DB function is not applied yet", async () => {
    mocks.supabase.mockRejectedValueOnce(new Error("PGRST202 Could not find the function public.customer_add_store_order_lines_v1 in the schema cache"));
    const response = await add();
    expect(response.status).toBe(503);
    expect((await response.json()).message).toContain("준비 중");
  });
  it("turns DB lock codes into plain Korean messages", async () => {
    mocks.supabase.mockRejectedValueOnce(new Error("order_locked_document_confirmed"));
    const response = await add();
    expect(response.status).toBe(409);
    expect((await response.json()).message).toMatch(/전표/);
  });
  it("rejects malformed lines before touching the database and stays off without the flag", async () => {
    expect((await add({ lines: [{ productId: "1,id.neq.0", quantity: 1 }] })).status).toBe(400);
    expect((await add({ lines: [{ productId, quantity: 0 }] })).status).toBe(400);
    expect((await add({ idempotencyKey: "x" })).status).toBe(400);
    expect(mocks.supabase).not.toHaveBeenCalled();
    vi.stubEnv("FEATURE_STORE_ONE_ORDER_PER_DAY_COMPANY_IDS", "another-company");
    expect((await add()).status).toBe(404);
  });
  it("needs the order-management role", async () => {
    mocks.manage.mockReturnValue(false);
    expect((await add()).status).toBe(403);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });
});

describe("N2 customer completes delivery API", () => {
  const key = "00000000-0000-4000-8000-0000000000dd";
  const done = (body: Record<string, unknown> = {}) => POST(new NextRequest("http://localhost/api/orders", {
    method: "POST", body: JSON.stringify({ action: "complete_delivery", orderId, revision: 2, idempotencyKey: key, reason: "전화 주문으로 직접 배송", completedAt: "2026-11-27T05:00:00+09:00", ...body }),
  }));
  beforeEach(() => { vi.stubEnv("FEATURE_STORE_ONE_ORDER_PER_DAY_COMPANY_IDS", companyId); mocks.manage.mockReturnValue(true); mocks.auth.mockResolvedValue(customer); mocks.supabase.mockReset(); });
  afterEach(() => vi.unstubAllEnvs());
  it("calls the DB function once with reason, time, key and actor", async () => {
    mocks.supabase.mockResolvedValueOnce({ id: orderId, status: "delivered", revision: 3 });
    const response = await done();
    expect(response.status).toBe(200);
    const [path, init] = mocks.supabase.mock.calls[0];
    expect(path).toBe("rpc/customer_complete_store_order_v1");
    expect(JSON.parse(init.body)).toMatchObject({ p_company: companyId, p_order: orderId, p_expected_revision: 2, p_reason: "전화 주문으로 직접 배송", p_idempotency_key: key, p_completed_at: "2026-11-26T20:00:00.000Z" });
  });
  it("rejects missing reason / bad time before the DB, 503 when the function is not applied, plain Korean for DB codes", async () => {
    expect((await done({ reason: " " })).status).toBe(400);
    expect((await done({ completedAt: "not-a-date" })).status).toBe(400);
    expect(mocks.supabase).not.toHaveBeenCalled();
    mocks.supabase.mockRejectedValueOnce(new Error("PGRST202 Could not find the function public.customer_complete_store_order_v1"));
    expect((await done()).status).toBe(503);
    mocks.supabase.mockRejectedValueOnce(new Error("order_complete_not_confirmed"));
    const response = await done();
    expect(response.status).toBe(409);
    expect((await response.json()).message).toContain("먼저");
  });
  it("needs the order-management role", async () => {
    mocks.manage.mockReturnValue(false);
    expect((await done()).status).toBe(403);
    expect(mocks.supabase).not.toHaveBeenCalled();
  });
});
