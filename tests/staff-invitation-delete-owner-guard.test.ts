import { beforeEach, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => vi.fn());
vi.mock("../lib/store/00-core", async (original) => ({
  ...(await original<typeof import("../lib/store/00-core")>()),
  isProductionStoreConfigured: () => true,
  supabaseRequest: request
}));

import { deleteStaffInvitation } from "../lib/store";

// 12/28 장애 재현: 대표가 자기 이름의 초대를 지우면 대표 계정이 비활성이 되어 로그인이 막혔다. 합성 ID만.
const COMPANY = "00000000-0000-4000-8000-0000000000c1";
const OWNER = "00000000-0000-4000-8000-0000000000a1";
const STAFF = "00000000-0000-4000-8000-0000000000b2";

beforeEach(() => request.mockReset());

function route(members: Array<{ user_id: string; role: string }>, acceptedBy: string) {
  request.mockImplementation(async (rawPath: unknown, init?: RequestInit) => {
    const path = String(rawPath ?? "");
    if (path.startsWith("staff_invitations?select=")) return [{ id: "inv-1", employee_name: "합성", accepted_by: acceptedBy }];
    if (path.startsWith("company_members?select=")) return members;
    if (init?.method === "PATCH" || init?.method === "DELETE" || init?.method === "POST") return [];
    return [];
  });
}
const patchedMembers = () => request.mock.calls.filter(([path, init]) => String(path).startsWith("company_members?company_id=") && init?.method === "PATCH");

describe("직원 초대 삭제 — 대표 보호", () => {
  it("본인 계정이 연결된 초대는 지우지 않는다", async () => {
    route([{ user_id: OWNER, role: "owner" }], OWNER);
    await expect(deleteStaffInvitation({ companyId: COMPANY, invitationId: "inv-1" }, { actorUserId: OWNER })).rejects.toThrow("본인 계정");
    expect(patchedMembers()).toHaveLength(0);
  });

  it("마지막 대표가 연결된 초대는 다른 사람이 지워도 막는다", async () => {
    route([{ user_id: OWNER, role: "owner" }, { user_id: STAFF, role: "member" }], OWNER);
    await expect(deleteStaffInvitation({ companyId: COMPANY, invitationId: "inv-1" }, { actorUserId: STAFF })).rejects.toThrow("마지막 대표");
    expect(patchedMembers()).toHaveLength(0);
  });

  it("일반 직원 초대는 그대로 지우고 그 직원만 비활성", async () => {
    route([{ user_id: OWNER, role: "owner" }, { user_id: STAFF, role: "member" }], STAFF);
    await deleteStaffInvitation({ companyId: COMPANY, invitationId: "inv-1" }, { actorUserId: OWNER }).catch(() => undefined);
    expect(patchedMembers().map(([path]) => String(path))).toEqual([expect.stringContaining(`user_id=eq.${STAFF}`)]);
  });
});

describe("대표 보호 — 역할 변경·비활성·워크스페이스 이탈", () => {
  it("마지막 대표의 초대를 revoked로 바꾸거나 다른 역할로 바꾸면 막는다", async () => {
    route([{ user_id: OWNER, role: "owner" }, { user_id: STAFF, role: "member" }], OWNER);
    const { updateStaffInvitation } = await import("../lib/store");
    await expect(updateStaffInvitation({ companyId: COMPANY, invitationId: "inv-1", status: "revoked" }, { actorUserId: STAFF })).rejects.toThrow("마지막 대표");
    await expect(updateStaffInvitation({ companyId: COMPANY, invitationId: "inv-1", role: "manager" }, { actorUserId: OWNER })).rejects.toThrow("본인 대표");
    expect(patchedMembers()).toHaveLength(0);
  });

  it("고객사의 마지막 대표는 워크스페이스에서 나갈 수 없다", async () => {
    request.mockImplementation(async (rawPath: unknown) => {
      const path = String(rawPath ?? "");
      if (path.startsWith("company_members?select=id,role")) return [{ id: "m-1", role: "owner" }];
      if (path.startsWith("company_members?select=user_id,role")) return [{ user_id: OWNER, role: "owner" }];
      if (path.startsWith("companies?")) return [{ id: COMPANY, workspace_type: "company", name: "합성" }];
      return [];
    });
    const { leaveCustomerWorkspace } = await import("../lib/store");
    await expect(leaveCustomerWorkspace({ companyId: COMPANY, userId: OWNER })).rejects.toThrow("마지막 대표");
    expect(request.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
  });
});
