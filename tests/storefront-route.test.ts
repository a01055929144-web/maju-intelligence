import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/pricing/store-order-delivery-feature", () => import("../lib/pricing/store-order-delivery-feature"));
vi.mock("@/lib/pricing/store-order-delivery-producer", () => import("../lib/pricing/store-order-delivery-producer"));
const eligibility = vi.hoisted(() => vi.fn());
const deliveryInfo = vi.hoisted(() => vi.fn());
vi.mock("../lib/pricing/store-delivery-eligibility", () => ({ getStoreDeliveryEligibility: eligibility, storeAddressVerificationEnabled: () => mocks.addressVerification }));
const mocks = vi.hoisted(() => ({ read: vi.fn(), member: vi.fn(), orderContext: vi.fn(), details: vi.fn(), db: vi.fn(), enabled: true, memberEnabled: true, memberCompany: true, addressVerification: true }));
vi.mock("@/lib/store/07-store-portal", () => ({ listStorePortalOrders: mocks.details }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreOrderMemberContext: mocks.orderContext }));
vi.mock("@/lib/pricing/store-order-member", () => ({ getStoreOrderActor: mocks.member }));
vi.mock("@/lib/auth", () => ({ storeMemberSessionEnabled: () => mocks.memberEnabled }));
vi.mock("@/lib/store/07-store-member-feature", () => ({ isStoreMemberCompanyAllowlisted: () => mocks.memberCompany }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/pricing/store-delivery-info-read", () => ({ readCustomerDeliveryInfo: deliveryInfo }));
vi.mock("@/lib/pricing/storefront", () => ({ readStorefront: mocks.read }));
vi.mock("@/lib/pricing/feature", () => ({
  priceSheetsEnabled: () => mocks.enabled,
}));
vi.mock("@/lib/pricing/store-order-feature", () => ({
  storeOrderingEnabled: () => mocks.enabled,
}));
vi.mock("@/lib/pricing/store-link-token", () => ({
  verifyStoreLinkToken: () => ({ hash: "a".repeat(64) }),
}));
vi.mock(
  "@/domains/pricing/document",
  () => import("../domains/pricing/document"),
);
vi.mock(
  "@/lib/pricing/storefront-public",
  () => import("../lib/pricing/storefront-public"),
);
import { PATCH, POST, PUT } from "../app/api/storefront/route";

it("reads order detail through the existing verified member scope without any write", async () => {
  const companyId = "00000000-0000-4000-8000-000000000001", account = "30000000-0000-4000-8000-000000000001";
  const id = "70000000-0000-4000-8000-000000000001";
  vi.stubEnv("STORE_ORDER_DETAIL_ENABLED", "true"); vi.stubEnv("STORE_ORDER_DETAIL_COMPANY_IDS", companyId);
  mocks.read.mockResolvedValue({ companyId, customerId: "verified-customer", priceAvailable: true });
  mocks.orderContext.mockResolvedValue({ companyId, customerId: "verified-customer", storeAccountId: account, role: "staff", status: "active" });
  const order = { id, status: "in_delivery", known_total: 7777, lines: [], document: { id: "document", totalAmount: 1501 } };
  mocks.details.mockResolvedValue([order]);
  const response = await POST(new NextRequest("https://store.example.test/api/storefront", { method: "POST", headers: { origin: "https://store.example.test" },
    body: JSON.stringify({ token: "signed", orderDetailId: id, companyId: "forged", storeAccountId: "forged", knownTotal: 1 }) }));
  expect(response.status).toBe(200); expect(await response.json()).toEqual({ orderDetail: order });
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(mocks.details).toHaveBeenCalledExactlyOnceWith({ companyId, storeAccountId: account }, true);
  expect(mocks.db).not.toHaveBeenCalled();
});

it("keeps order detail readable while removing only store-facing amounts", async () => {
  const companyId = "00000000-0000-4000-8000-000000000001", account = "30000000-0000-4000-8000-000000000001";
  const id = "70000000-0000-4000-8000-000000000001";
  vi.stubEnv("STORE_ORDER_DETAIL_ENABLED", "true"); vi.stubEnv("STORE_ORDER_DETAIL_COMPANY_IDS", companyId);
  vi.stubEnv("CATALOG_PRICE_VISIBILITY_ENABLED", "true"); vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", companyId);
  mocks.read.mockResolvedValue({ companyId, customerId: "verified-customer", priceAvailable: true });
  mocks.orderContext.mockResolvedValue({ companyId, customerId: "verified-customer", storeAccountId: account, role: "staff", status: "active" });
  mocks.db.mockImplementation(async (path: string) => path === "rpc/catalog_price_visible_v1" ? false : []);
  mocks.details.mockResolvedValue([{ id, status: "in_delivery", delivery_date: "2099-01-05", known_total: 7777,
    lines: [{ id: "line", product_name: "합성 품목", specification: "1kg", sales_unit: "봉", quantity: 2, unit_price: 1200, total_amount: 2400 }],
    document: { id: "document", revision: 1, documentNumber: "합성-1", totalAmount: 2400,
      lines: [{ id: "document-line", name: "합성 품목", unit: "봉", quantity: 2, unitPrice: 1200, lineAmount: 2400 }] } }]);
  const result = await (await POST(new NextRequest("https://store.example.test/api/storefront", { method: "POST", headers: { origin: "https://store.example.test" },
    body: JSON.stringify({ token: "signed", orderDetailId: id }) }))).json();
  expect(result.orderDetail).toMatchObject({ id, delivery_date: "2099-01-05", known_total: null,
    lines: [{ product_name: "합성 품목", quantity: 2, unit_price: null, total_amount: null }],
    document: { documentNumber: "합성-1", totalAmount: null, lines: [{ name: "합성 품목", quantity: 2, unitPrice: null, lineAmount: null }] } });
  expect(JSON.stringify(result)).not.toMatch(/7777|2400|1200/);
});

it.each(["off", "other-company", "expired", "guest", "wrong-store", "inactive", "missing-order", "read-error"])("fails closed for order detail: %s", async mode => {
  const companyId = "00000000-0000-4000-8000-000000000001", account = "30000000-0000-4000-8000-000000000001";
  vi.stubEnv("STORE_ORDER_DETAIL_ENABLED", mode === "off" ? "false" : "true");
  vi.stubEnv("STORE_ORDER_DETAIL_COMPANY_IDS", mode === "other-company" ? "other" : companyId);
  mocks.db.mockResolvedValue([]);
  mocks.read.mockResolvedValue({ companyId, customerId: "verified-customer", priceAvailable: mode !== "expired" });
  mocks.orderContext.mockResolvedValue(mode === "guest" ? null : { companyId, customerId: mode === "wrong-store" ? "other" : "verified-customer",
    storeAccountId: account, role: "staff", status: mode === "inactive" ? "inactive" : "active" });
  if (mode === "read-error") mocks.details.mockRejectedValue(new Error("DB read unavailable")); else mocks.details.mockResolvedValue([]);
  const response = await POST(new NextRequest("https://store.example.test/api/storefront", { method: "POST", headers: { origin: "https://store.example.test" },
    body: JSON.stringify({ token: "signed", orderDetailId: "70000000-0000-4000-8000-000000000001", companyId, storeAccountId: account }) }));
  expect(response.status).toBe(mode === "read-error" ? 500 : ["guest", "wrong-store", "inactive"].includes(mode) ? 403 : 404);
  if (!["missing-order", "read-error"].includes(mode)) expect(mocks.details).not.toHaveBeenCalled();
  expect(mocks.db.mock.calls.every(([, init]) => init === undefined)).toBe(true);
});

it("rejects malformed detail IDs before reading the signed link", async () => {
  const response = await POST(new NextRequest("https://store.example.test/api/storefront", { method: "POST", headers: { origin: "https://store.example.test" },
    body: JSON.stringify({ token: "signed", orderDetailId: "forged-filter" }) }));
  expect(response.status).toBe(400); expect(mocks.read).not.toHaveBeenCalled(); expect(mocks.details).not.toHaveBeenCalled();
});

it("enables cutoff guidance only for the verified token company, never a caller-supplied company", async () => {
  vi.stubEnv("STORE_ORDER_CUTOFF_GUIDANCE_ENABLED", "true");
  vi.stubEnv("STORE_ORDER_CUTOFF_GUIDANCE_COMPANY_IDS", "verified-company");
  mocks.memberEnabled = false; mocks.db.mockResolvedValue([]);
  const read = async (companyId: string) => {
    mocks.read.mockResolvedValue({ companyId, customerId: "customer", priceAvailable: false, lines: [], policy: { weekdays: [], holidays: [] } });
    return (await POST(new NextRequest("https://store.example.test/api/storefront", { method: "POST", headers: { origin: "https://store.example.test" },
      body: JSON.stringify({ token: "signed", companyId: "verified-company", orderCutoffGuidance: true }) }))).json();
  };
  expect((await read("other-company")).orderCutoffGuidance).toBeUndefined();
  expect((await read("verified-company")).orderCutoffGuidance.serverNow).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  vi.stubEnv("STORE_ORDER_CUTOFF_GUIDANCE_ENABLED", "false");
  expect((await read("verified-company")).orderCutoffGuidance).toBeUndefined();
});
it("enables the quantity stepper only for the verified token company", async () => {
  vi.stubEnv("FEATURE_ORDER_QUANTITY_STEPPER_COMPANY_IDS", "verified-company");
  mocks.memberEnabled = false; mocks.db.mockResolvedValue([]);
  const read = async (companyId: string) => {
    mocks.read.mockResolvedValue({ companyId, customerId: "customer", priceAvailable: false, lines: [], policy: { weekdays: [], holidays: [] } });
    return (await POST(new NextRequest("https://store.example.test/api/storefront", { method: "POST", headers: { origin: "https://store.example.test" },
      body: JSON.stringify({ token: "signed", companyId: "verified-company", quantityStepperEnabled: true }) }))).json();
  };
  expect((await read("other-company")).quantityStepperEnabled).toBeUndefined();
  expect((await read("verified-company")).quantityStepperEnabled).toBe(true);
  vi.stubEnv("FEATURE_ORDER_QUANTITY_STEPPER_COMPANY_IDS", "");
  expect((await read("verified-company")).quantityStepperEnabled).toBeUndefined();
});
afterEach(() => vi.unstubAllEnvs());
it("reads adjusted promotion stock only for the verified token company and document promotions", async () => {
  const companyId = "00000000-0000-4000-8000-000000000001", promo = "70000000-0000-4000-8000-000000000001";
  vi.stubEnv("STORE_PROMOTION_AVAILABILITY_ENABLED", "true");
  vi.stubEnv("STORE_PROMOTION_AVAILABILITY_COMPANY_IDS", companyId);
  mocks.memberEnabled = false;
  mocks.db.mockImplementation(async (path: string) => path === "rpc/promotion_remaining_v1"
    ? [{ promotion_id: promo, stock: 10, reserved_quantity: 3.125, remaining_quantity: 6.875, per_store_limit: 4 }] : []);
  const read = async (verifiedCompany: string, visible = true) => {
    mocks.read.mockResolvedValue({ companyId: verifiedCompany, customerId: "customer", priceAvailable: visible, canOrder: true,
      lines: [{ promotionId: promo }], policy: { weekdays: [], holidays: [] } });
    return (await POST(new NextRequest("https://store.example.test/api/storefront", { method: "POST", headers: { origin: "https://store.example.test" },
      body: JSON.stringify({ token: "signed", companyId, promotionIds: ["forged"], promotionAvailability: { remaining: 999 } }) }))).json();
  };
  expect((await read("other-company")).promotionAvailability).toBeUndefined();
  expect((await read(companyId, false)).promotionAvailability).toBeUndefined();
  expect(mocks.db.mock.calls.some(([path]) => path === "rpc/promotion_remaining_v1")).toBe(false);
  const result = await read(companyId);
  expect(result.promotionAvailability).toEqual({ [promo]: { state: "known", remaining: 6.875, storeLimit: 4 } });
  const call = mocks.db.mock.calls.find(([path]) => path === "rpc/promotion_remaining_v1")!;
  expect(JSON.parse(call[1].body)).toEqual({ p_company: companyId, p_promotion_ids: [promo] });
  expect(JSON.stringify(result.promotionAvailability)).not.toMatch(/reserved_quantity|stock/);
  vi.stubEnv("STORE_PROMOTION_AVAILABILITY_ENABLED", "false");
  expect((await read(companyId)).promotionAvailability).toBeUndefined();
});
const productId = "10000000-0000-4000-8000-000000000001";
const body = {
  token: "signed-link",
  deliveryDate: "2099-01-01",
  memo: "",
  lines: [{ productId, quantity: 1 }],
  idempotencyKey: "20000000-0000-4000-8000-000000000001",
};
function request(overrides = {}, origin = "https://store.example.test") {
  return new NextRequest("https://store.example.test/api/storefront", {
    method: "PUT",
    headers: { origin },
    body: JSON.stringify({ ...body, ...overrides }),
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  eligibility.mockResolvedValue({eligible:true,reason:"eligible",territoryId:"10000000-0000-4000-8000-000000000001",weekdays:[0,1,2,3,4,5,6],baseAddress:"합성",addressDetail:"주소"});
  deliveryInfo.mockResolvedValue({ missing: [] });
  mocks.addressVerification = true;
  mocks.enabled = true;
  mocks.memberEnabled = true;
  mocks.memberCompany = true;
  mocks.member.mockResolvedValue(null);
  mocks.orderContext.mockResolvedValue(null);
});
it("rejects date-free pending orders even if the cancelled flag is ON", async () => {
  vi.stubEnv("STORE_ORDER_PENDING_DELIVERY_ENABLED","true");
  expect((await PUT(request({deliveryDate:null,pendingDelivery:true}))).status).toBe(400);
  expect(mocks.read).not.toHaveBeenCalled();expect(mocks.db).not.toHaveBeenCalled();
});
it.each(["outside_area","address_unknown","territory_unconfigured","ambiguous_area","weekdays_unconfigured"])("rechecks %s immediately before submission", async reason => {
  mocks.read.mockResolvedValue({companyId:"verified-company",customerId:"verified-customer",canOrder:true});
  mocks.member.mockResolvedValue({storeAccountId:"verified-store",memberId:"verified-member",authUserId:"verified-user"});
  eligibility.mockResolvedValue({eligible:false,reason,weekdays:[]});
  expect((await PUT(request({addressSelected:true,address:"forged",territoryId:"forged",deliverySnapshot:{deliveryAddressSnapshot:"forged"}}))).status).toBe(422);
  expect(eligibility).toHaveBeenCalledExactlyOnceWith("verified-company","verified-customer");expect(mocks.db).not.toHaveBeenCalled();
});
it("U7: 적치 위치·배송 연락처가 빠진 매장은 서버가 422로 막고 주문 함수를 부르지 않는다", async () => {
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer", canOrder: true });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  deliveryInfo.mockResolvedValue({ missing: [{ key: "accessNote", label: "적치 위치" }, { key: "deliveryContactPhone", label: "배송 연락처" }] });
  const response = await PUT(request());
  expect(response.status).toBe(422);
  const result = await response.json();
  expect(result.code).toBe("delivery_info_missing");
  expect(result.message).toContain("적치 위치");
  expect(result.message).toContain("배송 연락처");
  expect(deliveryInfo).toHaveBeenCalledWith("verified-company", "verified-customer");
  expect(mocks.db).not.toHaveBeenCalled();
});
it("keeps order submission dormant before any link or DB read", async () => {
  mocks.enabled = false;
  expect((await PUT(request())).status).toBe(404);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.db).not.toHaveBeenCalled();
});
it("rejects signed links whose company is no longer eligible before order RPC", async () => {
  mocks.read.mockResolvedValue(null);
  expect((await PUT(request({ companyId: "caller-company" }))).status).toBe(
    404,
  );
  expect(mocks.read).toHaveBeenCalledWith(body.token, body.deliveryDate);
  expect(mocks.db).not.toHaveBeenCalled();
});
it("accepts three-decimal quantities without floating point multiplication rejecting them", async () => {
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer" });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  mocks.db.mockResolvedValue({ id: "saved" });
  expect((await PUT(request({ lines: [{ productId, quantity: 1.001 }] }))).status).toBe(200);
  expect(JSON.parse(mocks.db.mock.calls[0][1].body).p_lines).toEqual([{ productId, quantity: 1.001 }]);
});
it("rejects quantities beyond three decimal places before order RPC", async () => {
  expect((await PUT(request({ lines: [{ productId, quantity: 1.0001 }] }))).status).toBe(400);
  expect(mocks.db).not.toHaveBeenCalled();
});
it("takes order scope and prices only from the verified token RPC", async () => {
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer" });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  mocks.db.mockResolvedValue({ id: "saved" });
  expect(
    (await PUT(request({ companyId: "forged-company", knownTotal: 1,
      lines: [{ productId, quantity: 1, unitPrice: 1, taxType: "exempt", companyId: "forged-company", cost: 7 }] }))).status,
  ).toBe(200);
  const payload = JSON.parse(mocks.db.mock.calls[0][1].body);
  expect(mocks.db.mock.calls[0][0]).toBe("rpc/place_store_member_order");
  expect(payload.p_token_hash).toBe("a".repeat(64));
  expect(mocks.member).toHaveBeenCalledWith({ companyId: "verified-company", customerId: "verified-customer" });
  expect(payload.p_store_account_id).toBe("verified-store");
  expect(payload.p_member_id).toBe("verified-member");
  expect(payload.p_auth_user_id).toBe("verified-user");
  expect(payload).not.toHaveProperty("companyId");
  expect(payload).not.toHaveProperty("knownTotal");
  expect(payload.p_lines).toEqual([{ productId, quantity: 1 }]);
});
it("keeps the existing token order RPC for companies without member ordering", async () => {
  mocks.memberCompany = false;
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer" });
  mocks.db.mockResolvedValue({ id: "saved" });
  expect((await PUT(request({ memberOrdering: true, memberId: "forged", authUserId: "forged" }))).status).toBe(200);
  expect(mocks.member).not.toHaveBeenCalled();
  expect(mocks.db.mock.calls[0][0]).toBe("rpc/place_store_order");
  const payload = JSON.parse(mocks.db.mock.calls[0][1].body);
  expect(payload).not.toHaveProperty("p_member_id");
  expect(payload).not.toHaveProperty("p_auth_user_id");
  expect(payload).not.toHaveProperty("p_store_account_id");
});
it("keeps the existing token order RPC while the member session flag is off", async () => {
  mocks.memberEnabled = false;
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer" });
  mocks.db.mockResolvedValue({ id: "saved" });
  expect((await PUT(request())).status).toBe(200);
  expect(mocks.member).not.toHaveBeenCalled();
  expect(mocks.db.mock.calls[0][0]).toBe("rpc/place_store_order");
});
it("rejects a public token alone and ignores caller-supplied member scope before writing", async () => {
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer" });
  const response = await PUT(request({ companyId: "forged", customerId: "forged", storeAccountId: "forged", memberId: "forged" }));
  expect(response.status).toBe(403);
  expect(mocks.member).toHaveBeenCalledWith({ companyId: "verified-company", customerId: "verified-customer" });
  expect(mocks.db).not.toHaveBeenCalled();
});
it("keeps server-priced order placement available when the verified member catalog hides displayed prices", async () => {
  vi.stubEnv("CATALOG_PRICE_VISIBILITY_ENABLED", "true");
  vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", "verified-company");
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer" });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  mocks.db.mockImplementation(async (path: string) => path === "rpc/catalog_price_visible_v1" ? false : path.startsWith("rpc/place_store_") ? { id: "saved" } : []);
  const response = await PUT(request());
  expect(response.status).toBe(200);
  expect(mocks.db.mock.calls.some(([path]) => String(path).startsWith("rpc/place_store_"))).toBe(true);
});
it("reports a membership revocation that races with the order transaction", async () => {
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer" });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  mocks.db.mockRejectedValue(new Error("Store member unavailable"));
  const response = await PUT(request());
  expect(response.status).toBe(403);
  expect((await response.json()).message).toContain("다시 로그인");
  expect(mocks.db).toHaveBeenCalledTimes(1);
  expect(mocks.db.mock.calls[0][0]).toBe("rpc/place_store_member_order");
});
it("never falls back to token-only ordering when the member RPC is unavailable", async () => {
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer" });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  mocks.db.mockRejectedValue(new Error("RPC unavailable"));
  expect((await PUT(request())).status).toBe(409);
  expect(mocks.db).toHaveBeenCalledTimes(1);
  expect(mocks.db.mock.calls[0][0]).toBe("rpc/place_store_member_order");
});
it("rejects cross-origin writes before resolving a link", async () => {
  expect((await PUT(request({}, "https://other.example.test"))).status).toBe(
    403,
  );
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.db).not.toHaveBeenCalled();
});

it("returns the 02 delivery DTO from the existing PUT while retaining the result object", async () => {
  vi.stubEnv("STORE_ORDER_DELIVERY_SNAPSHOT_ENABLED", "true");
  vi.stubEnv("STORE_ORDER_DELIVERY_COMPANY_IDS", "verified-company");
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer", linkId: "verified-link",
    customerName: "합성 매장", deliveryAddress: "합성 주소" });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  const saved = { id: productId, revision: 1, knownTotal: 1200, marketPricePending: false };
  mocks.db.mockResolvedValueOnce([]).mockResolvedValueOnce(saved);
  const response = await PUT(request({ companyId: "forged", customerId: "forged", deliverySnapshot: {deliveryCustomerNameSnapshot:"forged",deliveryAddressSnapshot:"forged outside address"} }));
  expect(await response.json()).toEqual({ result: saved, delivery: {
    companyId: "verified-company", customerId: "verified-customer", orderId: productId, orderRevision: 1,
    deliveryDate: body.deliveryDate, destination: { customerName: "합성 매장", address: "합성 주소" },
  } });
  expect(mocks.db.mock.calls[1][0]).toBe("rpc/place_store_order_with_delivery_snapshot_09");
  expect(JSON.parse(mocks.db.mock.calls[1][1].body).p_member_id).toBe("verified-member");
  expect(JSON.parse(mocks.db.mock.calls[1][1].body).p_snapshot.deliveryAddressSnapshot).toBe("합성 주소");
});

const viewScope = { companyId: "00000000-0000-4000-8000-000000000001", customerId: "20000000-0000-4000-8000-000000000001" };
const viewMember = { ...viewScope, status: "active", role: "owner", storeAccountId: "30000000-0000-4000-8000-000000000001", memberId: "40000000-0000-4000-8000-000000000001", authUserId: "50000000-0000-4000-8000-000000000001" };
async function view(store = { ...viewScope, priceAvailable: false, lines: [], policy: { weekdays: [], holidays: [] } }, resetDb = true) {
  mocks.read.mockResolvedValue(store);
  if (resetDb) mocks.db.mockResolvedValue([]);
  return POST(new NextRequest("https://store.example.test/api/storefront", {
    method: "POST", headers: { origin: "https://store.example.test" },
    body: JSON.stringify({ token: "signed", companyId: "forged", customerId: "forged", role: "owner" }),
  }));
}
it("enables the shared mobile shell only for a verified member in an allowed company", async () => {
  vi.stubEnv("FEATURE_MOBILE_SHELL_V2_COMPANY_IDS", viewScope.companyId);
  mocks.orderContext.mockResolvedValue(viewMember);
  expect((await (await view()).json()).mobileShellV2).toBe(true);
  vi.stubEnv("FEATURE_MOBILE_SHELL_V2_COMPANY_IDS", "other-company");
  expect((await (await view()).json()).mobileShellV2).toBeUndefined();
  mocks.orderContext.mockResolvedValue(null);
  vi.stubEnv("FEATURE_MOBILE_SHELL_V2_COMPANY_IDS", viewScope.companyId);
  expect((await (await view()).json()).mobileShellV2).toBeUndefined();
});
it.each(["owner", "manager"])("returns a verified same-store management link only for %s", async role => {
  mocks.orderContext.mockResolvedValue({ ...viewMember, role });
  const response = await view();
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.memberManagement).toEqual({ href: `/store/members?companyId=${viewScope.companyId}&storeAccountId=${viewMember.storeAccountId}` });
  expect(mocks.orderContext).toHaveBeenCalledExactlyOnceWith(viewScope);
  expect(JSON.stringify(result)).not.toMatch(/authUserId|memberId|p_auth_user_id/);
});
it.each([null, { ...viewMember, role: "staff" }, { ...viewMember, companyId: "other" }, { ...viewMember, customerId: "other" }, { ...viewMember, status: "removed" }])("withholds management entry for unauthorized context %#", async context => {
  mocks.orderContext.mockResolvedValue(context);
  const response = await view();
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.memberManagement).toEqual({ message: expect.stringContaining("점주·관리자로 로그인") });
  expect(result.memberManagement).not.toHaveProperty("href");
});
it.each(["memberEnabled", "memberCompany"] as const)("leaves management dormant with no auth lookup when %s is OFF", async flag => {
  mocks[flag] = false;
  const response = await view();
  expect(response.status).toBe(200);
  expect((await response.json()).memberManagement).toBeUndefined();
  expect(mocks.orderContext).not.toHaveBeenCalled();
});
it("keeps public viewing readable and withholds the entry on a membership lookup failure", async () => {
  mocks.orderContext.mockRejectedValue(new Error("private lookup failure"));
  const response = await view();
  expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.memberManagement).toEqual({ message: expect.stringContaining("다시 확인") });
  expect(result.store).not.toHaveProperty("deliveryAddress");
});

it("returns the delivery address only to a verified active member of the same store", async () => {
  const store = { ...viewScope, deliveryAddress: "합성 상세 배송지", priceAvailable: false, lines: [], policy: { weekdays: [], holidays: [] } };
  mocks.orderContext.mockResolvedValue(null);
  expect((await (await view(store)).json()).store).not.toHaveProperty("deliveryAddress");
  mocks.orderContext.mockResolvedValue(viewMember);
  expect((await (await view(store)).json()).store.deliveryAddress).toBe("합성 상세 배송지");
});

it("hides catalog prices for the server-verified store token even without a member session", async () => {
  vi.stubEnv("CATALOG_PRICE_VISIBILITY_ENABLED", "true");
  vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", viewScope.companyId);
  mocks.orderContext.mockResolvedValue(null);
  mocks.db.mockImplementation(async (path: string) => path === "rpc/catalog_price_visible_v1" ? false
    : path.startsWith("store_orders?") ? [{ id: "order", delivery_date: "2099-01-01", status: "submitted", known_total: 1200, has_market_price: false, submitted_at: "2026-12-01T00:00:00Z", revision: 1, request_memo: "" }]
    : path.startsWith("store_order_lines?") ? [{ order_id: "order", product_id: "60000000-0000-4000-8000-000000000001", promotion_id: null, product_name: "합성 품목", specification: "1kg", sales_unit: "봉", quantity: 1, unit_price: 1200, tax_type: "exempt", supply_amount: 1200, tax_amount: 0, total_amount: 1200 }]
    : []);
  const store = { ...viewScope, source: "document", version: 7, priceAvailable: true, canOrder: true, lines: [{
    productId: "60000000-0000-4000-8000-000000000001", promotionId: null, key: "product:", name: "합성 품목", category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "", taxType: "exempt",
    unitPrice: 1200, previousUnitPrice: 1000, priceEffectiveDate: "2026-12-01", priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: 1100, recentDispatchDate: "2026-12-01",
  }], policy: { weekdays: [], holidays: [] } };
  const result = await (await view(store, false)).json();
  expect(result.catalogPriceVisible).toBe(false);
  expect(result.store).toMatchObject({ source: "document", version: 7, canOrder: true });
  expect(result.store.canOrder).toBe(true);
  expect(result.store.lines[0]).toMatchObject({ unitPrice: null, recentDispatchPrice: null });
  expect(result.store.lines[0]).not.toHaveProperty("previousUnitPrice");
  expect(result.store.lines[0]).not.toHaveProperty("priceEffectiveDate");
  expect(result.orders[0]).toMatchObject({ knownTotal: null, lines: [{ product_name: "합성 품목", quantity: 1, unit_price: null, total_amount: null }] });
  expect(JSON.stringify(result.orders[0])).not.toMatch(/1200/);
  expect(mocks.db).toHaveBeenCalledWith("rpc/catalog_price_visible_v1", expect.objectContaining({ method: "POST" }));
  expect(JSON.parse(mocks.db.mock.calls.find(([path]) => path === "rpc/catalog_price_visible_v1")![1].body)).toEqual({ p_company: viewScope.companyId, p_customer: viewScope.customerId });
});

it("keeps the existing price response and skips the visibility RPC for an OFF company", async () => {
  vi.stubEnv("CATALOG_PRICE_VISIBILITY_ENABLED", "true");
  vi.stubEnv("FEATURE_CATALOG_PRICE_VISIBILITY_COMPANY_IDS", "other-company");
  const store = { ...viewScope, priceAvailable: true, canOrder: true, lines: [{
    productId: "60000000-0000-4000-8000-000000000001", promotionId: null, key: "product:", name: "합성 품목", category: "농산", brand: "", spec: "1kg", unit: "봉", badge: "", taxType: "exempt",
    unitPrice: 1200, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null,
  }], policy: { weekdays: [], holidays: [] } };
  mocks.orderContext.mockResolvedValue(viewMember);
  const result = await (await view(store)).json();
  expect(result.catalogPriceVisible).toBeUndefined();
  expect(result.store.lines[0].unitPrice).toBe(1200);
  expect(mocks.db.mock.calls.some(([path]) => path === "rpc/catalog_price_visible_v1")).toBe(false);
});

async function historyRead() {
  mocks.read.mockResolvedValue({ ...viewScope, priceAvailable: true, lines: [], policy: { weekdays: [], holidays: [] } });
  return POST(new NextRequest("https://store.example.test/api/storefront", { method: "POST", headers: { origin: "https://store.example.test" }, body: JSON.stringify({ token: "signed", companyId: "forged", storeAccountId: "forged", memberId: "forged" }) }));
}
it.each(["owner", "manager", "staff"])("shows stored authors only to a verified same-store %s", async role => {
  mocks.orderContext.mockResolvedValue({ ...viewMember, role });
  mocks.db.mockImplementation(async (path: string) => {
    if (path.startsWith("store_orders?")) return [
      { id: "order", store_account_id: viewMember.storeAccountId, ordered_by_member_id: viewMember.memberId },
      { id: "legacy", store_account_id: null, ordered_by_member_id: null },
      { id: "other", store_account_id: "other-store", ordered_by_member_id: viewMember.authUserId },
      { id: "missing", store_account_id: viewMember.storeAccountId, ordered_by_member_id: viewScope.customerId },
    ];
    if (path.startsWith("store_account_members?")) return [{ id: viewMember.memberId, role: "owner", app_users: { name: "합성 원작성자" } }];
    return [];
  });
  const response = await historyRead(); expect(response.status).toBe(200);
  const result = await response.json();
  expect(result.orders.map((order: { authorLabel: string }) => order.authorLabel)).toEqual(["합성 원작성자 · 점주", "기존 링크 주문", "작성자 확인 필요", "작성자 확인 필요"]);
  expect(result.memberLogin).toBeUndefined();
  const query = mocks.db.mock.calls.find(([path]) => path.startsWith("store_account_members?"))![0];
  expect(query).toContain(`company_id=eq.${viewScope.companyId}`); expect(query).toContain(`store_account_id=eq.${viewMember.storeAccountId}`);
  expect(query).not.toContain(viewMember.authUserId);
  expect(JSON.stringify(result)).not.toMatch(/ordered_by_member_id|store_account_id|authUserId|memberId/);
});
it("offers only a server-resolved login scope to an anonymous bearer and never reads author names", async () => {
  mocks.orderContext.mockResolvedValue(null);
  mocks.db.mockImplementation(async (path: string) => path.startsWith("store_accounts?") ? [{ id: viewMember.storeAccountId }] : path.startsWith("store_orders?") ? [{ id: "order", ordered_by_member_id: viewMember.memberId }] : []);
  const response = await historyRead(); const result = await response.json();
  expect(result.memberLogin).toEqual({ enabled: true, companyId: viewScope.companyId, storeAccountId: viewMember.storeAccountId });
  expect(result.orders[0]).not.toHaveProperty("authorLabel");
  expect(mocks.db.mock.calls.some(([path]) => path.startsWith("store_account_members?"))).toBe(false);
  expect(mocks.db.mock.calls.find(([path]) => path.startsWith("store_accounts?"))![0]).toContain(`customer_id=eq.${viewScope.customerId}`);
});
it.each(["memberEnabled", "memberCompany"] as const)("adds no member login or history name lookup with %s OFF", async flag => {
  mocks[flag] = false; mocks.db.mockResolvedValue([]);
  const result = await (await historyRead()).json(); expect(result.memberLogin).toBeUndefined();
  expect(mocks.orderContext).not.toHaveBeenCalled();
  expect(mocks.db.mock.calls.some(([path]) => /^(store_accounts|store_account_members)\?/.test(path))).toBe(false);
  expect(mocks.db.mock.calls.find(([path]) => path.startsWith("store_orders?"))![0]).not.toContain("ordered_by_member_id");
});

it("keeps the original RPC and skips the new address checker while OFF",async()=>{
  mocks.addressVerification=false;mocks.memberCompany=false;
  mocks.read.mockResolvedValue({companyId:"verified-company",customerId:"verified-customer"});
  mocks.db.mockResolvedValue({id:"saved"});
  expect((await PUT(request())).status).toBe(200);
  expect(eligibility).not.toHaveBeenCalled();expect(mocks.db.mock.calls[0][0]).toBe("rpc/place_store_order");
});

it.each([1, 2])("saves order revision %i without ERP writes even for an enabled company", async revision => {
  vi.stubEnv("ERP_ORDER_DOCUMENTS", "true");
  vi.stubEnv("ERP_ORDER_DOCUMENTS_COMPANY_IDS", "verified-company");
  vi.stubEnv("FEATURE_ORDER_RECEIPT_DRAFT_COMPANY_IDS", "verified-company");
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer", canOrder: true });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  const id = "30000000-0000-4000-8000-000000000001";
  mocks.db.mockResolvedValueOnce({ id, revision });
  const update = revision > 1 ? { orderId: id, expectedRevision: 1 } : {};
  const response = await PUT(request(update));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ result: { id, revision } });
  expect(mocks.db.mock.calls.map(([path]) => path)).toEqual(["rpc/place_store_member_order"]);
});

it("preserves legacy document sync on save when CX-62 is off", async () => {
  vi.stubEnv("ERP_ORDER_DOCUMENTS", "true");
  vi.stubEnv("ERP_ORDER_DOCUMENTS_COMPANY_IDS", "verified-company");
  vi.stubEnv("FEATURE_ORDER_RECEIPT_DRAFT_COMPANY_IDS", "");
  mocks.read.mockResolvedValue({ companyId: "verified-company", customerId: "verified-customer", canOrder: true });
  mocks.member.mockResolvedValue({ storeAccountId: "verified-store", memberId: "verified-member", authUserId: "verified-user" });
  const id = "30000000-0000-4000-8000-000000000001";
  mocks.db.mockResolvedValueOnce({ id, revision: 1 }).mockResolvedValueOnce(null);
  const response = await PUT(request());
  expect(await response.json()).toEqual({ result: { id, revision: 1 }, orderDocumentStatus: "confirmed" });
  expect(mocks.db.mock.calls.map(([path]) => path)).toEqual(["rpc/place_store_member_order", "rpc/confirm_order_sale_document"]);
});

it("S4: 매장이 ★을 끄면 즐겨찾기 순서·기본 수량도 비운다, 켤 때는 건드리지 않는다", async () => {
  const productId = "00000000-0000-4000-8000-000000000101";
  mocks.read.mockResolvedValue({ companyId: "00000000-0000-4000-8000-000000000001", customerId: "00000000-0000-4000-8000-000000000011", lines: [{ productId }] });
  mocks.db.mockResolvedValue(undefined);
  const patch = (isFavorite: boolean) => PATCH(new NextRequest("https://store.example.test/api/storefront", {
    method: "PATCH", headers: { origin: "https://store.example.test", host: "store.example.test" },
    body: JSON.stringify({ token: "signed", productId, isFavorite, isHidden: false, willNotOrder: false }),
  }));
  mocks.db.mockClear();
  expect((await patch(false)).status).toBe(200);
  const off = JSON.parse(String(mocks.db.mock.calls.at(-1)?.[1]?.body));
  expect(off).toMatchObject({ is_favorite: false, sort_order: null, default_quantity: null });
  expect((await patch(true)).status).toBe(200);
  const on = JSON.parse(String(mocks.db.mock.calls.at(-1)?.[1]?.body));
  expect(on.is_favorite).toBe(true);
  expect("sort_order" in on || "default_quantity" in on).toBe(false);
});

it("12/20: '전체 상품' 링크는 store.lines가 비어도 회사의 판매 중 상품이면 ★을 저장한다", async () => {
  const productId = "00000000-0000-4000-8000-000000000102";
  mocks.read.mockResolvedValue({ companyId: "00000000-0000-4000-8000-000000000001", customerId: "00000000-0000-4000-8000-000000000011", source: "catalog", lines: [] });
  const patch = () => PATCH(new NextRequest("https://store.example.test/api/storefront", {
    method: "PATCH", headers: { origin: "https://store.example.test", host: "store.example.test" },
    body: JSON.stringify({ token: "signed", productId, isFavorite: true, isHidden: false, willNotOrder: false }),
  }));
  mocks.db.mockReset();
  mocks.db.mockResolvedValueOnce([{ id: productId }]).mockResolvedValue(undefined);
  expect((await patch()).status).toBe(200);
  expect(String(mocks.db.mock.calls[0]?.[0])).toContain("product_catalog?select=id&company_id=eq.00000000-0000-4000-8000-000000000001");
  expect(String(mocks.db.mock.calls[0]?.[0])).toContain("is_active=is.true");
  // 다른 회사·판매 중지 상품은 거절, 안내 문구는 '매장 링크'가 아니라 품목
  mocks.db.mockReset();
  mocks.db.mockResolvedValueOnce([]);
  const refused = await patch();
  expect(refused.status).toBe(404);
  expect((await refused.json()).message).toContain("품목");
  // 문서 링크는 예전처럼 문서 품목만
  mocks.read.mockResolvedValue({ companyId: "00000000-0000-4000-8000-000000000001", customerId: "00000000-0000-4000-8000-000000000011", source: "document", lines: [] });
  mocks.db.mockReset();
  expect((await patch()).status).toBe(404);
  expect(mocks.db).not.toHaveBeenCalled();
});
