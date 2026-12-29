import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { expect, it, vi } from "vitest";
import { setStoreSession } from "@/lib/auth";
import { POST } from "@/app/api/store/members/route";

const mock = vi.hoisted(() => ({ db: vi.fn(), issue: vi.fn(), jar: new Map<string,string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({
  get: (name: string) => ({ value: mock.jar.get(name) }),
  set: (name: string, value: string) => mock.jar.set(name, value),
}) }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mock.db }));
vi.mock("@/lib/store/07-store-owner-provisioning", () => ({ getStorePublicBaseUrl: () => "https://synthetic.invalid" }));
vi.mock("@/lib/store/07-store-member-feature", () => ({ isStoreMemberCompanyAllowlisted: () => true }));
vi.mock("@/lib/feature-flags", () => ({ isFeatureEnabled: () => true }));
vi.mock("@/lib/store/07-store-member-management", () => ({ createStoreProfileMemberInvitation: mock.issue }));

it("같은 세션이라도 타사·다른 지점·권한 회수·만료 시 초대 발급을 거부한다", async () => {
  vi.useFakeTimers();
  vi.stubEnv("STORE_MEMBER_SESSION_ENABLED", "true");
  vi.stubEnv("ADMIN_SESSION_SECRET", randomUUID());
  try {
    const actor = randomUUID(), companyId = randomUUID(), storeAccountId = randomUUID();
    let active = true;
    mock.db.mockImplementation((path: string) => {
      const params = new URLSearchParams(path.split("?")[1]);
      if (path.startsWith("app_users?") && params.get("id") === "eq." + actor) return [{ id: actor }];
      if (!path.startsWith("store_account_members?")) throw Error("unexpected query");
      return params.get("company_id") === "eq." + companyId && params.get("store_account_id") === "eq." + storeAccountId &&
        params.get("auth_user_id") === "eq." + actor ? [{ id: "member", role: "owner", status: active ? "active" : "inactive" }] : [];
    });
    mock.issue.mockResolvedValue(randomUUID());
    const post = (company = companyId, account = storeAccountId) => POST(new NextRequest("https://synthetic.invalid/api/store/members", {
      method: "POST", headers: { origin: "https://synthetic.invalid", "content-type": "application/json" },
      body: JSON.stringify({companyId: company, storeAccountId: account, role: "staff", displayName: "TEST"}),
    }));
    expect((await post()).status).toBe(403);
    await setStoreSession(actor);
    expect((await post()).ok).toBe(true);
    expect((await post(randomUUID())).status).toBe(403);
    expect((await post(companyId, randomUUID())).status).toBe(403);
    active = false;
    expect((await post()).status).toBe(403);
    active = true;
    vi.advanceTimersByTime(366 * 86400000);
    mock.db.mockClear();
    expect((await post()).status).toBe(403);
    expect(mock.db).not.toHaveBeenCalled();
    expect(mock.issue).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    mock.jar.clear();
  }
});
