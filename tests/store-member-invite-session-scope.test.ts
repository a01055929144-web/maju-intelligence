import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, expect, it, vi } from "vitest";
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

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  mock.jar.clear();
  vi.resetAllMocks();
});

async function ownerSession() {
  vi.useFakeTimers();
  vi.stubEnv("STORE_MEMBER_SESSION_ENABLED", "true");
  vi.stubEnv("ADMIN_SESSION_SECRET", randomUUID());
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
  await setStoreSession(actor);
  expect((await post()).ok).toBe(true);
  expect(mock.issue).toHaveBeenCalledTimes(1);
  mock.issue.mockClear();
  mock.db.mockClear();
  return { post, revoke: () => { active = false; } };
}

it("같은 점주 세션으로 다른 회사 초대를 요청하면 403", async () => {
  const { post } = await ownerSession();
  expect((await post(randomUUID())).status).toBe(403);
  expect(mock.issue).not.toHaveBeenCalled();
});

it("같은 회사라도 다른 지점 초대는 403", async () => {
  const { post } = await ownerSession();
  expect((await post(undefined, randomUUID())).status).toBe(403);
  expect(mock.issue).not.toHaveBeenCalled();
});

it("기존 세션이 유효해도 소속 회수 후 초대 발급은 403", async () => {
  const { post, revoke } = await ownerSession();
  revoke();
  expect((await post()).status).toBe(403);
  expect(mock.db).toHaveBeenCalled();
  expect(mock.issue).not.toHaveBeenCalled();
});

it("세션이 만료되면 소속 조회 전 초대를 403으로 거절한다", async () => {
  const { post } = await ownerSession();
  vi.advanceTimersByTime(366 * 86400000);
  expect((await post()).status).toBe(403);
  expect(mock.db).not.toHaveBeenCalled();
  expect(mock.issue).not.toHaveBeenCalled();
});

it("로그아웃 상태도 초대는 403", async () => {
  const { post } = await ownerSession();
  mock.jar.clear();
  expect((await post()).status).toBe(403);
  expect(mock.issue).not.toHaveBeenCalled();
});
