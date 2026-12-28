import { expect, it, vi } from "vitest";
import { deleteStaffInvitation } from "../lib/store";

const request = vi.hoisted(() => vi.fn());
vi.mock("../lib/store/00-core", async (original) => ({
  ...(await original<typeof import("../lib/store/00-core")>()),
  isProductionStoreConfigured: () => true,
  supabaseRequest: request,
}));

it.each(["member:synthetic-owner", "synthetic-invite"])("회사 내 마지막 대표 보호 %s", async invitationId => {
  request.mockReset();
  request.mockImplementation(async (path: string, init?: RequestInit) => {
    if (init?.method && init.method !== "GET") throw new Error("unexpected write");
    expect(path).toContain("company_id=eq.synthetic-company");
    if (path.startsWith("staff_invitations?")) return [{ id: invitationId, accepted_by: "synthetic-owner" }];
    expect(path).toContain("status=eq.active");
    return [{ user_id: "synthetic-owner", role: "owner" }];
  });
  await expect(deleteStaffInvitation({ companyId: "synthetic-company", invitationId }, { actorUserId: "synthetic-manager" })).rejects.toThrow("마지막 대표");
  expect(request.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
});
