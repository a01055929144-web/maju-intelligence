import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("../lib/store/00-core", () => ({
  isProductionStoreConfigured: () => true,
  supabaseRequest: request
}));

import { claimLegacyCustomerSessionUpgrade } from "../lib/store/07-account-login";

beforeEach(() => request.mockReset());

describe("legacy customer session claim", () => {
  it("atomically moves only an unclaimed initial session version to version 2", async () => {
    request.mockResolvedValue([{ session_version: 2 }]);
    await expect(claimLegacyCustomerSessionUpgrade("synthetic-user")).resolves.toBe(2);
    expect(request).toHaveBeenCalledWith(
      "app_users?id=eq.synthetic-user&or=(session_version.eq.1,session_version.is.null)&select=session_version",
      { method: "PATCH", body: JSON.stringify({ session_version: 2 }) }
    );
  });

  it("does not reissue a version when the initial version was already claimed", async () => {
    request.mockResolvedValue([]);
    await expect(claimLegacyCustomerSessionUpgrade("synthetic-user")).resolves.toBeNull();
  });
});
