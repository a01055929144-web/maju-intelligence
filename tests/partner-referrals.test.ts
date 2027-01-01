import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { referralAction, referralRequest } from "@/domains/partner/referral";
import { referralInbox, referralResponse, requestReferral } from "@/lib/partner-referrals";

const { db, scope, notify, source, target } = vi.hoisted(() => ({
  db: vi.fn(), scope: vi.fn(), notify: vi.fn(),
  source: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", target: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: scope, scopeHasCapability: () => true }));
vi.mock("@/lib/store", () => ({ supabaseRequest: db }));
vi.mock("@/lib/feature-flags", () => ({
  companyFeatures: ["PARTNER_NETWORK"],
  isFeatureEnabled: (_: string, company: string) => process.env.FEATURE_PARTNER_NETWORK_COMPANY_IDS?.split(",").includes(company),
}));
vi.mock("@/lib/pricing/company-sales-link", () => ({ companyIdBySalesSlug: async () => source }));
vi.mock("@/lib/store-inquiries", () => ({ notifyStoreInquiryStaff: notify, storeInquiryPhone: () => "fixture" }));

const input = { slug: "fixture", membershipId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", targetCompanyId: target,
  region: "서울특별시 중구", consent: true, consentPolicyVersion: "partner-v1", storeName: "합성 매장",
  idempotencyKey: "dddddddd-dddd-4ddd-8ddd-dddddddddddd" };
const request = {} as NextRequest;
beforeEach(() => {
  vi.stubEnv("PARTNER_STORE_KEY_SECRET", "synthetic".repeat(5));
  vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS", [source, target].join(","));
  scope.mockResolvedValue({ ok: true, role: "customer", companyId: target, customerSession: { userId: target } });
  notify.mockResolvedValue(undefined);
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

it("requires a single recipient, explicit current consent and a stable retry key", async () => {
  for (const change of [{ consent: false }, { consentPolicyVersion: "old" }, { targetCompanyId: [target] }, { idempotencyKey: "" }]) {
    expect(referralRequest({ ...input, ...change })).toBeNull();
    expect((await requestReferral({ ...input, ...change })).status).toBe(400);
  }
  expect(db).not.toHaveBeenCalled();
});

it("does not call storage when either party is off or the draft table is absent", async () => {
  for (const allowed of ["", source, target]) {
    vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS", allowed);
    expect((await requestReferral(input)).status).toBe(404);
  }
  expect(db).not.toHaveBeenCalled();
  vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS", [source,target].join(","));
  db.mockRejectedValueOnce(new Error("PGRST202"));
  expect((await referralResponse(() => requestReferral(input))).status).toBe(404);
  expect(notify).not.toHaveBeenCalled();
});

it("derives the QR company server-side and notifies only the selected recipient on first insert", async () => {
  db.mockResolvedValueOnce(input.membershipId).mockResolvedValueOnce(null);
  for (const retry of [false,true]) {
    const response = await requestReferral({ ...input, sourceCompanyId: target, retry });
    expect(await response.json()).toEqual({ ok: true });
  }
  expect(db.mock.calls[0][0]).toBe("rpc/request_partner_referral");
  expect(JSON.parse(db.mock.calls[0][1].body)).toMatchObject({ p_source: source, p_target: target, p_key: input.idempotencyKey });
  expect(db.mock.calls[1][1].body).toBe(db.mock.calls[0][1].body);
  expect(notify).toHaveBeenCalledTimes(1);
  expect(notify).toHaveBeenCalledWith(target, input.membershipId, "partner");
});

it("scopes the inbox to the recipient, omits the store key and shows the contact only after acceptance", async () => {
  db.mockResolvedValueOnce([
    {source_company_id: source, target_company_id: target, status: "sent", contact_phone: "01000000000"},
    {source_company_id: source, target_company_id: target, status: "accepted", contact_phone: "01000000001"},
    {source_company_id: target, target_company_id: source, status: "accepted", contact_phone: "01000000002"}]);
  const json = await (await referralInbox(await scope(request))).json();
  expect(json.referrals.map((row: { contact_phone: string | null }) => row.contact_phone)).toEqual([null, "01000000001"]);
  expect(db.mock.calls[0][0]).toContain("target_company_id=eq." + target);
  expect(db.mock.calls[0][0]).not.toMatch(/store_key|\*/);
});

it("never trusts a supplied company or actor and preserves the full timestamp for optimistic updates", async () => {
  const change = { id: input.membershipId, action: "accepted", updated_at: "2026-12-31T00:00:00.123456Z" };
  expect(referralAction({ ...change, action: "schedule" })).toBeNull();
  expect(referralAction({ ...change, action: "closed" })).toBeNull();
  db.mockResolvedValueOnce(false);
  expect((await referralInbox(await scope(request), { ...change, companyId: source, actor: source })).status).toBe(409);
  expect(JSON.parse(db.mock.calls[0][1].body)).toMatchObject({ p_company: target, p_actor: target, p_version: change.updated_at });
  scope.mockResolvedValue({ ok: true, role: "admin", companyId: target, adminSession: { role: "super_admin" } });
  expect((await referralInbox(await scope(request), change)).status).toBe(404);
  expect(db).toHaveBeenCalledTimes(1);
});


it("rejects a cross-site or unbounded public submission before resolving any recipient", async () => {
  const { POST } = await import("@/app/api/public/partner-referrals/route");
  const { NextRequest } = await import("next/server");
  for (const [headers, expected] of [
    [{ origin: "https://other.invalid" }, 403],
    [{ "content-length": "4097" }, 413],
    [{ "content-length": "1" }, 400],
  ] as const) {
    const req = new NextRequest("https://synthetic.invalid/api/public/partner-referrals", {
      method: "POST", body: "{}", headers: { "content-type": "application/json", ...headers },
    });
    expect((await POST(req)).status).toBe(expected);
  }
  expect(db).not.toHaveBeenCalled();
});

it("시도와 시군구를 함께 요구하고 동명 구의 시도를 유지한다", () => {
  for (const region of ["강남구", "중구", "*", "서울 강남구"]) expect(referralRequest({ ...input, region })).toBeNull();
  for (const region of ["서울특별시 중구", "부산광역시 중구", "경기도 평택시"]) {
    expect(referralRequest({ ...input, region: region.replace(" ", "  ") })?.region).toBe(region);
  }
});

it("falls back to the existing store inquiry secret when the dedicated one is absent", async () => {
  vi.stubEnv("PARTNER_STORE_KEY_SECRET", "");
  vi.stubEnv("STORE_INQUIRY_RATE_LIMIT_SECRET", "synthetic".repeat(5));
  db.mockResolvedValueOnce(input.membershipId);
  expect((await requestReferral(input)).status).toBe(202);
  expect(JSON.parse(db.mock.calls[0][1].body).p_store_key).toMatch(/^[0-9a-f]{64}$/);
  vi.stubEnv("STORE_INQUIRY_RATE_LIMIT_SECRET", "");
  expect((await requestReferral(input)).status).toBe(404);
});

it("finds the recipient from the membership number when the public QR has no company id", async () => {
  db.mockResolvedValueOnce([{ company_id: target }]).mockResolvedValueOnce(input.membershipId);
  const { targetCompanyId: _omit, ...publicInput } = input;
  expect((await requestReferral(publicInput)).status).toBe(202);
  expect(db.mock.calls[0][0]).toContain("partner_memberships?select=company_id&id=eq." + input.membershipId);
  expect(JSON.parse(db.mock.calls[1][1].body)).toMatchObject({ p_target: target, p_source: source });
  db.mockResolvedValueOnce([]);
  expect((await requestReferral(publicInput)).status).toBe(404);
});
