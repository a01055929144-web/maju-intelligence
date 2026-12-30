import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
const m = vi.hoisted(() => ({ access: vi.fn(), session: vi.fn(), feature: vi.fn(), request: vi.fn(), send: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getCustomerSession: m.session }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: m.feature }));
vi.mock("@/lib/store", () => ({ supabaseRequest: m.request }));
vi.mock("@/lib/store/07-staff-access", () => ({ getStaffAccessState: m.access }));
vi.mock("web-push", () => ({ sendNotification: m.send }));
import { GET, POST, DELETE } from "../app/api/customer/order-push/route";
import { orderPushEnabled, validPushEndpoint } from "../lib/order-push";
import { dispatchOrderPush } from "../lib/order-push-sender";
import { dispatchConfiguredOrderPush } from "../lib/order-push-cron";

const company = "00000000-0000-4000-8000-000000000001", user = "20000000-0000-4000-8000-000000000001";
const staff = { companyId: company, userId: user, companyMemberId: "active-member" };
const subscription = { endpoint: "https://fcm.googleapis.com/synthetic-device", keys: { p256dh: Buffer.concat([Buffer.from([4]), Buffer.alloc(64)]).toString("base64url"), auth: Buffer.alloc(16).toString("base64url") } };
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
beforeEach(() => {
  vi.resetAllMocks(); m.session.mockResolvedValue({ ...staff, workspaceRole: "owner" });
  m.access.mockResolvedValue({ active: true, rolePermissionGroup: "owner", rolePermissions: ["orders_fulfillment", "cost_prices"] });
  m.feature.mockReturnValue(true); m.request.mockResolvedValue([]); m.send.mockResolvedValue({});
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", company);
  vi.stubEnv("ORDER_PUSH_VAPID_PUBLIC_KEY", "synthetic-public"); vi.stubEnv("ORDER_PUSH_VAPID_PRIVATE_KEY", "synthetic-private"); vi.stubEnv("ORDER_PUSH_VAPID_SUBJECT", "mailto:synthetic@example.test");
});
const req = (body: unknown, origin = "https://synthetic.test") => new NextRequest("https://synthetic.test/api/customer/order-push", { method: "POST", headers: { Origin: origin }, body: JSON.stringify(body) });

it("uses the named send function exported by the installed web-push package", async () => {
  const provider = await vi.importActual<typeof import("web-push")>("web-push");
  expect(provider.sendNotification).toBeTypeOf("function");
});

it("defaults OFF, checks real employee role and origin, and rejects arbitrary outbound hosts", async () => {
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", ""); expect(orderPushEnabled(company)).toBe(false);
  expect((await GET(new NextRequest("https://synthetic.test/api/customer/order-push"))).status).toBe(404); expect(m.request).not.toHaveBeenCalled();
  vi.stubEnv("FEATURE_ORDER_WEB_PUSH_COMPANY_IDS", company);
  m.session.mockResolvedValueOnce(null); expect((await GET(new NextRequest("https://synthetic.test/api/customer/order-push"))).status).toBe(401);
  m.session.mockResolvedValueOnce({ companyId: company, userId: user, workspaceRole: "driver" }); expect((await GET(new NextRequest("https://synthetic.test/api/customer/order-push"))).status).toBe(403);
  expect((await POST(req(subscription,"https://foreign.test"))).status).toBe(403);
  for (const endpoint of ["https://127.0.0.1/push", "http://fcm.googleapis.com/push", "https://fcm.googleapis.com.attacker.test/push", "https://user@fcm.googleapis.com/push"])
    expect(validPushEndpoint(endpoint)).toBe(false);
  expect((await POST(req({ ...subscription, endpoint: "https://127.0.0.1/push" }))).status).toBe(400);
});
it("lets active staff enroll without order access and rejects a disabled membership at write time", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  m.session.mockResolvedValue({ ...staff, workspaceRole: "driver", rolePermissionGroup: "delivery", rolePermissions: ["delivery_app"] });
  expect((await GET(new NextRequest("https://synthetic.test/api/customer/order-push"))).status).toBe(200);
  m.request.mockImplementation(async (path: string) => path.startsWith("company_members?") ? [{ role: "driver" }] : []);
  expect((await POST(req(subscription))).status).toBe(200);

  m.request.mockResolvedValue([]);
  expect((await POST(req(subscription))).status).toBe(403);
});
it("ignores caller company/user fields, never returns subscription keys, and refuses another account's endpoint", async () => {
  m.request.mockImplementation(async (path: string) => path.startsWith("company_members?") ? [{ role: "owner" }] : []);
  const response = await POST(req({ ...subscription, companyId: "other", userId: "other" }));
  expect(await response.json()).toEqual({ enabled: true });
  const writes = m.request.mock.calls.filter(([, options]) => options?.method);
  expect(writes).toHaveLength(1);
  expect(JSON.parse(writes[0][1].body)).toMatchObject({ company_id: company, user_id: user });
  m.request.mockImplementation(async (path: string) => path.startsWith("company_members?") ? [{ role: "owner" }] : [{ id: "foreign", company_id: "other", user_id: "other" }]);
  expect((await POST(req(subscription))).status).toBe(409);
  await DELETE(req(subscription));
  expect(m.request.mock.calls.at(-1)?.[0]).toContain(`company_id=eq.${company}&user_id=eq.${user}&endpoint_hash=eq.`);
});
function mockQueuedDelivery() {
  m.request.mockImplementation(async (path: string) => {
    if (path.startsWith("rpc/")) return [{ id: "job", company_id: company, subscription_id: "sub", order_id: "order", revision: 3, kind: "reopened" }];
    if (path.startsWith("order_push_subscriptions?select")) return [{ id: "sub", user_id: user, ...subscription.keys, endpoint: subscription.endpoint, enabled: true }];
    if (path.startsWith("company_members?")) return [{ role: "owner", app_users: { status: "active" } }];
    if (path.startsWith("store_orders?")) return [{ id: "order", status: "submitted", delivery_date: "2099-01-01", known_total: 1000, delivery_customer_name_snapshot: "합성 매장" }];
    if (path.startsWith("store_order_lines?")) return [{ id: "line" }];
    return [];
  });
}

it("sends scoped new/reopened deliveries and never writes order data", async () => {
  mockQueuedDelivery();
  expect(await dispatchOrderPush(company)).toEqual({ sent: 1, failed: 0 });
  expect(m.request.mock.calls[0][0]).toContain(`order_push_subscriptions?company_id=eq.${company}&expires_at=lt.`);
  expect(m.request.mock.calls[0][1]).toEqual({ method: "DELETE" });
  expect(JSON.parse(m.send.mock.calls[0][1])).toMatchObject({ title: "MAJU 주문 재확인", body: "합성 매장 · 2099-01-01 · 1품목 · 1,000원" });
  for (const [path, options] of m.request.mock.calls) if (options?.method && !path.startsWith("rpc/")) expect(path).toMatch(/^order_push_/);
});

it.each([401, 403, 410, 429])("logs provider HTTP %i safely and drops only rejected subscriptions", async statusCode => {
  mockQueuedDelivery();
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  m.send.mockRejectedValueOnce({
    name: "WebPushError", statusCode, endpoint: subscription.endpoint, body: "합성 매장 secret", privateKey: "synthetic-private",
  });

  expect(await dispatchOrderPush(company)).toEqual({ sent: 0, failed: statusCode === 410 ? 0 : 1 });
  expect(info.mock.calls).toEqual([["order_push_failed", { stage: "send", statusCode, errorName: "WebPushError" }]]);
  const erase = [`order_push_subscriptions?company_id=eq.${company}&id=eq.sub`, { method: "DELETE" }];
  if (statusCode === 429) expect(m.request.mock.calls).not.toContainEqual(erase);
  else expect(m.request.mock.calls).toContainEqual(erase);
});

it("logs only the failed access stage when an internal request rejects", async () => {
  mockQueuedDelivery();
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  m.access.mockRejectedValueOnce(new Error("do not log subscription data"));
  expect(await dispatchOrderPush(company)).toEqual({ sent: 0, failed: 1 });
  expect(info.mock.calls).toEqual([["order_push_failed", { stage: "access" }]]);
  expect(m.send).not.toHaveBeenCalled();
});

it("does not expose arbitrary error names or non-numeric HTTP codes", async () => {
  mockQueuedDelivery();
  const info = vi.spyOn(console, "info").mockImplementation(() => {});
  m.send.mockRejectedValueOnce({ name: subscription.endpoint, statusCode: "403" });
  expect(await dispatchOrderPush(company)).toEqual({ sent: 0, failed: 1 });
  expect(info.mock.calls).toEqual([["order_push_failed", { stage: "send", statusCode: undefined, errorName: "Error" }]]);
  expect(m.request.mock.calls).not.toContainEqual([`order_push_subscriptions?company_id=eq.${company}&id=eq.sub`, { method: "DELETE" }]);
});

it("sends an amount-free order push to staff without the money permission", async () => {
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  m.access.mockResolvedValue({ active: true, rolePermissionGroup: "delivery", rolePermissions: ["orders_fulfillment"] });
  m.request.mockImplementation(async (path: string) => {
    if (path.startsWith("rpc/")) return [{ id: "job", company_id: company, subscription_id: "sub", order_id: "order", revision: 1, kind: "created" }];
    if (path.startsWith("order_push_subscriptions?select")) return [{ id: "sub", user_id: user, ...subscription.keys, endpoint: subscription.endpoint, enabled: true }];
    if (path.startsWith("company_members?")) return [{ role: "driver", app_users: { status: "active" } }];
    if (path.startsWith("store_orders?")) return [{ id: "order", status: "submitted", delivery_date: "2099-01-01", known_total: 1000, delivery_customer_name_snapshot: "합성 매장", has_market_price: true }];
    if (path.startsWith("store_order_lines?")) return [{ id: "line" }];
    return [];
  });

  expect(await dispatchOrderPush(company)).toEqual({ sent: 1, failed: 0 });
  const payload = JSON.parse(m.send.mock.calls[0][1]);
  expect(payload.body).toBe("합성 매장 · 2099-01-01 · 1품목 · 금액 비공개");
  expect(payload.body).not.toContain("1,000원");
  expect(payload.url).toBe("/orders?orderId=order");

  m.send.mockClear();
  m.access.mockResolvedValue({ active: true, rolePermissionGroup: "sales", rolePermissions: ["cost_prices"] });
  expect(await dispatchOrderPush(company)).toEqual({ sent: 1, failed: 0 });
  expect(JSON.parse(m.send.mock.calls[0][1])).toEqual({ title: "MAJU 새 주문", body: "새 주문 알림이 있습니다.", url: "/orders", tag: "maju-new-order" });

  m.send.mockClear();
  m.access.mockResolvedValue({ active: false, rolePermissionGroup: "sales", rolePermissions: ["cost_prices"] });
  expect(await dispatchOrderPush(company)).toEqual({ sent: 0, failed: 0 });
  expect(m.send).not.toHaveBeenCalled();
  expect(m.request.mock.calls).toContainEqual([`order_push_subscriptions?company_id=eq.${company}&id=eq.sub`, { method: "DELETE" }]);
});

function mockCutoff(overrides = {}) {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2099-01-01T17:00:00+09:00"));
  mockQueuedDelivery();
  vi.stubEnv("ORDER_FULFILLMENT","true");
  vi.stubEnv("ORDER_FULFILLMENT_COMPANY_IDS",company);
  vi.stubEnv("ORDER_CUTOFF_PUSH_COMPANY_ID",company);
  const existing = m.request.getMockImplementation()!;
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  m.request.mockImplementation(async (path: string, options?: unknown) => {
    if (path.startsWith("store_order_settings?")) return [{ cutoff_days_before: 1, cutoff_time: "17:00:00" }];
    if (path.startsWith("company_profiles?")) return [{ delivery_weekdays: [0,1,2,3,4,5,6] }];
    if (path === "rpc/claim_order_cutoff_push_v1") return [{
      id: "summary", company_id: company, user_id: user, subscription_id: "sub", attempts: 1,
      cutoff_day: today, delivery_date: "2099-01-02", received_count: 2, ...overrides,
    }];
    return existing(path, options);
  });
}

it("claims the summary only with explicit rollout and never reads individual amounts or lines", async () => {
  mockCutoff();
  vi.stubEnv("ORDER_CUTOFF_PUSH_COMPANY_ID", "other");
  expect(await dispatchOrderPush(company, true)).toEqual({ sent: 0, failed: 0 });
  expect(m.request).not.toHaveBeenCalled();
  vi.stubEnv("ORDER_CUTOFF_PUSH_COMPANY_ID", company);
  vi.stubEnv("ORDER_FULFILLMENT", "false");
  expect(await dispatchOrderPush(company, true)).toEqual({ sent: 0, failed: 0 });
  expect(m.request).not.toHaveBeenCalled();
  vi.stubEnv("ORDER_FULFILLMENT", "true");
  expect(await dispatchOrderPush(company, true)).toEqual({ sent: 1, failed: 0 });
  expect(m.request.mock.calls[2][1].body).toBe(JSON.stringify({p_company: company,p_delivery:"2099-01-02"}));
  expect(JSON.parse(m.send.mock.calls[0][1])).toEqual({
    title: "오늘 출고 준비 2건", body: "2099-01-02 배송 · 출고 준비에서 확인하세요.",
    tag: `fulfillment-${company}-2099-01-02`, url: "/orders/fulfillment?deliveryDate=2099-01-02", companyId: company,
  });
  expect(m.request.mock.calls.some(([p]) => /^(store_orders|store_order_lines|order_push_deliveries)/.test(p))).toBe(false);
  expect(m.request.mock.calls.at(-1)[0]).toContain(`order_cutoff_deliveries?company_id=eq.${company}&id=eq.summary&attempts=eq.1`);
});

it.each([{received_count: 0}, {received_count: 1001}, {cutoff_day: "2000-01-01"}, {user_id: "other"}, {company_id: "other"}])(
  "withholds an invalid or stale summary %o", async job => {
    mockCutoff(job);
    await dispatchOrderPush(company, true);
    expect(m.send).not.toHaveBeenCalled();
  });

it("skips summaries for active employees without fulfillment access, retaining their subscription", async () => {
  mockCutoff();
  vi.stubEnv("ROLE_PERMISSIONS_ENABLED", "true");
  m.access.mockResolvedValue({active: true, rolePermissionGroup: "sales", rolePermissions: ["cost_prices"]});
  await dispatchOrderPush(company, true);
  expect(m.send).not.toHaveBeenCalled();
  expect(m.request.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(false);
});

it("keeps transient summary failures pending and rejects clicks after a company change", async () => {
  mockCutoff();
  m.send.mockRejectedValueOnce({statusCode:429});
  expect(await dispatchOrderPush(company, true)).toEqual({sent:0,failed:1});
  expect(m.request.mock.calls.some(([, options]) => options?.method === "PATCH")).toBe(false);
  const check = (id:string) => GET(new NextRequest("https://synthetic.test/api/customer/order-push", {headers:{"X-Fulfillment-Company":id}}));
  expect((await check(company)).status).toBe(204);
  expect((await check("other")).status).toBe(403);
});

it("does not claim before the company cutoff or re-open a previous Korean day", async () => {
  mockCutoff();
  for (const now of ["2099-01-01T16:59:59+09:00","2099-01-02T00:00:00+09:00"]) {
    vi.mocked(Date.now).mockReturnValue(Date.parse(now));
    await dispatchOrderPush(company,true);
  }
  expect(m.request.mock.calls.some(([p]) => p.startsWith("rpc/"))).toBe(false);
  expect(m.send).not.toHaveBeenCalled();
});

it.each([
  'Supabase request failed: 404 {"code":"PGRST202","message":"Could not find the function public.claim_order_cutoff_push_v1(p_company,p_delivery) in the schema cache"}',
  'Supabase request failed: 404 {"code":"42883","message":"function public.claim_order_cutoff_push_v1(uuid, date) does not exist"}',
])("keeps regular scheduled orders intact without the pilot RPC (%#)", async reason => {
  mockCutoff();
  const normal = m.request.getMockImplementation()!;
  const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
  m.request.mockImplementation(async (path: string, options?: unknown) => {
    if (path === "rpc/claim_order_cutoff_push_v1") throw new Error(reason);
    return normal(path, options);
  });
  expect(await dispatchConfiguredOrderPush()).toEqual({ enabled: true, sent: 1, failed: 0 });
  expect(m.request.mock.calls.filter(([p]) => p === "rpc/claim_order_cutoff_push_v1")).toHaveLength(1);
  expect(m.request.mock.calls.some(([p]) => p.startsWith("order_cutoff_deliveries"))).toBe(false);
  expect(m.send).toHaveBeenCalledOnce();
  expect(JSON.parse(m.send.mock.calls[0][1]).url).toBe("/orders?orderId=order");
  expect(info).not.toHaveBeenCalled();
});

it.each(["permission denied", "42883 function another_dependency() does not exist", "503 service unavailable"])(
  "preserves a real summary queue failure (%#)", async reason => {
    mockCutoff();
    const normal = m.request.getMockImplementation()!;
    m.request.mockImplementation(async (path: string, options?: unknown) => {
      if (path === "rpc/claim_order_cutoff_push_v1") throw new Error(reason);
      return normal(path, options);
    });
    await expect(dispatchOrderPush(company, true)).rejects.toThrow(reason);
    expect(m.send).not.toHaveBeenCalled();
  },
);
