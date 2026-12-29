import { afterEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => vi.fn());
vi.mock("../lib/store", () => ({ supabaseRequest: db }));
vi.mock("../lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
import { finalizeStoreSignup } from "../lib/store/07-store-signup-link";
afterEach(() => { vi.unstubAllEnvs(); db.mockReset(); });
describe("signup v2 explicit rollout", () => {
  const companyId = "00000000-0000-4000-8000-000000000001";
  const input = { companyId, storeAccountId: "00000000-0000-4000-8000-000000000002", route: "company_link" as const };
  it("uses only v2 for the explicitly allowed company without client identity fields", async () => {
    vi.stubEnv("FEATURE_STORE_SIGNUP_LEAD_V2_COMPANY_IDS", companyId);
    db.mockResolvedValue({});
    await finalizeStoreSignup({ ...input, token: "A".repeat(43) });
    expect(db).toHaveBeenCalledTimes(1);
    expect(db.mock.calls[0][0]).toBe("rpc/finalize_store_signup_v2");
    expect(JSON.parse(db.mock.calls[0][1].body)).toEqual({ p_company: companyId, p_store_account: input.storeAccountId, p_route: input.route, p_invite_token_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(db.mock.calls[0][1].body).not.toContain("A".repeat(43));
  });
  it.each(["", "00000000-0000-4000-8000-000000000099"])("preserves v1 when OFF or another company: %s", async allowed => {
    vi.stubEnv("FEATURE_STORE_SIGNUP_LEAD_V2_COMPANY_IDS", allowed);
    db.mockResolvedValue([]);
    await finalizeStoreSignup(input);
    expect(db.mock.calls.some(([path]) => path === "rpc/finalize_store_signup_v1")).toBe(true);
    expect(db.mock.calls.some(([path]) => path === "rpc/finalize_store_signup_v2")).toBe(false);
  });
  it("never falls back to v1 after a v2 error and logs no identity", async () => {
    vi.stubEnv("FEATURE_STORE_SIGNUP_LEAD_V2_COMPANY_IDS", companyId);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db.mockRejectedValue(new Error("private database response"));
    await finalizeStoreSignup(input);
    expect(db).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("store_signup_finalize_failed", { route: "company_link" });
    log.mockRestore();
  });
});
