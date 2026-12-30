import { afterEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/leads/merge-history/route";

const fixture = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getCustomerSession: fixture.session,
  customerHasCapability: () => true
}));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: fixture.rpc }));

const batchId = "00000000-0000-4000-8000-000000000007";
const undo = () => POST(new Request("https://fixture.invalid/api/leads/merge-history", {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ batchId, companyId: "other" })
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("기본 OFF와 일반 직원은 실행 내역도 복원도 접근할 수 없다", async () => {
  vi.stubEnv("LEAD_MERGE_REVIEW_ENABLED", undefined);
  expect((await GET()).status).toBe(404);
  expect((await undo()).status).toBe(404);
  vi.stubEnv("LEAD_MERGE_REVIEW_ENABLED", "true");
  fixture.session.mockResolvedValue({ role: "member", companyId: "fixture" });
  expect((await GET()).status).toBe(403);
  expect((await undo()).status).toBe(403);
  expect(fixture.rpc).not.toHaveBeenCalled();
});

it("세션 회사로만 조회하며 미설치와 복원 충돌을 구분한다", async () => {
  vi.stubEnv("LEAD_MERGE_REVIEW_ENABLED", "true");
  fixture.session.mockResolvedValue({ role: "owner", companyId: "fixture" });
  fixture.rpc.mockRejectedValueOnce(new Error("PGRST202")).mockRejectedValueOnce(new Error("changed movement"));
  expect((await GET()).status).toBe(404);
  expect((await undo()).status).toBe(409);
  expect(fixture.rpc.mock.calls.map(([, init]) => JSON.parse(init.body))).toEqual([
    { p_company: "fixture", p_batch: null }, { p_company: "fixture", p_batch: batchId }
  ]);
});
