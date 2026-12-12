import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StoreOrderDetail } from "../components/orders/store-order-detail";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { issueDocumentShareToken } from "../lib/pricing/document-share-token";
import { issueStoreLinkToken } from "../lib/pricing/store-link-token";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({ db: vi.fn(), session: vi.fn(), active: vi.fn(), member: vi.fn(), allowed: vi.fn(), feature: vi.fn(), settlementAccount: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("../lib/auth", () => ({ getStoreSession: mocks.session, createOAuthState: async (value: string) => value,
  getCustomerSession: async () => null, getStoreMemberInvitationProof: async () => null,
  getStoreOwnerActivationProof: async () => null, storeMemberSessionEnabled: () => process.env.STORE_MEMBER_SESSION_ENABLED === "true" }));
vi.mock("@/lib/auth", () => ({ getStoreSession: mocks.session, createOAuthState: async (value: string) => value,
  getCustomerSession: async () => null, getStoreMemberInvitationProof: async () => null,
  getStoreOwnerActivationProof: async () => null, storeMemberSessionEnabled: () => process.env.STORE_MEMBER_SESSION_ENABLED === "true" }));
vi.mock("../lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("../lib/store/07-store-member-context", () => ({ getStoreMemberContext: mocks.member }));
vi.mock("../lib/store/08-store-cost-access", () => ({ hasActiveStoreMembership: mocks.active }));
vi.mock("../lib/store/07-store-member-feature", () => ({ isStoreMemberCompanyAllowlisted: mocks.allowed }));
vi.mock("@/lib/store/07-store-member-feature", () => ({ isStoreMemberCompanyAllowlisted: mocks.allowed }));
vi.mock("../lib/store/07-store-address-management", () => ({ isStoreAddressCompanyEnabled: () => true }));
vi.mock("../lib/store/07-store-settlement-account", () => ({ getStoreSettlementAccount: mocks.settlementAccount }));
vi.mock("../lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
import { hasAllowedStorePortalMembership, listStorePortalAccounts, listStorePortalOrders } from "../lib/store/07-store-portal";
import { GET as startKakao } from "../app/api/auth/kakao/start/route";

const companyId = "00000000-0000-4000-8000-000000000001";
const storeAccountId = "00000000-0000-4000-8000-000000000002";
const customerId = "00000000-0000-4000-8000-000000000003";
const linkId = "00000000-0000-4000-8000-000000000004";
const versionId = "00000000-0000-4000-8000-000000000005";
const nonce = "a".repeat(32);

beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("STORE_LINK_SECRET", "synthetic-store-link-secret-over-32-characters");
  mocks.session.mockResolvedValue({ authUserId: "verified-user" });
  mocks.active.mockResolvedValue(true); mocks.allowed.mockReturnValue(true); mocks.feature.mockImplementation((feature: string) => feature !== "STORE_RECEIVED_DOCUMENTS_HOME" && feature !== "STORE_RELATION_HOME");
  mocks.settlementAccount.mockResolvedValue(null);
  mocks.db.mockImplementation(async (path: string) => {
    if (path.startsWith("store_account_members?")) return [{ company_id: companyId, store_account_id: storeAccountId, role: "owner", store_accounts: { customer_id: customerId } }];
    if (path.startsWith("normalized_customers?")) return [{ customer_name: "합성 매장" }];
    if (path.startsWith("storefront_links?")) return [{ id: linkId, token_nonce: nonce,
      token_hash: issueStoreLinkToken(linkId, nonce).hash, document_version_id: versionId, expires_at: "2099-01-01", can_order: true }];
    if (path.startsWith("pricing_document_versions?")) return [{ id: versionId, content: { kind: "sheet", title: "합성 단가표", validUntil: "2099-01-01", showPrice: true } }];
    return [];
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("store portal", () => {
  it("requires the verified Kakao store session before querying memberships", async () => {
    mocks.session.mockResolvedValue(null);
    expect(await listStorePortalAccounts()).toBeNull();
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("shows only the signed member's active company and a matching issued link", async () => {
    const accounts = await listStorePortalAccounts();
    expect(accounts).toEqual([{ companyId, storeAccountId, customerName: "합성 매장", hasCostAccess: true,
      settlementAccount: undefined,
      canManageMembers: true, canManageAddress: true, documents: [{
      title: "합성 단가표", kind: "sheet", href: `/store#${issueStoreLinkToken(linkId, nonce).token}`,
      canOrder: true, validUntil: "2099-01-01" }] }]);
    expect(mocks.db.mock.calls[0][0]).toContain("auth_user_id=eq.verified-user");
    expect(mocks.db.mock.calls[1][0]).toContain(`company_id=eq.${companyId}`);
    expect(mocks.db.mock.calls[2][0]).toContain(`customer_id=eq.${customerId}`);
  });

  it("marks the account only when store connection management is enabled for its company (CX-144 U1)", async () => {
    expect((await listStorePortalAccounts())![0].connectionEnabled).toBeUndefined();
    vi.stubEnv("STORE_CONNECTION_MANAGEMENT_ENABLED", "true");
    expect((await listStorePortalAccounts())![0].connectionEnabled).toBe(true);
    mocks.allowed.mockReturnValue(false);
    expect(await listStorePortalAccounts()).toEqual([]);
  });

  it("omits disabled companies and links whose saved hash does not match", async () => {
    mocks.allowed.mockReturnValue(false);
    expect(await listStorePortalAccounts()).toEqual([]);
    expect(mocks.db).toHaveBeenCalledTimes(1);
    mocks.allowed.mockReturnValue(true); mocks.db.mockImplementation(async (path: string) => {
      if (path.startsWith("store_account_members?")) return [{ company_id: companyId, store_account_id: storeAccountId, role: "staff", store_accounts: { customer_id: customerId } }];
      if (path.startsWith("normalized_customers?")) return [{ customer_name: "합성 매장" }];
      if (path.startsWith("storefront_links?")) return [{ id: linkId, token_nonce: nonce, token_hash: "0".repeat(64), document_version_id: versionId, expires_at: "2099-01-01", can_order: true }];
      if (path.startsWith("pricing_document_versions?")) return [{ id: versionId, content: { kind: "sheet", title: "합성", validUntil: "2099-01-01" } }];
      return [];
    });
    expect((await listStorePortalAccounts())?.[0]).toMatchObject({ documents: [], canManageMembers: false, canManageAddress: false });
  });

  it("does not issue a generic store session to a member of a disabled company", async () => {
    mocks.allowed.mockReturnValue(false);
    mocks.db.mockResolvedValue([{ company_id: companyId }]);
    expect(await hasAllowedStorePortalMembership("verified-user")).toBe(false);
    mocks.allowed.mockReturnValue(true);
    expect(await hasAllowedStorePortalMembership("verified-user")).toBe(true);
  });

  it("starts a standalone store Kakao login only when enabled and keeps scoped login separate", async () => {
    const url = "https://maju.example.test/api/auth/kakao/start?storePortal=1";
    expect((await startKakao(new NextRequest(url))).status).toBe(404);
    vi.stubEnv("STORE_MEMBER_SESSION_ENABLED", "true");
    vi.stubEnv("KAKAO_CLIENT_ID", "synthetic-client");
    vi.stubEnv("KAKAO_REDIRECT_URI", "https://maju.example.test/api/auth/kakao/callback");
    const response = await startKakao(new NextRequest(url));
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).searchParams.get("state")).toBe("store-portal");
    expect((await startKakao(new NextRequest(`${url}&store=1`))).status).toBe(400);
  });
});

it("joins the authenticated store home to its consumed public signup source without issuing a store link",async()=>{
  vi.stubEnv("STORE_PORTAL_SOURCE_DOCUMENTS_ENABLED","true");vi.stubEnv("FEATURE_STORE_PORTAL_SOURCE_DOCUMENTS_COMPANY_IDS",companyId);
  vi.stubEnv("LEAD_DOCUMENT_LINK_SECRET","synthetic-document-secret-over-32-characters");
  const original=mocks.db.getMockImplementation()!;
  const documentId="00000000-0000-4000-8000-000000000006",shareId="00000000-0000-4000-8000-000000000007";
  mocks.db.mockImplementation(async(path:string)=>{
    if(path.startsWith("storefront_links?"))return [];
    if(path.startsWith("store_owner_activation_requests?")){
      expect(path).toContain(`company_id=eq.${companyId}&store_account_id=eq.${storeAccountId}&customer_id=eq.${customerId}`);
      return [{document_id:documentId,document_version_id:versionId,share_link_id:shareId}];
    }
    if(path.startsWith("pricing_document_share_links?"))return [{id:shareId,document_id:documentId,document_version_id:versionId,token_nonce:nonce,token_hash:issueDocumentShareToken(shareId,nonce).hash,expires_at:"2099-01-01",revoked_at:null}];
    if(path.startsWith("pricing_document_versions?"))return [{id:versionId,document_id:documentId,content:{kind:"sheet",title:"가입 문서",validUntil:"2099-01-01"}}];
    if(path.startsWith("pricing_documents?"))return [{id:documentId}];
    return original(path);
  });
  const account=(await listStorePortalAccounts())?.[0];
  expect(account?.documents).toEqual([{title:"가입 문서",kind:"sheet",href:`/pricing-document#${issueDocumentShareToken(shareId,nonce).token}`,canOrder:false,validUntil:"2099-01-01"}]);
  expect(mocks.db.mock.calls.every(([,init])=>init===undefined)).toBe(true);
  mocks.db.mockClear();mocks.active.mockResolvedValue(false);expect(await listStorePortalAccounts()).toEqual([]);expect(mocks.db).not.toHaveBeenCalled();
});

it("requires session membership and binds order history to the verified company, account and customer", async () => {
  const scope = { companyId, storeAccountId };
  mocks.member.mockResolvedValueOnce(null);
  expect(await listStorePortalOrders(scope)).toEqual([]);
  expect(mocks.db).not.toHaveBeenCalled();

  mocks.member.mockResolvedValueOnce(scope);
  mocks.db.mockResolvedValueOnce([{ customer_id: customerId }]).mockResolvedValueOnce([]);
  expect(await listStorePortalOrders(scope)).toEqual([]);
  expect(mocks.db.mock.calls[0][0]).toContain(`company_id=eq.${companyId}&id=eq.${storeAccountId}`);
  const query = mocks.db.mock.calls[1][0];
  expect(query).toContain(`company_id=eq.${companyId}&customer_id=eq.${customerId}`);
  expect(query).toContain(`or=(store_account_id.eq.${storeAccountId},store_account_id.is.null)`);
});

it("recognizes document members only within the verified issuing company", async () => {
  mocks.db.mockResolvedValue([{ company_id: companyId }]);
  expect(await hasAllowedStorePortalMembership("verified-user", companyId)).toBe(true);
  expect(await hasAllowedStorePortalMembership("verified-user", storeAccountId)).toBe(false);
  expect(mocks.db.mock.calls.at(-1)?.[0]).toContain(`company_id=eq.${storeAccountId}`);
});

describe("store item-added notice projection", () => {
  const scope = { companyId, storeAccountId };
  const orderId = "00000000-0000-4000-8000-000000000091";
  const occurredAt = "2026-12-03T01:00:00Z";
  let order: { id: string; store_account_id: string | null; revision: number | undefined; status: string };
  let events: Array<{ company_id: string; order_id: string; revision: number; kind: string; added: unknown; created_at: string }>;
  beforeEach(() => {
    vi.stubEnv("STORE_ORDER_HISTORY_V2_ENABLED", "true");
    vi.stubEnv("FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS", companyId);
    mocks.feature.mockReturnValue(false); // The ERP document flag must not suppress notices.
    mocks.member.mockImplementation(async requested => requested.companyId === companyId && requested.storeAccountId === storeAccountId ? scope : null);
    order = { id: orderId, store_account_id: storeAccountId, revision: 3, status: "submitted" };
    events = [{ company_id: companyId, order_id: orderId, revision: 3, kind: "customer_added", added: 1, created_at: occurredAt }];
    mocks.db.mockImplementation(async (path: string, init?: RequestInit) => {
      expect(init).toBeUndefined();
      expect(path).toContain(`company_id=eq.${companyId}`);
      if (path.startsWith("store_accounts?")) {
        expect(path).toContain(`id=eq.${storeAccountId}`);
        return [{ customer_id: customerId }];
      }
      if (path.startsWith("store_orders?")) {
        expect(path).toContain(`customer_id=eq.${customerId}`);
        expect(path).toContain(`or=(store_account_id.eq.${storeAccountId},store_account_id.is.null)`);
        return [order];
      }
      if (path.startsWith("store_order_change_events?")) {
        expect(path).toContain("kind=eq.customer_added&detail->>added=gt.0");
        expect(path).toContain(`or=(and(order_id.eq.${orderId},revision.eq.3))`);
        expect(path).toContain("select=company_id,order_id,revision,kind,added:detail->added,created_at");
        expect(path).not.toMatch(/actor|note|select=.*\bdetail,/);
        return events;
      }
      throw new Error("Unexpected notice read: " + path.split("?")[0]);
    });
  });
  it("projects only the current order's type and timestamp with ERP OFF", async () => {
    const [result] = await listStorePortalOrders(scope);
    expect(result).toEqual({ id: orderId, status: "submitted", changeNotice: { type: "item_added", occurredAt } });
    expect(result).not.toHaveProperty("revision");
    expect(result).not.toHaveProperty("store_account_id");
  });
  it.each([
    { company_id: "another-company" }, { order_id: "another-order" }, { revision: 2 },
    { added: 0 }, { added: -1 }, { added: "1" }, { created_at: "invalid" }, { kind: "driver_delivery_completed" },
  ])("omits unverified or increment-only events: %j", async mismatch => {
    events = [{ ...events[0], ...mismatch }];
    expect((await listStorePortalOrders(scope))[0]).not.toHaveProperty("changeNotice");
  });
  it.each(["flag", "allowlist"])("makes no event query when %s is OFF", async mode => {
    if (mode === "flag") vi.stubEnv("STORE_ORDER_HISTORY_V2_ENABLED", "false");
    else vi.stubEnv("FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS", "another-company");
    expect((await listStorePortalOrders(scope))[0]).not.toHaveProperty("changeNotice");
    expect(mocks.db.mock.calls.some(([path]) => path.startsWith("store_order_change_events?"))).toBe(false);
  });
  it.each(["another-store", null])("does not read notices for another or unbound account: %s", async account => {
    order.store_account_id = account;
    expect((await listStorePortalOrders(scope))[0]).not.toHaveProperty("changeNotice");
    expect(mocks.db.mock.calls.some(([path]) => path.startsWith("store_order_change_events?"))).toBe(false);
  });
  it("does not infer a missing current revision", async () => {
    order.revision = undefined;
    expect((await listStorePortalOrders(scope))[0]).not.toHaveProperty("changeNotice");
    expect(mocks.db.mock.calls.some(([path]) => path.startsWith("store_order_change_events?"))).toBe(false);
  });
  it.each([{ companyId: "another-company", storeAccountId }, { companyId, storeAccountId: "another-store" }])(
    "does not query without membership in the requested scope: %j", async requested => {
      expect(await listStorePortalOrders(requested)).toEqual([]);
      expect(mocks.db).not.toHaveBeenCalled();
    });
});

// T7 uses the real portal projection and delivery reader against synthetic Data API rows.
describe("T7 verified store delivery projection", () => {
  const scope = { companyId, storeAccountId };
  const orderId = "00000000-0000-4000-8000-000000000081";
  const completedAt = "2026-12-01T01:00:00Z";
  let completedRevision: number, eventCustomer: string, attachmentCustomer: string, eventTime: string;
  let currentRevision: number | undefined;
  let confirmedIds: string[], relations: boolean, status: string;
  beforeEach(() => {
    currentRevision = 3; completedRevision = 3; eventCustomer = customerId; attachmentCustomer = customerId;
    eventTime = completedAt; confirmedIds = [customerId]; relations = true; status = "delivered";
    vi.stubEnv("STORE_ORDER_HISTORY_V2_ENABLED", "true");
    vi.stubEnv("FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS", companyId);
    mocks.feature.mockReturnValue(false); // ERP documents OFF must not suppress delivery reads.
    mocks.member.mockImplementation(async requested => requested.companyId === companyId && requested.storeAccountId === storeAccountId ? scope : null);
    mocks.db.mockImplementation(async (path: string) => {
      expect(path).toContain(`company_id=eq.${companyId}`);
      if (path.startsWith("store_accounts?")) {
        expect(path).toContain(`id=eq.${storeAccountId}`);
        return [{ customer_id: customerId }];
      }
      if (path.startsWith("store_orders?")) {
        expect(path).toContain(`customer_id=eq.${customerId}`);
        expect(path).toContain(`or=(store_account_id.eq.${storeAccountId},store_account_id.is.null)`);
        return [{ id: orderId, revision: currentRevision, delivery_date: "2026-12-01", status, known_total: 1000,
          submitted_at: "2026-11-30T01:00:00Z", updated_at: "2099-12-31T01:00:00Z", has_market_price: false }];
      }
      if (path.startsWith("store_order_delivery_completion_orders_09?")) return relations ? [{ completed_revision: completedRevision, completion_event_id: "private-event", order_id: orderId }] : [];
      if (path.startsWith("store_order_delivery_completions_09?")) return [{ completed_at: eventTime, completion_event_id: "private-event", customer_id: eventCustomer, note_id: "private-note" }];
      if (path.startsWith("store_order_delivery_completion_attachments_09?")) return [{ attachment_id: "private-attachment", completion_event_id: "private-event", customer_id: attachmentCustomer }];
      if (path.startsWith("normalized_customers?")) return [{ id: customerId, delivery_vehicle: "1호차" }];
      if (path.startsWith("route_plan_confirmations?")) return [{ customer_ids: confirmedIds }];
      throw new Error("Unexpected T7 read: " + path.split("?")[0]);
    });
  });
  it("renders the same verified order completion and vehicle with ERP documents OFF, without internal IDs", async () => {
    const orders = await listStorePortalOrders(scope, true);
    expect(orders).toHaveLength(1);
    expect(orders[0].deliveryStatus).toEqual({ completedAt, confirmedVehicle: "1호차" });
    expect(orders[0]).not.toHaveProperty("revision");
    expect(JSON.stringify(orders)).not.toMatch(/private-event|private-note|private-attachment|completionEventId|orderRevision/);
    const html = renderToStaticMarkup(createElement(StoreOrderDetail, { ...scope, deliveryPhotosEnabled: false, order: orders[0] }));
    expect(html).toContain("배송 완료 시각"); expect(html).toContain("26. 12. 1."); expect(html).toContain("오전 10:00");
    expect(html).toContain("확정 호차"); expect(html).toContain("1호차"); expect(html).not.toContain("2099");
    expect(mocks.db.mock.calls.every(([, init]) => init === undefined)).toBe(true);
    expect(mocks.db.mock.calls.some(([path]) => path.startsWith("business_documents?"))).toBe(false);
  });
  it.each(["flag", "allowlist"])("does not read or expose completion data when %s is OFF", async mode => {
    if (mode === "flag") vi.stubEnv("STORE_ORDER_HISTORY_V2_ENABLED", "false");
    else vi.stubEnv("FEATURE_STORE_ORDER_HISTORY_V2_COMPANY_IDS", "different-company");
    const orders = await listStorePortalOrders(scope);
    expect(orders[0]).not.toHaveProperty("deliveryStatus"); expect(orders[0]).not.toHaveProperty("revision");
    expect(mocks.db.mock.calls.some(([path]) => path.startsWith("store_order_delivery_"))).toBe(false);
    expect(mocks.db.mock.calls.find(([path]) => path.startsWith("store_orders?"))![0]).not.toContain(",revision");
  });
  it.each([
    { companyId: "different-company", storeAccountId },
    { companyId, storeAccountId: "different-store" },
  ])("does not query another company/account without membership: %j", async requested => {
    expect(await listStorePortalOrders(requested)).toEqual([]);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("does not default a missing current revision", async () => {
    currentRevision = undefined;
    await expect(listStorePortalOrders(scope)).rejects.toThrow("delivery revision unavailable");
    expect(mocks.db.mock.calls.some(([path]) => path.startsWith("store_order_delivery_"))).toBe(false);
  });
  it("rejects a completion for a previous order revision", async () => {
    completedRevision = 2;
    await expect(listStorePortalOrders(scope)).rejects.toThrow("completion scope mismatch");
  });
  it.each(["event", "attachment"])("rejects another store's %s proof", async kind => {
    if (kind === "event") eventCustomer = "different-customer";
    else attachmentCustomer = "different-customer";
    await expect(listStorePortalOrders(scope)).rejects.toThrow(kind === "event" ? "completion scope mismatch" : "completion proof mismatch");
  });
  it("does not invent a confirmed vehicle from the current customer setting", async () => {
    confirmedIds = [];
    const orders = await listStorePortalOrders(scope);
    expect(orders[0].deliveryStatus).toEqual({ completedAt });
  });
  it("does not substitute updated_at when a completion is absent or the order is not delivered", async () => {
    relations = false;
    const orders = await listStorePortalOrders(scope);
    expect(orders[0]).not.toHaveProperty("deliveryStatus");
    const html = renderToStaticMarkup(createElement(StoreOrderDetail, { ...scope, deliveryPhotosEnabled: false, order: orders[0] }));
    expect(html).not.toContain("배송 완료 시각"); expect(html).not.toContain("확정 호차");
    mocks.db.mockClear(); status = "received"; relations = true;
    expect((await listStorePortalOrders(scope))[0]).not.toHaveProperty("deliveryStatus");
    expect(mocks.db.mock.calls.some(([path]) => path.startsWith("store_order_delivery_"))).toBe(false);
  });
  it("rejects an invalid completion time instead of showing an inferred date", async () => {
    eventTime = "invalid";
    await expect(listStorePortalOrders(scope)).rejects.toThrow("completion scope mismatch");
  });
});
