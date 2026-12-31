import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { createHash } from "crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { NextRequest } from "next/server";
import { publicDocumentLinkExpiry, documentLinkLastDay } from "../domains/pricing/document-share";
import { lineFromCatalog, type DocumentContent } from "../domains/pricing/document";
import { pricingDocuments } from "../application/pricing/documents";
const mocks = vi.hoisted(() => ({ db: vi.fn(), auth: vi.fn(), capability: vi.fn(), onboarding: vi.fn(), connection: vi.fn() }));
vi.mock("../lib/store", () => ({ supabaseRequest: mocks.db, getSupabaseConfig: vi.fn(), isProductionStoreConfigured: () => true }));
vi.mock("../lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.capability, getCustomerOperationalName: (session: { name?: string } | undefined) => session?.name }));
vi.mock("../lib/store/07-store-owner-provisioning", () => ({ createPublicStoreOwnerOnboardingIntent: mocks.onboarding }));
vi.mock("../lib/pricing/public-document-order-connection", () => ({ connectPublicDocumentOrder: mocks.connection }));
import { POST as orderIntentPost } from "../app/api/pricing-documents/order-intent/route";
import { pricingDocumentsRepository } from "../lib/pricing/documents-repository";
import { POST as publicPost } from "../app/api/pricing-documents/public/route";
import { PUT as saveSalesKitPut } from "../app/api/sales-kit/route";
import { POST as privatePost } from "../app/api/pricing-documents/route";
import { generateMetadata as previewMetadata } from "../app/q/[previewId]/page";
import { GET as shortLinkGet } from "../app/s/[code]/route";
import { getPublicDocumentOrderContext, readDocumentSharePreview, resolveDocumentShortLink } from "../lib/pricing/document-share";
import { issueDocumentShareToken, verifyDocumentShareToken } from "../lib/pricing/document-share-token";
import { issueStoreLinkToken } from "../lib/pricing/store-link-token";
import { publicDocumentOrderGuidanceEnabled } from "../lib/pricing/public-document-order-feature";

const company = "00000000-0000-4000-8000-000000000001", other = "00000000-0000-4000-8000-000000000002";
const doc = "10000000-0000-4000-8000-000000000001", version = "20000000-0000-4000-8000-000000000001";
const lead = "30000000-0000-4000-8000-000000000001", key = "40000000-0000-4000-8000-000000000001";
const actor = createHash("sha256").update(`${company}:customer:synthetic@example.test`).digest("hex");
const scope = { companyId: company, actor, manager: false, sharingEnabled: true };
const service = pricingDocuments(pricingDocumentsRepository);
const prepare = { action: "prepare-share", documentId: doc, documentVersionId: version, leadId: lead, idempotencyKey: key };
type Row = Record<string, string | number | null>;
let links: Row[], sends: Row[], actions: Row[], content: DocumentContent, owner: string, merged: boolean, archived: boolean;
let failInsert: boolean, failBinding: boolean, limit: string, stock: number;
let inquiryBody: string | null, inquiryFailure: boolean, orderFooterFailure: boolean;
let publishedNumber = 2;
let linkedContent: DocumentContent | null = null;
const linkedVersionId = "a0000000-0000-4000-8000-000000000001";
const seen: string[] = [];

beforeEach(() => {
  vi.stubEnv("DOCUMENT_SHARE_BRANDING_COMPANY_IDS", "");
  vi.clearAllMocks(); links = []; sends = []; actions = []; seen.length = 0; owner = actor; merged = archived = failInsert = failBinding = false; limit = "allowed"; stock = 2;
  inquiryBody = null; inquiryFailure = false; orderFooterFailure = false; publishedNumber = 2; linkedContent = null;
  mocks.capability.mockReturnValue(false);
  mocks.connection.mockResolvedValue(null);
  vi.stubEnv("STORE_PUBLIC_OWNER_ONBOARDING_ENABLED", "true"); vi.stubEnv("FEATURE_STORE_PUBLIC_OWNER_ONBOARDING_COMPANY_IDS", company);
  vi.stubEnv("STORE_MEMBER_SESSION_ENABLED", "true"); vi.stubEnv("FEATURE_STORE_MEMBER_SESSION_COMPANY_IDS", company);
  vi.stubEnv("STORE_OWNER_ONBOARDING_SECRET", "synthetic-onboarding-secret-32-bytes-long");
  vi.stubEnv("STORE_ORDERING_ENABLED", "true"); vi.stubEnv("STORE_PUBLIC_BASE_URL", "https://fixture.test"); vi.stubEnv("FEATURE_STORE_ORDERING_COMPANY_IDS", company);
  vi.stubEnv("LEAD_DOCUMENT_SHARING_ENABLED", "true"); vi.stubEnv("LEAD_DOCUMENT_SHARING_COMPANY_IDS", company);
  vi.stubEnv("PRICE_SHEETS_ENABLED", "true"); vi.stubEnv("FEATURE_PRICING_COMPANY_IDS", company);
  vi.stubEnv("LEAD_DOCUMENT_LINK_SECRET", "synthetic-test-key-for-lead-document-only-32");
  vi.stubEnv("STORE_LINK_SECRET", "synthetic-test-key-for-store-document-only-32");
  content = { kind: "quote", title: "합성 견적", companyName: "합성 회사", contact: "PRIVATE-CONTACT-CANARY", recipient: "PRIVATE-LEAD-CANARY", footer: "PRIVATE-FOOTER-CANARY",
    validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
    display: { columns: 1, promoLayout: "table", info: [{ key: "private", label: "secret", value: "PRIVATE-INFO-CANARY", place: "header" }], productWidth: 65, priceIncludesTax: true },
    lines: [lineFromCatalog({ id: "50000000-0000-4000-8000-000000000001", name: "합성 품목", displayName: "합성 품목", brand: "공개 브랜드", spec: "18L", unit: "통", price: 1000, taxType: "taxable", cost: 777777 })] };
  mocks.auth.mockResolvedValue({ ok: true, companyId: company, customerSession: { workspaceRole: "sales", name: "합성 세션 담당", email: "synthetic@example.test" } });
  mocks.db.mockImplementation(async (url: string, init?: RequestInit) => {
    seen.push(url);
    const u = new URL(url, "https://fixture.test/"), table = u.pathname.slice(1), p = u.searchParams;
    if (table === "rpc/resolve_pricing_document_link_head_v1") return linkedContent ? linkedVersionId : null;
    if (table === "store_order_settings") {
      expect(p.get("company_id")).toBe(`eq.${company}`);
      expect(init?.method || "GET").toBe("GET");
      if (orderFooterFailure) throw new Error("PRIVATE-POLICY-ERROR");
      return [{ cutoff_days_before: 1, cutoff_time: "23:59:00" }];
    }
    if (table === "rpc/pricing_s2_public_request_guard") {
      const b = JSON.parse(String(init?.body));
      expect(b.p_requester_hash).toMatch(/^[a-f0-9]{64}$/); expect(Object.keys(b.p_payload)).toEqual(["shareLinkId"]);
      expect(b.p_limit).toBe(b.p_route_key === "lead-document-prepare-v1" ? 10 : 20);
      expect(JSON.stringify(b)).not.toContain("synthetic-test-key");
      return limit;
    }
    if (table === "rpc/record_pricing_lead_share_delivery") {
      const b = JSON.parse(String(init?.body));
      const l = links.find(r => r.id === b.p_share_link_id && r.company_id === b.p_company_id)!;
      let saved = sends.find(r => r.company_id === b.p_company_id && r.idempotency_key === b.p_idempotency_key);
      if (saved && (saved.template_id !== b.p_template_id || saved.channel !== b.p_channel || saved.sent_by_key !== b.p_actor)) throw new Error("share_delivery_conflict");
      if (!saved) {
        saved = { id: "60000000-0000-4000-8000-000000000001", company_id: b.p_company_id, document_id: b.p_document_id,
          document_version_id: b.p_document_version_id, lead_id: b.p_lead_id, customer_id: null, template_id: b.p_template_id,
          channel: b.p_channel, idempotency_key: b.p_idempotency_key, sent_by_key: b.p_actor };
        sends.push(saved);
      }
      if (!actions.some(a => a.id === saved!.id)) actions.push({ id: saved.id, company_id: b.p_company_id, lead_id: b.p_lead_id, actor_name: b.p_actor_name });
      l.send_id = saved.id;
      if (failBinding) { failBinding = false; throw new Error("synthetic atomic commit response lost"); }
      return { sendId: saved.id, leadActionId: saved.id, documentId: saved.document_id, documentVersionId: saved.document_version_id };
    }
    const matches = (r: Row) => (!p.has("or") || p.get("or")!.slice(1, -1).split(",").some(part => part === `preview_id.eq.${r.preview_id}` || part === `id.eq.${r.id}`)) && Array.from(p.entries()).every(([k, v]) => !v.startsWith("eq.") || r[k] === v.slice(3)) &&
      Array.from(p.entries()).every(([k, v]) => v !== "is.null" || r[k] == null);
    if (table === "pricing_document_share_links" || table === "pricing_document_sends") {
      const rows = table.endsWith("share_links") ? links : sends;
      if (init?.method === "POST") {
        const b = JSON.parse(String(init.body)) as Row;
        expect(p.get("on_conflict")).toBe("company_id,idempotency_key");
        expect(init.headers).toEqual({ Prefer: "resolution=ignore-duplicates,return=minimal" });
        if (!rows.some(r => r.company_id === b.company_id && r.idempotency_key === b.idempotency_key)) rows.push({
          id: "60000000-0000-4000-8000-000000000001", created_at: new Date().toISOString(), expires_at: b.lead_id === null ? publicDocumentLinkExpiry(content.validUntil) : "2099-01-01T00:00:00Z", revoked_at: null, send_id: null, ...b,
        });
        if (failInsert) { failInsert = false; throw new Error("synthetic lost commit response"); }
        return;
      }
      if (init?.method === "PATCH") {
        if (failBinding && table.endsWith("share_links")) { failBinding = false; throw new Error("synthetic lost binding response"); }
        const updated = rows.filter(matches);
        updated.forEach(r => Object.assign(r, JSON.parse(String(init.body))));
        return new Headers(init.headers).get("Prefer") === "return=representation" ? updated : undefined;
      }
      return rows.filter(matches);
    }
    if (table === "company_message_templates") {
      if (init?.method === "POST") {
        const saved = JSON.parse(String(init.body));
        expect(saved.company_id).toBe(company); expect(saved.template_key).toBe("lead_dm_kit"); expect(saved.is_active).toBe(true);
        inquiryBody = saved.body; return;
      }
      expect(p.get("company_id")).toBe(`eq.${company}`); expect(p.get("template_key")).toBe("eq.lead_dm_kit");
      if (p.get("select") === "body") expect(p.get("is_active")).toBe("eq.true");
      else expect(p.get("select")).toBe("company_id,template_key,body");
      if (inquiryFailure) throw new Error("PRIVATE-INQUIRY-FAILURE-CANARY");
      return inquiryBody === null ? [] : [{ company_id: company, template_key: "lead_dm_kit", body: inquiryBody }];
    }
    if (p.get("company_id") !== `eq.${company}`) return [];
    if (table === "pricing_document_versions" && !p.get("id") && p.get("document_id") === `eq.${doc}`) return [{ id: linkedContent ? linkedVersionId : version }];
    if (table === "pricing_document_versions" && p.get("id") === `eq.${linkedVersionId}` && linkedContent)
      return [{ id: linkedVersionId, document_id: doc, version: 3, revision: 4, published_at: "2026-11-23T00:00:00Z", content: linkedContent }];
    if (table === "pricing_document_versions") return p.get("id") === `eq.${version}` ? [{ id: version, document_id: doc, version: publishedNumber, revision: 3, published_at: "2026-11-06T00:00:00Z", content: { ...content, cost: "COST-CANARY", supplier: "SUPPLIER-CANARY" } }] : [];
    if (table === "pricing_documents") return [{ id: doc, kind: content.kind, owner_key: owner, archived_at: archived ? "2026-11-06" : null }];
    if (table === "business_permit_leads") return merged ? [] : [{ id: lead }];
    if (table === "pricing_promotions") return [{ id: content.lines[0].promotionId, stock, starts_on: "2020-01-01", ends_on: "2099-12-31" }];
    throw new Error(`Unexpected fixture query ${table}`);
  });
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
function request(body: unknown, origin = "https://fixture.test", extra: Record<string, string> = {}) {
  return new NextRequest("https://fixture.test/api/pricing-documents/public", { method: "POST", headers: { "Content-Type": "application/json", origin, ...extra }, body: JSON.stringify(body) });
}
async function prepared() {
  return service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, prepare);
}
function token(url: string) { return url.split("#")[1]; }

it("prepares once under concurrent retries without delivery and restores its original URL", async () => {
  const results = await Promise.all(Array.from({ length: 5 }, prepared));
  expect(new Set(results.map(r => JSON.stringify(r))).size).toBe(1); expect(links).toHaveLength(1); expect(sends).toHaveLength(0); expect(actions).toHaveLength(0);
  expect(results[0]).toMatchObject({ sendId: null, deliveryRecorded: false, documentId: doc, documentVersionId: version });
  expect(links[0]).not.toHaveProperty("token"); expect(links[0]).not.toHaveProperty("publicUrl");
});
it("restores a committed preparation after a lost response", async () => {
  failInsert = true; await expect(prepared()).rejects.toThrow();
  const row = structuredClone(links[0]); const result = await prepared();
  expect(result.shareLinkId).toBe(row.id); expect(links).toEqual([row]);
});
it.each([{ documentId: "10000000-0000-4000-8000-000000000002" }, { ttlDays: 15 }, { documentVersionId: "20000000-0000-4000-8000-000000000002" }, { leadId: "30000000-0000-4000-8000-000000000002" }])("never replaces a prior request: %j", async change => {
  await prepared(); const before = structuredClone(links);
  await expect(service.execute(scope, { ...prepare, ...change })).rejects.toMatchObject({ status: 409 }); expect(links).toEqual(before);
});
it.each([false, true])("denies other-author external quotes even for manager=%s", async manager => {
  owner = "other-author"; await expect(service.execute({ ...scope, manager }, prepare)).rejects.toMatchObject({ status: 404 }); expect(links).toHaveLength(0);
});
it("allows shared sheet issuance but denies another issuer's retry and cross-company scope", async () => {
  content.kind = "sheet"; owner = "other-author"; await prepared();
  await expect(service.execute({ ...scope, actor: "another-actor" }, prepare)).rejects.toMatchObject({ status: 409 });
  await expect(service.execute({ ...scope, companyId: other }, prepare)).rejects.toMatchObject({ status: 404 });
});
it.each(["merged", "archived", "expired"])("rejects %s document/lead before preparing", async state => {
  merged = state === "merged"; archived = state === "archived"; if (state === "expired") content.validUntil = "2020-01-01";
  await expect(prepared()).rejects.toMatchObject({ status: 404 }); expect(links).toHaveLength(0);
});
it.each([0, 31, 1.5, "14"])("rejects invalid TTL %s before SQL", async ttlDays => {
  expect(() => service.execute(scope, { ...prepare, ttlDays })).toThrow(); expect(mocks.db).not.toHaveBeenCalled();
});
it("returns only pinned public sales data and never private info, costs or IDs", async () => {
  const p = await prepared(), r = await publicPost(request({ token: token(p.publicUrl) }));
  expect(r.status).toBe(200); const b = await r.json();
  expect(b.document.lines[0]).toMatchObject({ price: 1100, spec: "18L", brand: "공개 브랜드" });
  expect(b.document.version).toBe(2); expect(JSON.stringify(b)).not.toMatch(/CANARY|777777|owner_key|productId|company_id|leadId|documentId|cost|supplier/);
  expect(r.headers.get("cache-control")).toBe("private, no-store"); expect(r.headers.get("referrer-policy")).toBe("no-referrer");
  expect(seen.some(s => /pricing_items|product_catalog|customer_price_agreements|record_pricing_document_acceptance/.test(s))).toBe(false);
});
it("hides sales prices at the KST date boundary and showPrice=false", async () => {
  content.validUntil = "2026-11-06"; vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-06T14:59:59Z"));
  const p = await prepared();
  expect((await (await publicPost(request({ token: token(p.publicUrl) }))).json()).document.lines[0].price).toBe(1100);
  vi.setSystemTime(new Date("2026-11-06T15:00:00Z"));
  expect((await (await publicPost(request({ token: token(p.publicUrl) }))).json()).document.lines[0].price).toBeNull();
  content.validUntil = "2099-12-31"; content.showPrice = false;
  expect((await (await publicPost(request({ token: token(p.publicUrl) }))).json()).document.lines[0].price).toBeNull();
});
it("restores an existing hard-valid link after its prices expire but never issues a fresh expired version", async () => {
  content.validUntil = "2026-11-06"; vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-06T14:59:59Z"));
  const p = await prepared(); vi.setSystemTime(new Date("2026-11-06T15:00:00Z"));
  expect(await prepared()).toEqual(p);
  await expect(service.execute(scope, { ...prepare, idempotencyKey: "40000000-0000-4000-8000-000000000002" })).rejects.toMatchObject({ status: 404 });
  expect(links).toHaveLength(1);
});
it("uses current promotion availability but never current promotion prices", async () => {
  Object.assign(content.lines[0], { promotionId: "70000000-0000-4000-8000-000000000001", startsOn: "2020-01-01", endsOn: "2099-12-31", remaining: 10, badge: "행사" });
  const p = await prepared(); stock = 0;
  expect((await (await publicPost(request({ token: token(p.publicUrl) }))).json()).document.lines).toEqual([]);
  stock = 2;
  expect((await (await publicPost(request({ token: token(p.publicUrl) }))).json()).document.lines[0]).toMatchObject({ remaining: 2, price: 1100 });
});
it("rejects wrong purpose, tampering and rotated keys without a document lookup", async () => {
  const p = await prepared(); seen.length = 0;
  for (const value of [issueStoreLinkToken(p.shareLinkId).token, token(p.publicUrl).slice(0, -1) + "x", "invalid"]) expect((await publicPost(request({ token: value }))).status).toBe(404);
  expect(seen).toEqual([]);
  vi.stubEnv("LEAD_DOCUMENT_LINK_SECRET", "rotated-synthetic-test-secret-32-bytes-long");
  expect((await publicPost(request({ token: token(p.publicUrl) }))).status).toBe(404);
  await expect(prepared()).rejects.toMatchObject({ status: 409 });
});
it("keeps nonce and signing purposes separate even if deployment keys are accidentally equal", () => {
  vi.stubEnv("STORE_LINK_SECRET", process.env.LEAD_DOCUMENT_LINK_SECRET!);
  expect(verifyDocumentShareToken(issueStoreLinkToken(doc).token)).toBeNull();
  const issued = issueDocumentShareToken(doc); expect(verifyDocumentShareToken(issued.token)).toMatchObject({ id: doc, hash: issued.hash });
});
it.each(["revoked", "expired", "merged", "company", "author", "archived"])("returns the same content-free 404 for %s links", async state => {
  const p = await prepared();
  if (state === "revoked") await service.execute(scope, { action: "revoke-share", shareLinkId: p.shareLinkId });
  if (state === "expired") links[0].expires_at = "2020-01-01T00:00:00Z";
  if (state === "merged") merged = true;
  if (state === "author") owner = "another-author";
  if (state === "archived") archived = true;
  if (state === "company") vi.stubEnv("LEAD_DOCUMENT_SHARING_COMPANY_IDS", other);
  const r = await publicPost(request({ token: token(p.publicUrl) })); expect(r.status).toBe(404); expect(await r.json()).toEqual({ message: "공유 문서를 사용할 수 없습니다." });
});
it("restores atomic delivery and contact records after commit response loss and only marks sent records viewed", async () => {
  const p = await prepared();
  const input = { action: "record-send", shareLinkId: p.shareLinkId, documentVersionId: version, leadId: lead, idempotencyKey: key, delivered: true, templateId: "pricing-doc-paper-v1", channel: "link" };
  failBinding = true;
  expect((await privatePost(request(input))).status).toBe(503); expect(sends).toHaveLength(1); expect(actions).toHaveLength(1);
  const result = await (await privatePost(request(input))).json();
  expect(result.result).toMatchObject({ sendId: sends[0].id, publicUrl: p.publicUrl }); expect(links[0].send_id).toBe(sends[0].id); expect(result.result.leadActionId).toBe(actions[0].id); expect(actions).toHaveLength(1);
  sends[0].acceptance_status = "accepted";
  await publicPost(request({ token: token(p.publicUrl) })); expect(sends[0].acceptance_status).toBe("accepted");
  sends[0].acceptance_status = "sent"; sends[0].viewed_at = null;
  await publicPost(request({ token: token(p.publicUrl) })); expect(sends[0].acceptance_status).toBe("viewed");
});
it("rejects mismatched delivery key before a send insert and requires delivered:true", async () => {
  const p = await prepared();
  const input = { action: "record-send", shareLinkId: p.shareLinkId, documentVersionId: version, leadId: lead, idempotencyKey: "40000000-0000-4000-8000-000000000002", delivered: true, templateId: "pricing-doc-paper-v1", channel: "link" };
  expect((await privatePost(request(input))).status).toBe(409); expect(sends).toHaveLength(0);
  expect((await privatePost(request({ ...input, delivered: false }))).status).toBe(400);
});
it("enforces strict same-origin JSON, actual body bytes and token-only input before DB reads", async () => {
  for (const b of [{ token: "x", companyId: company }, { token: "x".repeat(201) }, { token: "한글" }, { token: "x", padding: "x".repeat(1024) }]) expect((await publicPost(request(b))).status).toBe(404);
  expect((await publicPost(request({ token: "x" }, "https://other.test"))).status).toBe(403);
  expect((await publicPost(request({ token: "x" }, "null"))).status).toBe(403);
  expect((await publicPost(request({ token: "x" }, "https://fixture.test", { "Content-Type": "application/jsonevil" }))).status).toBe(404);
  expect(mocks.db).not.toHaveBeenCalled();
});
it("limits prepare/read separately and fails closed on guard/storage failure", async () => {
  const p = await prepared(); limit = "rate_limited";
  expect((await publicPost(request({ token: token(p.publicUrl) }))).status).toBe(429);
  expect((await privatePost(request(prepare))).status).toBe(429);
  limit = "invalid"; expect((await publicPost(request({ token: token(p.publicUrl) }))).status).toBe(503);
  mocks.db.mockRejectedValueOnce(new Error("synthetic storage outage")); expect((await publicPost(request({ token: token(p.publicUrl) }))).status).toBe(503);
});
it("keeps every new-table access off for default OFF, excluded companies and anonymous staff actions", async () => {
  vi.stubEnv("LEAD_DOCUMENT_SHARING_ENABLED", "false");
  expect((await publicPost(request({ token: "x" }))).status).toBe(404);
  expect((await privatePost(request(prepare))).status).toBe(404); expect(mocks.db).not.toHaveBeenCalled();
  mocks.connection.mockResolvedValue(null);
  vi.stubEnv("STORE_PUBLIC_OWNER_ONBOARDING_ENABLED", "true"); vi.stubEnv("FEATURE_STORE_PUBLIC_OWNER_ONBOARDING_COMPANY_IDS", company);
  vi.stubEnv("STORE_MEMBER_SESSION_ENABLED", "true"); vi.stubEnv("FEATURE_STORE_MEMBER_SESSION_COMPANY_IDS", company);
  vi.stubEnv("STORE_OWNER_ONBOARDING_SECRET", "synthetic-onboarding-secret-32-bytes-long");
  vi.stubEnv("STORE_ORDERING_ENABLED", "true"); vi.stubEnv("STORE_PUBLIC_BASE_URL", "https://fixture.test"); vi.stubEnv("FEATURE_STORE_ORDERING_COMPANY_IDS", company);
  vi.stubEnv("LEAD_DOCUMENT_SHARING_ENABLED", "true"); vi.stubEnv("LEAD_DOCUMENT_SHARING_COMPANY_IDS", "");
  expect((await privatePost(request(prepare))).status).toBe(404); expect(mocks.db).not.toHaveBeenCalled();
  mocks.auth.mockResolvedValueOnce({ ok: false }); expect((await privatePost(request(prepare))).status).toBe(401);
});
it("does not query the sharing table when every allowed company's PRICING gate is off", async () => {
  vi.stubEnv("FEATURE_PRICING_COMPANY_IDS", other);
  expect((await publicPost(request({ token: "x" }))).status).toBe(404); expect(mocks.db).not.toHaveBeenCalled();
});
it("does not trust client forwarded headers or put a raw IP into request audit arguments", async () => {
  const p = await prepared(); vi.stubEnv("VERCEL", "0");
  for (const ip of ["192.0.2.1", "192.0.2.2"]) await publicPost(request({ token: token(p.publicUrl) }, "https://fixture.test", { "x-forwarded-for": ip, "x-vercel-forwarded-for": ip }));
  let reads = mocks.db.mock.calls.filter(([path]) => path === "rpc/pricing_s2_public_request_guard").slice(-2).map(([, init]) => JSON.parse(init.body));
  expect(reads[0].p_requester_hash).toBe(reads[1].p_requester_hash);
  vi.stubEnv("VERCEL", "1");
  await publicPost(request({ token: token(p.publicUrl) }, "https://fixture.test", { "x-vercel-forwarded-for": "192.0.2.1" }));
  reads = mocks.db.mock.calls.filter(([path]) => path === "rpc/pricing_s2_public_request_guard").slice(-1).map(([, init]) => JSON.parse(init.body));
  expect(JSON.stringify(reads)).not.toContain("192.0.2.1");
});

it("rejects a selected-document mismatch before inserting a link", async () => {
  await expect(service.execute(scope, { ...prepare, documentId: "10000000-0000-4000-8000-000000000002" })).rejects.toMatchObject({ status: 409 });
  expect(links).toHaveLength(0); expect(sends).toHaveLength(0);
});

it("concurrent actual-delivery retries retain one send, one contact action and the same IDs", async () => {
  const p = await prepared();
  const input = { action: "record-send", shareLinkId: p.shareLinkId, documentVersionId: version, leadId: lead,
    idempotencyKey: key, delivered: true, templateId: "pricing-doc-paper-v1", channel: "link" };
  const results = await Promise.all(Array.from({ length: 6 }, () => service.execute(scope, input)));
  expect(new Set(results.map(r => JSON.stringify(r))).size).toBe(1);
  expect(sends).toHaveLength(1); expect(actions).toHaveLength(1); expect(links[0].send_id).toBe(sends[0].id);
  await expect(service.execute(scope, { ...input, templateId: "different-template" })).rejects.toMatchObject({ status: 409 });
  expect(sends).toHaveLength(1); expect(actions).toHaveLength(1);
});

it.each(["revoked", "expired"])("rejects new %s delivery but restores the original committed IDs", async state => {
  const p = await prepared();
  const input = { action: "record-send", shareLinkId: p.shareLinkId, documentVersionId: version, leadId: lead,
    idempotencyKey: key, delivered: true, templateId: "pricing-doc-paper-v1", channel: "link", actorName: "위조 이름" };
  if (state === "revoked") links[0].revoked_at = "2026-11-06T00:00:00Z"; else links[0].expires_at = "2020-01-01T00:00:00Z";
  expect((await privatePost(request(input))).status).toBe(404); expect(sends).toHaveLength(0); expect(actions).toHaveLength(0);
  links[0].revoked_at = null; links[0].expires_at = "2099-01-01T00:00:00Z";
  const first = await (await privatePost(request(input))).json();
  expect(actions[0].actor_name).toBe("합성 세션 담당");
  if (state === "revoked") links[0].revoked_at = "2026-11-06T00:00:00Z"; else links[0].expires_at = "2020-01-01T00:00:00Z";
  const retry = await privatePost(request(input)); expect(retry.status).toBe(200); expect(await retry.json()).toEqual(first);
  expect(sends).toHaveLength(1); expect(actions).toHaveLength(1);
});

it("exposes acceptance only for delivered, unexpired shares inside all company gates", async () => {
  const p = await prepared();
  const read = async () => (await (await publicPost(request({ token: token(p.publicUrl) }))).json()).acceptanceAvailable;
  vi.stubEnv("QUOTE_ACCEPTANCE", "true"); vi.stubEnv("QUOTE_ACCEPTANCE_COMPANY_IDS", company);
  vi.stubEnv("STORE_ORDERING_ENABLED", "true"); vi.stubEnv("FEATURE_STORE_ORDERING_COMPANY_IDS", company);
  vi.stubEnv("STORE_PUBLIC_BASE_URL", "https://store.example.test");
  expect(await read()).toBe(false);
  links[0].send_id = "60000000-0000-4000-8000-000000000001";
  expect(await read()).toBe(true);
  vi.stubEnv("QUOTE_ACCEPTANCE_COMPANY_IDS", other); expect(await read()).toBe(false);
  vi.stubEnv("QUOTE_ACCEPTANCE_COMPANY_IDS", company);
  vi.stubEnv("QUOTE_ACCEPTANCE", "false"); expect(await read()).toBe(false);
  vi.stubEnv("QUOTE_ACCEPTANCE", "true");
  content.validUntil = "2020-01-01"; expect(await read()).toBe(false);
});


it("creates a recipient-free public document without lead lookup, delivery or customer writes", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  content.display!.info.push({ key: "settlement_account", label: "비공개 정보", value: "PRIVATE-SETTLEMENT-CANARY", place: "footer" });
  const input = { ...prepare, leadId: null };
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, input);
  expect(links[0].lead_id).toBeNull(); expect(sends).toHaveLength(0); expect(actions).toHaveLength(0);
  expect(seen.some(url => /business_permit_leads|normalized_customers|store_accounts|store_orders/.test(url))).toBe(false);
  const response = await publicPost(request({ token: token(result.publicUrl) }));
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body.orderEntry).toMatchObject({ available: true, companyName: content.companyName, version: 2 });
  expect(body.acceptanceAvailable).toBe(false);
  expect(JSON.stringify(body)).not.toMatch(/CANARY|company_id|customerId|documentId|leadId|productId|cost|supplier/);
  expect(await getPublicDocumentOrderContext(token(result.publicUrl), "fixture")).toMatchObject({ companyId: company, documentId: doc, documentVersionId: version, shareLinkId: result.shareLinkId });
  expect(await service.execute(scope, input)).toEqual(result);
  expect(links).toHaveLength(1); expect(sends).toHaveLength(0); expect(actions).toHaveLength(0);
});
it.each([
  null, "{broken", "null", "[]", JSON.stringify({ contactPhone: "010-0000-0000" }),
  JSON.stringify({ publicContactEnabled: "true", contactPhone: "010-0000-0000" }),
  JSON.stringify({ publicContactEnabled: false, contactPhone: "010-0000-0000" }),
  JSON.stringify({ publicContactEnabled: true, contactPhone: "" }),
  JSON.stringify({ publicContactEnabled: true, contactPhone: "tel:01000000000" }),
  JSON.stringify({ publicContactEnabled: true, contactPhone: "123" }),
])("never substitutes a representative or document contact for an unconfigured inquiry (%s)", async raw => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true"); inquiryBody = raw;
  const p = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const response = await publicPost(request({ token: token(p.publicUrl) }));
  expect(response.status).toBe(200); const body = await response.json();
  expect(body.inquiry).toEqual({ status: "not_configured" });
  expect(seen.some(url => /company_profiles|app_users/.test(url))).toBe(false);
  expect(JSON.stringify(body)).not.toContain("CANARY");
});
it("returns only an opted-in issuer inquiry, refreshes withdrawal, and keeps price expiry separate", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true"); vi.stubEnv("STORE_PUBLIC_OWNER_ONBOARDING_ENABLED", "false");
  inquiryBody = JSON.stringify({ publicContactEnabled: true, contactPhone: "010-0000-0000", contactLabel: "합성 문의",
    main_phone: "PRIVATE-PHONE-CANARY", settlement_account: "PRIVATE-ACCOUNT-CANARY" });
  const p = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  // Another company's authenticated scope cannot override the public token's issuer.
  mocks.auth.mockResolvedValue({ ok: true, companyId: other });
  const read = async () => (await publicPost(request({ token: token(p.publicUrl) }))).json();
  const body = await read();
  expect(body.inquiry).toEqual({ status: "available", phone: "01000000000", label: "합성 문의" });
  expect(body.orderEntry.available).toBe(false); expect(JSON.stringify(body)).not.toContain("CANARY");
  expect(seen.filter(url => url.startsWith("company_message_templates?")).every(url => url.includes(`company_id=eq.${company}`))).toBe(true);
  content.validUntil = "2020-01-01";
  expect((await read()).inquiry).toEqual(body.inquiry); expect((await read()).document.expired).toBe(true);
  inquiryBody = JSON.stringify({ publicContactEnabled: false, contactPhone: "01000000000" });
  expect((await read()).inquiry).toEqual({ status: "not_configured" });
  inquiryFailure = true;
  const failed = await read(); expect(failed.inquiry).toEqual({ status: "unavailable" }); expect(failed.document).toBeTruthy();
  expect(JSON.stringify(failed)).not.toContain("CANARY"); expect(sends).toHaveLength(0); expect(actions).toHaveLength(0);
});
it.each(["revoked", "expired", "tampered", "company-override", "targeted"])("does not read or disclose inquiry on %s links", async state => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  inquiryBody = JSON.stringify({ publicContactEnabled: true, contactPhone: "01000000000" });
  const p = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  if (state === "revoked") links[0].revoked_at = new Date().toISOString();
  if (state === "expired") links[0].expires_at = "2000-01-01T00:00:00Z";
  if (state === "targeted") links[0].lead_id = lead;
  seen.length = 0;
  const response = await publicPost(request({ token: state === "tampered" ? "invalid" : token(p.publicUrl),
    ...(state === "company-override" ? { companyId: other } : {}) }));
  if (state !== "targeted") expect(response.status).toBe(404);
  const body = await response.json(); expect(body).not.toHaveProperty("inquiry");
  expect(JSON.stringify(body)).not.toContain("01000000000");
  expect(seen.some(url => url.startsWith("company_message_templates?"))).toBe(false);
});
it("CX-93 guidance stays OFF without both explicit flag and issuer allowlist", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_GUIDANCE_ENABLED", "false");
  vi.stubEnv("FEATURE_PUBLIC_DOCUMENT_ORDER_GUIDANCE_COMPANY_IDS", company);
  expect(publicDocumentOrderGuidanceEnabled(company)).toBe(false);
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_GUIDANCE_ENABLED", "true");
  expect(publicDocumentOrderGuidanceEnabled(company)).toBe(true); expect(publicDocumentOrderGuidanceEnabled(other)).toBe(false);
  vi.stubEnv("FEATURE_PUBLIC_DOCUMENT_ORDER_GUIDANCE_COMPANY_IDS", "");
  expect(publicDocumentOrderGuidanceEnabled(company)).toBe(false);
});
it("advertises CX-93 only from a verified general link and still rejects expired order intent", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_GUIDANCE_ENABLED", "true");
  vi.stubEnv("FEATURE_PUBLIC_DOCUMENT_ORDER_GUIDANCE_COMPANY_IDS", company);
  const p = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  content.validUntil = "2020-01-01";
  const body = await (await publicPost(request({ token: token(p.publicUrl) }))).json();
  expect(body.orderGuidanceAvailable).toBe(true); expect(body.document.expired).toBe(true);
  expect(body.document.lines.every((line: { price: unknown }) => line.price === null)).toBe(true);
  expect(body.inquiry).toEqual({ status: "not_configured" });
  expect((await orderIntentPost(request({ token: token(p.publicUrl) }))).status).toBe(404);
  expect(mocks.connection).not.toHaveBeenCalled(); expect(mocks.onboarding).not.toHaveBeenCalled();
  vi.stubEnv("FEATURE_PUBLIC_DOCUMENT_ORDER_GUIDANCE_COMPANY_IDS", other);
  expect((await (await publicPost(request({ token: token(p.publicUrl) }))).json()).orderGuidanceAvailable).toBe(false);
  links[0].revoked_at = new Date().toISOString();
  expect(await (await publicPost(request({ token: token(p.publicUrl) }))).json()).not.toHaveProperty("orderGuidanceAvailable");
});
it("connects real sales-kit PUT and persistence to public POST without phone fallback", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const p = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const read = () => publicPost(request({ token: token(p.publicUrl) }));
  const save = (enabled: boolean, phone = "01000000000") => saveSalesKitPut(new NextRequest("https://fixture.test/api/sales-kit", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contactLabel: "합성 공개 문의", contactPhone: phone, publicContactEnabled: enabled }),
  }));
  expect((await save(true)).status).toBe(403); expect(inquiryBody).toBeNull();
  const missing = await (await read()).json(); expect(missing.inquiry).toEqual({ status: "not_configured" });
  mocks.capability.mockReturnValue(true);
  const offSave = await save(false); expect(offSave.status).toBe(200); const savedOff = await offSave.json();
  const defaultOff = await (await read()).json(); expect(defaultOff.inquiry).toEqual({ status: "not_configured" });
  const onSave = await save(true); expect(onSave.status).toBe(200); const savedOn = await onSave.json();
  const enabled = await (await read()).json(); expect(enabled.inquiry).toEqual({ status: "available", phone: "01000000000", label: "합성 공개 문의" });
  const withdrawSave = await save(false); expect(withdrawSave.status).toBe(200); const savedWithdrawal = await withdrawSave.json();
  const withdrawn = await (await read()).json(); expect(withdrawn.inquiry).toEqual({ status: "not_configured" });
  expect((await save(true, "")).status).toBe(200);
  expect(JSON.parse(inquiryBody!).publicContactEnabled).toBe(false);
  const emptyPhone = await (await read()).json(); expect(emptyPhone.inquiry).toEqual({ status: "not_configured" });
  expect((await save(true)).status).toBe(200);
  content.validUntil = "2020-01-01";
  const priceExpired = await (await read()).json(); expect(priceExpired.document.expired).toBe(true); expect(priceExpired.inquiry).toEqual(enabled.inquiry);
  inquiryFailure = true;
  const unavailable = await (await read()).json(); expect(unavailable.inquiry).toEqual({ status: "unavailable" }); inquiryFailure = false;
  links[0].expires_at = "2000-01-01T00:00:00Z";
  const expiredResponse = await read(); expect(expiredResponse.status).toBe(404); const expired = await expiredResponse.json();
  links[0].expires_at = "2099-01-01T00:00:00Z"; links[0].revoked_at = new Date().toISOString();
  const revokedResponse = await read(); expect(revokedResponse.status).toBe(404); const revoked = await revokedResponse.json();
  expect(expired).not.toHaveProperty("inquiry"); expect(revoked).not.toHaveProperty("inquiry");
  expect(seen.some(url => /company_profiles|app_users/.test(url))).toBe(false);
  expect(sends).toHaveLength(0); expect(actions).toHaveLength(0);
  await mkdir("test-results/readonly-pg17/public-inquiry-api", { recursive: true });
  await writeFile("test-results/readonly-pg17/public-inquiry-api/flow.json", JSON.stringify({ publicUrl: p.publicUrl,
    savedOff, savedOn, savedWithdrawal, missing, defaultOff, enabled, withdrawn, emptyPhone, priceExpired, unavailable, expired, revoked }, null, 2));
});
it("recovers a public link committed before a lost API response and logs only safe failure metadata", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const input = { ...prepare, leadId: null };
    failInsert = true;
    const failed = await privatePost(request(input));
    expect(failed.status).toBe(503);
    expect(await failed.text()).not.toContain("synthetic lost commit response");
    expect(log).toHaveBeenCalledWith("pricing_document_share_failed", { operation: "prepare-share", status: 503 });
    expect(links).toHaveLength(1);
    const restored = await privatePost(request(input));
    expect(restored.status).toBe(200);
    expect((await restored.json()).result.shareLinkId).toBe(links[0].id);
    expect(links).toHaveLength(1); expect(sends).toHaveLength(0); expect(actions).toHaveLength(0);
  } finally { log.mockRestore(); }
});

it("keeps recipient-free creation and context OFF before any database query", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "false");
  await expect(service.execute(scope, { ...prepare, leadId: null })).rejects.toThrow();
  await expect(getPublicDocumentOrderContext("untrusted", "fixture")).rejects.toThrow();
  expect(seen).toHaveLength(0);
});
it("rejects revoked, expired, foreign-owned and targeted links for public signup context", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const t = token(result.publicUrl);
  links[0].revoked_at = new Date().toISOString();
  await expect(getPublicDocumentOrderContext(t, "fixture")).rejects.toThrow();
  links[0].revoked_at = null; links[0].expires_at = "2000-01-01T00:00:00Z";
  await expect(getPublicDocumentOrderContext(t, "fixture")).rejects.toThrow();
  links[0].expires_at = "2099-01-01T00:00:00Z"; owner = "foreign-owner";
  await expect(getPublicDocumentOrderContext(t, "fixture")).rejects.toThrow();
  owner = actor; links[0].lead_id = lead;
  await expect(getPublicDocumentOrderContext(t, "fixture")).rejects.toThrow();
});

it("signs only server-verified public issuer context for 07 and never accepts scope or return overrides", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  mocks.onboarding.mockReturnValue("synthetic.intent");
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const t = token(result.publicUrl);
  const response = await orderIntentPost(request({ token: t }));
  expect(response.status).toBe(200); expect(await response.json()).toMatchObject({ intent: "synthetic.intent", next: "kakao" });
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.onboarding).toHaveBeenCalledWith({ companyId: company, documentId: doc, documentVersionId: version,
    shareLinkId: result.shareLinkId, nonce: expect.stringMatching(/^[0-9a-f-]{36}$/), returnTo: result.publicUrl });
  mocks.onboarding.mockClear();
  for (const extra of [{ companyId: other }, { returnTo: "https://untrusted.test" }, { customerId: lead }, { orderExpiresAt: "2099-01-01T00:00:00Z" }])
    expect((await orderIntentPost(request({ token: t, ...extra }))).status).toBe(404);
  expect((await orderIntentPost(request({ token: t }, "https://untrusted.test"))).status).toBe(403);
  links[0].revoked_at = new Date().toISOString();
  expect((await orderIntentPost(request({ token: t }))).status).toBe(404);
  expect(mocks.onboarding).not.toHaveBeenCalled(); expect(sends).toHaveLength(0); expect(actions).toHaveLength(0);
});
it("keeps signup intent OFF with no database read and gives a recoverable 07-unavailable response", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "false");
  expect((await orderIntentPost(request({ token: "untrusted" }))).status).toBe(404);
  expect(seen).toHaveLength(0); expect(mocks.onboarding).not.toHaveBeenCalled();
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  mocks.onboarding.mockReturnValue(null);
  const response = await orderIntentPost(request({ token: token(result.publicUrl) }));
  expect(response.status).toBe(503); expect((await response.json()).message).toContain("가입 연결을 준비 중");
});

it("does not advertise order entry when 07 onboarding is OFF even if sharing is ready", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true"); vi.stubEnv("STORE_PUBLIC_OWNER_ONBOARDING_ENABLED", "false");
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const body = await (await publicPost(request({ token: token(result.publicUrl) }))).json();
  expect(body.orderEntry.available).toBe(false);
  expect((await orderIntentPost(request({ token: token(result.publicUrl) }))).status).toBe(503);
  expect(mocks.connection).not.toHaveBeenCalled(); expect(mocks.onboarding).not.toHaveBeenCalled();
});
it("returns an authenticated 07 order connection without starting signup again", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  mocks.connection.mockResolvedValue({ next: "order", storeUrl: "/store#synthetic" });
  const response = await orderIntentPost(request({ token: token(result.publicUrl) }));
  expect(response.status).toBe(200); expect(await response.json()).toEqual({ next: "order", storeUrl: "/store#synthetic" });
  expect(mocks.onboarding).not.toHaveBeenCalled();
});

it("keeps items-only documents viewable but denies signup/order handoff without sales prices", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true"); content.showPrice = false;
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const body = await (await publicPost(request({ token: token(result.publicUrl) }))).json();
  expect(body.document.lines).toHaveLength(1); expect(body.document.lines[0].price).toBeNull();
  expect(body.orderEntry.available).toBe(false); expect(body.orderEntry.message).toContain("품목이나 판매가가 없습니다");
  await expect(getPublicDocumentOrderContext(token(result.publicUrl), "fixture")).rejects.toMatchObject({ status: 404 });
});

it("keeps printed QR alive beyond 14 days, hides prices at the KST cutoff, and closes only after 365 more days", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true"); vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-01T00:00:00Z")); content.validUntil = "2026-12-31";
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  expect(result.expiresAt).toBe("2027-12-31T15:00:00.000Z"); expect(links[0].ttl_days).toBeNull();
  expect(documentLinkLastDay(result.expiresAt)).toBe("2027-12-31");
  vi.setSystemTime(new Date("2026-11-20T00:00:00Z"));
  let response = await publicPost(request({ token: token(result.publicUrl) }));
  expect(response.status).toBe(200); let body = await response.json();
  expect(body.document.lines[0].price).toBe(1100); expect(body.orderEntry.available).toBe(true);
  vi.setSystemTime(new Date("2026-12-31T15:00:00Z"));
  response = await publicPost(request({ token: token(result.publicUrl) })); body = await response.json();
  expect(response.status).toBe(200); expect(body.document.lines).toHaveLength(1); expect(body.document.lines[0].price).toBeNull();
  expect(body.orderEntry.available).toBe(false);
  await expect(getPublicDocumentOrderContext(token(result.publicUrl), "fixture")).rejects.toMatchObject({ status: 404 });
  vi.setSystemTime(new Date(result.expiresAt));
  response = await publicPost(request({ token: token(result.publicUrl) }));
  expect(response.status).toBe(404); expect((await response.json()).message).toContain("링크 열람기간이 끝났습니다");
});
it("CX-140: a second public prepare for the same document returns the existing link; lead links stay separate", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const first = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const again = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null, idempotencyKey: "40000000-0000-4000-8000-000000000009" });
  expect(again.shareLinkId).toBe(first.shareLinkId); expect(again.publicUrl).toBe(first.publicUrl);
  expect(links).toHaveLength(1);
  const a = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, idempotencyKey: "40000000-0000-4000-8000-00000000000a" });
  expect(a.shareLinkId).toBeTruthy(); expect(links.filter(l => l.lead_id === lead)).toHaveLength(1);
});
it("CX-140: reusing a public link extends its expiry with the flag, and a stale expired one asks for revocation without it", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const first = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  links[0].expires_at = "2026-01-01T00:00:00Z";
  const again = { ...prepare, leadId: null, idempotencyKey: "40000000-0000-4000-8000-00000000000b" };
  await expect(service.execute(scope, again)).rejects.toMatchObject({ status: 409 });
  vi.stubEnv("FEATURE_COMPANY_LINK_UNIFY_COMPANY_IDS", company);
  const reused = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, again);
  expect(reused.shareLinkId).toBe(first.shareLinkId); expect(reused.expiresAt).toBe(publicDocumentLinkExpiry(content.validUntil));
  expect(links).toHaveLength(1); expect(links[0].expires_at).toBe(publicDocumentLinkExpiry(content.validUntil));
  links[0].revoked_at = new Date().toISOString();
  const fresh = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...again, idempotencyKey: "40000000-0000-4000-8000-00000000000c" });
  expect(fresh.shareLinkId).not.toBe(first.shareLinkId);
});
it("CX-140: with the flag a public link follows the latest version and ends by that version's date with contact guidance", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true"); vi.stubEnv("FEATURE_COMPANY_LINK_UNIFY_COMPANY_IDS", company);
  inquiryBody = JSON.stringify({ publicContactEnabled: true, contactPhone: "02-1234-5678", contactLabel: "영업팀" });
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  linkedContent = { ...content, title: "새 버전 단가표", validUntil: "2099-12-31" };
  expect((await (await publicPost(request({ token: token(result.publicUrl) }))).json()).document.title).toBe("새 버전 단가표");
  linkedContent = { ...content, validUntil: "2020-01-01" };
  const response = await publicPost(request({ token: token(result.publicUrl) }));
  expect(response.status).toBe(404);
  const message = (await response.json()).message as string;
  expect(message).toContain("기간이 끝난 단가표입니다"); expect(message).toContain("합성 회사"); expect(message).toContain("0212345678");
});
it("does not accept a caller TTL that would shorten or extend public printed QR policy", () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  expect(() => service.execute(scope, { ...prepare, leadId: null, ttlDays: 14 })).toThrow();
  expect(seen).toHaveLength(0);
  expect(publicDocumentLinkExpiry("2028-02-29")).toBe("2029-02-28T15:00:00.000Z");
});

it("derives the 14-day order deadline from the verified version separately from QR retention", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true"); vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-09T15:00:00.000Z")); content.validUntil = "2026-11-23";
  const result = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const context = await getPublicDocumentOrderContext(token(result.publicUrl), "fixture");
  expect(context.orderExpiresAt).toBe("2026-11-23T15:00:00.000Z");
  expect(Date.parse(context.orderExpiresAt) - Date.now()).toBe(14 * 86400000);
  expect(context.expiresAt).toBe("2027-11-23T15:00:00.000Z");
  vi.setSystemTime(new Date(context.orderExpiresAt));
  await expect(getPublicDocumentOrderContext(token(result.publicUrl), "fixture")).rejects.toMatchObject({ status: 404 });
  const response = await publicPost(request({ token: token(result.publicUrl) }));
  expect(response.status).toBe(200); const body = await response.json();
  expect(body.document.lines).toHaveLength(1); expect(body.document.lines[0].price).toBeNull(); expect(body.orderEntry.available).toBe(false);
});

it("shows current policy beside an existing v1 with no stored footer without republishing or changing links", async () => {
  publishedNumber = 1;
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  vi.stubEnv("FEATURE_DOCUMENT_ORDER_FOOTER_COMPANY_IDS", company);
  content.display!.info = [];
  const prepared = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const frozen = JSON.stringify({ links, content });
  const response = await publicPost(request({ token: token(prepared.publicUrl) }));
  expect(response.status).toBe(200); const body = await response.json();
  expect(body.document.version).toBe(1); expect(body.document.display.info).toEqual([]); expect(body.document.footer).toBe("");
  expect(body.orderFooter).toEqual({ status: "available", items: [
    { key: "next_day_cutoff_time", label: "주문 마감", place: "footer", value: "배송 전날 밤 11:59까지 주문 (지역·매장마다 다를 수 있음)" },
    { key: "delivery_weekdays", label: "배송 요일", place: "footer", value: "지역·매장마다 다름(가입 후 매장 화면에서 확인)" },
  ] });
  expect(JSON.stringify(body)).not.toContain("PRIVATE-"); expect(JSON.stringify({ links, content })).toBe(frozen);
  orderFooterFailure = true;
  const degraded = await (await publicPost(request({ token: token(prepared.publicUrl) }))).json();
  expect(degraded.orderFooter).toEqual({ status: "unavailable" }); expect(degraded.document).toEqual(body.document);
  expect(JSON.stringify({ links, content })).toBe(frozen);
});
it("reads no policy for OFF companies, invalid tokens or revoked links", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const prepared = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  vi.stubEnv("FEATURE_DOCUMENT_ORDER_FOOTER_COMPANY_IDS", other); seen.length = 0;
  expect((await (await publicPost(request({ token: token(prepared.publicUrl) }))).json()).orderFooter).toBeUndefined();
  expect(seen.some(path => path.startsWith("store_order_settings?"))).toBe(false);
  vi.stubEnv("FEATURE_DOCUMENT_ORDER_FOOTER_COMPANY_IDS", company); seen.length = 0;
  expect((await publicPost(request({ token: "untrusted" }))).status).toBe(404);
  links[0].revoked_at = new Date().toISOString();
  expect((await publicPost(request({ token: token(prepared.publicUrl) }))).status).toBe(404);
  expect(seen.some(path => path.startsWith("store_order_settings?"))).toBe(false);
});

// CX-132: same issuance/authorization boundary; no operating short-code DDL prerequisite.
async function brandedShare() {
  vi.stubEnv("DOCUMENT_SHARE_BRANDING_COMPANY_IDS", company);
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  return service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
}
const openShort = (code: string, userAgent = "Mozilla/5.0") => shortLinkGet(new Request(`https://fixture.test/s/${code}`,
  { headers: { "user-agent": userAgent, "x-forwarded-for": "192.0.2.1" } }), { params: Promise.resolve({ code }) });

it("CX-132 issues an opaque code once, keeps prices/version and supports original fragment links", async () => {
  const result = await brandedShare(), frozen = JSON.stringify({ links, content });
  expect(result.publicUrl).toMatch(/^\/s\/[0-9a-f]{32}\.[A-Za-z0-9_-]{22}$/);
  expect(links[0].preview_title).toBe("MAJU · 합성 회사 합성 견적");
  const again = await brandedShare(); expect(again).toEqual(result);
  const response = await openShort(result.publicUrl.slice(3));
  expect(response.status).toBe(302); expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  const original = new URL(response.headers.get("location")!);
  expect(original.pathname).toBe("/pricing-document"); expect(original.search).toBe("");
  const opened = await publicPost(request({ token: original.hash.slice(1) }));
  expect(opened.status).toBe(200); expect((await opened.json()).document.lines[0].price).toBe(1100); // Existing taxable fixture: 1,000 supply + 100 VAT.
  expect(JSON.stringify({ links, content })).toBe(frozen);
  expect(sends).toEqual([]); expect(actions).toEqual([]);
});

it("CX-132 Kakao/Twitter bots receive token-free OG/Twitter metadata only", async () => {
  const result = await brandedShare(), code = result.publicUrl.slice(3);
  for (const userAgent of ["KAKAOTALK-SCRAP/1.0", "Twitterbot/1.0"]) {
    const response = await openShort(code, userAgent), location = new URL(response.headers.get("location")!);
    expect(location.pathname).toBe(`/q/${links[0].preview_id}`); expect(location.hash).toBe(""); expect(location.search).toBe("");
  }
  const meta = await previewMetadata({ params: Promise.resolve({ previewId: String(links[0].preview_id) }) });
  expect(meta).toMatchObject({ title: "MAJU · 합성 회사 합성 견적", referrer: "no-referrer", robots: { index: false, follow: false },
    openGraph: { title: "MAJU · 합성 회사 합성 견적", description: expect.stringContaining("가입 전 단가표 확인") },
    twitter: { title: "MAJU · 합성 회사 합성 견적", description: expect.stringContaining("간편 주문") } });
  await mkdir("test-results/readonly-pg17/cx132", { recursive: true });
  await writeFile("test-results/readonly-pg17/cx132/metadata.json", JSON.stringify({ source: "synthetic handler + database fixture", realKakaoCacheTested: false, metadata: meta, shortLinkCacheControl: "no-store", tokenInBotRedirect: false }, null, 2));
  const serialized = JSON.stringify(meta);
  for (const forbidden of ["PRIVATE-", "777777", String(links[0].token_nonce), String(links[0].token_hash), doc, version, "#", "synthetic-test-key"])
    expect(serialized).not.toContain(forbidden);
});

it.each(["revoked", "expired", "other-company", "archived", "rotated-key", "rate-limited"])("CX-132 denies %s short links without redirecting", async state => {
  const result = await brandedShare();
  if (state === "revoked") links[0].revoked_at = "2026-11-23";
  if (state === "expired") links[0].expires_at = "2020-01-01T00:00:00Z";
  if (state === "other-company") links[0].company_id = other;
  if (state === "archived") archived = true;
  if (state === "rotated-key") vi.stubEnv("LEAD_DOCUMENT_LINK_SECRET", "synthetic-rotated-secret-longer-than-32-bytes");
  if (state === "rate-limited") limit = "rate_limited";
  const response = await openShort(result.publicUrl.slice(3));
  expect(response.status).toBe(404); expect(response.headers.get("location")).toBeNull();
  expect(await response.text()).not.toContain("PRIVATE-");
  if (["revoked", "expired", "other-company"].includes(state))
    expect(await readDocumentSharePreview(String(links[0].preview_id))).toBeNull();
});

it("CX-132 defaults OFF and rejects malformed codes before database access", async () => {
  await expect(resolveDocumentShortLink("a".repeat(32), "fixture")).rejects.toMatchObject({ status: 404 });
  vi.stubEnv("DOCUMENT_SHARE_BRANDING_COMPANY_IDS", company);
  await expect(resolveDocumentShortLink("bad", "fixture")).rejects.toMatchObject({ status: 404 });
  expect(mocks.db).not.toHaveBeenCalled();
});

it("CX-132 hides metadata when public entry is disabled and preserves legacy lead previews", async () => {
  await brandedShare(); const id = String(links[0].preview_id);
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "false");
  expect(await readDocumentSharePreview(id)).toBeNull();
  vi.stubEnv("DOCUMENT_SHARE_BRANDING_COMPANY_IDS", "");
  vi.stubEnv("INDUSTRY_BASKETS", "true"); vi.stubEnv("INDUSTRY_BASKETS_COMPANY_IDS", company);
  const legacy = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, idempotencyKey: "90000000-0000-4000-8000-000000000001" });
  expect(legacy.publicUrl).toMatch(/^\/q\/[0-9a-f-]{36}#/);
  const previewId = legacy.publicUrl.split("/")[2].split("#")[0];
  expect(await readDocumentSharePreview(previewId)).toMatchObject({ title: "합성 회사 · 합성 견적" });
});

it("CX-132 cannot derive document access from a metadata-only preview ID or tampered short tag", async () => {
  const result = await brandedShare(), seenBefore = mocks.db.mock.calls.length;
  const idOnly = String(links[0].preview_id).replaceAll("-", "");
  const signed = result.publicUrl.slice(3), badTag = signed.slice(0, 33) + (signed[33] === "A" ? "B" : "A") + signed.slice(34);
  for (const code of [idOnly, idOnly + ".AAAAAAAAAAAAAAAAAAAAAA", badTag, signed.slice(0, -1) + "!"])
    await expect(resolveDocumentShortLink(code, "fixture")).rejects.toMatchObject({ status: 404 });
  expect(mocks.db.mock.calls.length).toBe(seenBefore);
});

it("CX-132 aliases legacy rows without backfilling metadata, replacing links or republishing", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  const input = { ...prepare, leadId: null };
  const old = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, input);
  expect(links[0].preview_id).toBeNull(); const frozen = JSON.stringify({ links, content });
  vi.stubEnv("DOCUMENT_SHARE_BRANDING_COMPANY_IDS", company);
  const alias = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, input);
  expect(alias.shareLinkId).toBe(old.shareLinkId); expect(alias.publicUrl).toMatch(/^\/s\/[0-9a-f]{32}\.[A-Za-z0-9_-]{22}$/);
  expect(JSON.stringify({ links, content })).toBe(frozen);
  expect((await openShort(alias.publicUrl.slice(3))).status).toBe(302);
  const bot = await openShort(alias.publicUrl.slice(3), "KAKAOTALK-SCRAP/1.0");
  expect(bot.headers.get("location")).toBe(`https://fixture.test/q/${links[0].id}`);
  expect(await readDocumentSharePreview(String(links[0].id))).toMatchObject({ title: "MAJU · 합성 회사 합성 견적" });
  expect((await publicPost(request({ token: token(old.publicUrl) }))).status).toBe(200);
  expect(JSON.stringify({ links, content })).toBe(frozen); expect(sends).toEqual([]); expect(actions).toEqual([]);
});

it("CX-132 refuses ambiguous metadata IDs instead of selecting another share", async () => {
  await brandedShare();
  const previewId = String(links[0].preview_id);
  links.push({ ...links[0], id: previewId, preview_id: null, idempotency_key: "90000000-0000-4000-8000-000000000002" });
  expect(await readDocumentSharePreview(previewId)).toBeNull();
});

it("CX-132 image metadata follows the same current publication head and excludes hidden/private fields", async () => {
  const result = await brandedShare(), frozen = JSON.stringify(links);
  vi.stubEnv("PRICING_DOCUMENT_EXTENSION_ENABLED", "true"); vi.stubEnv("PRICING_DOCUMENT_EXTENSION_COMPANY_IDS", company);
  linkedContent = { ...structuredClone(content), title: "합성 연장 단가표", validUntil: "2100-01-31" };
  linkedContent.lines.push({ ...linkedContent.lines[0], productId: "50000000-0000-4000-8000-000000000002", visible: false });
  const preview = await readDocumentSharePreview(String(links[0].preview_id));
  expect(preview).toMatchObject({ title: "MAJU · 합성 회사 합성 연장 단가표", image: { companyName: "합성 회사", title: "합성 연장 단가표", itemCount: 1, validUntil: "2100-01-31" } });
  expect(JSON.stringify(preview)).not.toMatch(/PRIVATE-|777777|token_hash|token_nonce|customer_id/);
  const redirect = await openShort(result.publicUrl.slice(3));
  const opened = await publicPost(request({ token: new URL(redirect.headers.get("location")!).hash.slice(1) }));
  expect((await opened.json()).document).toMatchObject({ title: "합성 연장 단가표", version: 3, validUntil: "2100-01-31" });
  expect(JSON.stringify(links)).toBe(frozen);
});
it("CX-132 exposes only a branding switch to the verified general reader and preserves OFF responses", async () => {
  const result = await brandedShare(); const redirect = await openShort(result.publicUrl.slice(3));
  const signedToken = new URL(redirect.headers.get("location")!).hash.slice(1);
  expect(await (await publicPost(request({ token: signedToken }))).json()).toHaveProperty("brandingAvailable", true);
  vi.stubEnv("DOCUMENT_SHARE_BRANDING_COMPANY_IDS", "");
  expect(await (await publicPost(request({ token: signedToken }))).json()).not.toHaveProperty("brandingAvailable");
});

it("CX-132 leaves lead sales previews and reader branding unchanged", async () => {
  vi.stubEnv("DOCUMENT_SHARE_BRANDING_COMPANY_IDS", company);
  vi.stubEnv("INDUSTRY_BASKETS", "true"); vi.stubEnv("INDUSTRY_BASKETS_COMPANY_IDS", company);
  const result = await prepared();
  const preview = await readDocumentSharePreview(String(links[0].preview_id));
  expect(preview?.title).toBe("합성 회사 · 합성 견적"); expect(preview).not.toHaveProperty("image");
  expect(await (await publicPost(request({ token: token(result.publicUrl) }))).json()).not.toHaveProperty("brandingAvailable");
});

it("CX-137: 긴 주소로 열면 조회수 함수를 한 번 부르고, 미리보기 봇은 세지 않게 표시하며, 조회수 실패가 열람을 막지 않는다", async () => {
  const p = await prepared();
  const views = () => mocks.db.mock.calls.filter(([path]) => path === "rpc/record_pricing_document_view_v1").map(([, init]) => JSON.parse(init.body));
  const ok = await publicPost(request({ token: token(p.publicUrl) }, "https://fixture.test", { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17)" }));
  expect(ok.status).toBe(200);
  expect(views()).toEqual([{ p_company_id: company, p_share_link_id: p.shareLinkId, p_device_class: "mobile", p_requester_hash: null, p_is_preview_bot: false }]);
  await publicPost(request({ token: token(p.publicUrl) }, "https://fixture.test", { "user-agent": "kakaotalk-scrap/1.0" }));
  expect(views()[1]).toMatchObject({ p_is_preview_bot: true });
  const base = mocks.db.getMockImplementation()!;
  mocks.db.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url.startsWith("rpc/record_pricing_document_view_v1")) throw new Error("synthetic view outage");
    return base(url, init);
  });
  expect((await publicPost(request({ token: token(p.publicUrl) }))).status).toBe(200);
});

const viewCalls = () => mocks.db.mock.calls.filter(([path]) => path === "rpc/record_pricing_document_view_v1").map(([, init]) => JSON.parse(init.body));
const shortResolveCalls = () => mocks.db.mock.calls.filter(([path]) => path === "rpc/resolve_pricing_document_short_link_v1");

it("CX-137: 짧은 주소로 한 번 열면 조회수 1 — 짧은 주소 해석은 세지 않고 공개 문서 읽기에서만 센다", async () => {
  const result = await brandedShare();
  const response = await openShort(result.publicUrl.slice(3), "Mozilla/5.0 (iPhone)");
  expect(response.status).toBe(302);
  expect(viewCalls()).toHaveLength(0); expect(shortResolveCalls()).toHaveLength(0);
  const opened = await publicPost(request({ token: new URL(response.headers.get("location")!).hash.slice(1) }, "https://fixture.test", { "user-agent": "Mozilla/5.0 (iPhone)" }));
  expect(opened.status).toBe(200);
  expect(viewCalls()).toEqual([expect.objectContaining({ p_share_link_id: links[0].id, p_device_class: "mobile", p_is_preview_bot: false })]);
  expect(shortResolveCalls()).toHaveLength(0);
});

it("CX-137: 긴 주소로 한 번 열면 조회수 1", async () => {
  const p = await prepared();
  expect((await publicPost(request({ token: token(p.publicUrl) }))).status).toBe(200);
  expect(viewCalls()).toEqual([expect.objectContaining({ p_share_link_id: p.shareLinkId })]);
  expect(shortResolveCalls()).toHaveLength(0);
});

for (const kind of ["quote", "sheet"] as const) it(`public ${kind} QR reuses its URL and issued version, extending only to the latest published deadline`, async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  vi.stubEnv("FEATURE_COMPANY_LINK_UNIFY_COMPANY_IDS", company);
  content = { ...content, kind, validUntil: "2098-12-31" };
  const first = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  const original = { ...links[0] };
  linkedContent = { ...content, validUntil: "2099-12-31" };
  const again = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope,
    { ...prepare, leadId: null, idempotencyKey: "40000000-0000-4000-8000-00000000000d" });
  expect(again).toMatchObject({ shareLinkId: first.shareLinkId, publicUrl: first.publicUrl,
    documentVersionId: first.documentVersionId, expiresAt: publicDocumentLinkExpiry(linkedContent.validUntil) });
  expect(links).toEqual([{ ...original, expires_at: again.expiresAt }]);
  expect(content.validUntil).toBe("2098-12-31");
  const retry = await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope, { ...prepare, leadId: null });
  expect(retry).toEqual(again);
  const patches = mocks.db.mock.calls.filter(([, init]) => init?.method === "PATCH").length;
  linkedContent = { ...linkedContent, validUntil: "2098-12-31" };
  expect((await service.execute<import("../domains/pricing/document-share").PreparedDocumentShare>(scope,
    { ...prepare, leadId: null })).expiresAt).toBe(again.expiresAt);
  expect(mocks.db.mock.calls.filter(([, init]) => init?.method === "PATCH")).toHaveLength(patches);

  expect(sends).toEqual([]); expect(actions).toEqual([]);
  const patch = mocks.db.mock.calls.find(([, init]) => init?.method === "PATCH");
  expect(patch?.[0]).toContain(`company_id=eq.${company}`);
  expect(patch?.[0]).toContain("lead_id=is.null&send_id=is.null&revoked_at=is.null&expires_at=eq.");
  expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ expires_at: again.expiresAt });
});
it("public QR renewal never reports success after a concurrent revocation or expiry update", async () => {
  vi.stubEnv("PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED", "true");
  vi.stubEnv("FEATURE_COMPANY_LINK_UNIFY_COMPANY_IDS", company);
  content = { ...content, validUntil: "2098-12-31" };
  await service.execute(scope, { ...prepare, leadId: null });
  linkedContent = { ...content, validUntil: "2099-12-31" };
  const db = mocks.db.getMockImplementation()!;
  mocks.db.mockImplementation((url, init) => init?.method === "PATCH" ? Promise.resolve([]) : db(url, init));
  await expect(service.execute(scope, { ...prepare, leadId: null,
    idempotencyKey: "40000000-0000-4000-8000-00000000000e" })).rejects.toMatchObject({ status: 409 });
  expect(links[0].expires_at).toBe(publicDocumentLinkExpiry(content.validUntil));
});
