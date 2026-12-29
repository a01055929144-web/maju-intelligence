import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ db: vi.fn(), feature: vi.fn(), member: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: mocks.feature }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mocks.db }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: mocks.member }));

import { getStoreSettlementAccount } from "@/lib/store/07-store-settlement-account";

const scope = { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" };
describe("store settlement account boundary", () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.feature.mockReturnValue(true); });
  it("does not read account data while the rollout is off or the member session is absent", async () => {
    mocks.feature.mockReturnValue(false);
    await expect(getStoreSettlementAccount(scope)).resolves.toBeNull();
    expect(mocks.member).not.toHaveBeenCalled(); expect(mocks.db).not.toHaveBeenCalled();
    mocks.feature.mockReturnValue(true); mocks.member.mockResolvedValue(null);
    await expect(getStoreSettlementAccount(scope)).resolves.toBeNull();
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it("returns only an explicitly enabled account to the verified store scope", async () => {
    mocks.member.mockResolvedValue({ ...scope, memberId: "member", role: "staff" });
    mocks.db.mockResolvedValue([{ settlement_bank: " 합성은행 ", settlement_account_number: " 123-456 ", settlement_account_holder: " 예금주 " }]);
    await expect(getStoreSettlementAccount(scope)).resolves.toEqual({ bank: "합성은행", number: "123-456", holder: "예금주" });
    expect(mocks.db.mock.calls[0][0]).toContain(`company_id=eq.${scope.companyId}&show_settlement_account_to_stores=is.true`);
  });
  it("hides the card when the account number is missing", async () => {
    mocks.member.mockResolvedValue({ ...scope, memberId: "member", role: "owner" });
    mocks.db.mockResolvedValue([{ settlement_bank: "합성은행", settlement_account_number: null, settlement_account_holder: "예금주" }]);
    await expect(getStoreSettlementAccount(scope)).resolves.toBeNull();
  });
  it.each([
    ["42703", "column company_profiles.show_settlement_account_to_stores does not exist"],
    ["42703", 'column "company_profiles"."show_settlement_account_to_stores" does not exist'],
    ["PGRST204", "Could not find the 'show_settlement_account_to_stores' column of 'company_profiles' in the schema cache"],
  ])("hides the account only for its missing opt-in column (%s)", async (code, message) => {
    mocks.member.mockResolvedValue({ ...scope, memberId: "member", role: "owner" });
    mocks.db.mockRejectedValue(new Error(`Supabase request failed: 400 ${JSON.stringify({ code, message })}`));
    await expect(getStoreSettlementAccount(scope)).resolves.toBeNull();
    expect(mocks.db).toHaveBeenCalledTimes(1);
    expect(mocks.db.mock.calls[0][0]).toContain(`company_id=eq.${scope.companyId}&show_settlement_account_to_stores=is.true`);
  });
  it.each([
    [400, "42703", "column company_profiles.settlement_bank does not exist"],
    [400, "42703", "column company_profiles.show_settlement_account_to_stores_backup does not exist"],
    [400, "42501", "permission denied for company_profiles.show_settlement_account_to_stores"],
    [400, "PGRST204", "Could not find the 'show_settlement_account_to_stores' column of 'other_profiles' in the schema cache"],
    [401, "42703", "column company_profiles.show_settlement_account_to_stores does not exist"],
    [403, "42703", "column company_profiles.show_settlement_account_to_stores does not exist"],
    [500, "XX000", "database unavailable"],
  ])("preserves other database/auth failures (%i %s)", async (status, code, message) => {
    mocks.member.mockResolvedValue({ ...scope, memberId: "member", role: "owner" });
    const error = new Error(`Supabase request failed: ${status} ${JSON.stringify({ code, message, hint: "show_settlement_account_to_stores" })}`);
    mocks.db.mockRejectedValue(error);
    await expect(getStoreSettlementAccount(scope)).rejects.toBe(error);
    expect(mocks.db).toHaveBeenCalledTimes(1);
  });
  it.each([new Error("fetch failed"), new Error("Supabase request failed: 400 not-json"), new Error('Supabase request failed: 400 null')])("preserves transport or malformed error payloads", async error => {
    mocks.member.mockResolvedValue({ ...scope, memberId: "member", role: "owner" });
    mocks.db.mockRejectedValue(error);
    await expect(getStoreSettlementAccount(scope)).rejects.toBe(error);
  });
  it("does not suppress a membership failure even if its message resembles the column failure", async () => {
    const error = new Error('Supabase request failed: 400 {"code":"42703","message":"column company_profiles.show_settlement_account_to_stores does not exist"}');
    mocks.member.mockRejectedValue(error);
    await expect(getStoreSettlementAccount(scope)).rejects.toBe(error);
    expect(mocks.db).not.toHaveBeenCalled();
  });
  it.each([
    { ...scope, companyId: "different-company" },
    { ...scope, storeAccountId: "different-store" },
  ])("keeps the preverified member bound to the exact scope", async member => {
    await expect(getStoreSettlementAccount(scope, { ...member, authUserId: "synthetic-user", memberId: "member", role: "owner", status: "active" })).resolves.toBeNull();
    expect(mocks.member).not.toHaveBeenCalled(); expect(mocks.db).not.toHaveBeenCalled();
  });

});
