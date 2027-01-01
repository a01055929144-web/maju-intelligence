import { expect, it, vi } from "vitest";
import { getAdminOwnerRequests, signupHistory } from "../lib/admin-owner-requests";
import { supabaseRequest } from "../lib/store";
import { hasFeatureRollout } from "../lib/feature-flags";

vi.mock("../lib/store", () => ({ supabaseRequest: vi.fn() }));
vi.mock("../lib/feature-flags", () => ({ hasFeatureRollout: vi.fn() }));

const row = { id: "test", store_name: null, prepared_at: "2026-01-01", consumed_at: null, cancelled_at: null, expires_at: "2026-01-02" };

it("가입 링크 상태는 승인 판정과 분리한다", () => {
  const now = Date.parse(row.expires_at);
  expect(signupHistory(row, now - 1).status).toBe("미사용");
  expect(signupHistory(row, now).status).toBe("만료");
  expect(signupHistory({ ...row, consumed_at: row.prepared_at }, now).status).toBe("사용 완료");
  expect(signupHistory({ ...row, cancelled_at: row.prepared_at }, now).status).toBe("취소");
});

it("OFF, 실패, 빈 목록을 구별하고 초대와 연락처를 요청하지 않는다", async () => {
  vi.stubEnv("CI_ADMIN_STORE_FIXTURES", undefined);
  vi.mocked(hasFeatureRollout).mockReturnValue(false);
  expect(await getAdminOwnerRequests()).toEqual({ status: "off" });
  expect(supabaseRequest).not.toHaveBeenCalled();
  vi.mocked(hasFeatureRollout).mockReturnValue(true);
  vi.mocked(supabaseRequest).mockRejectedValueOnce(new Error()).mockResolvedValueOnce([]);
  expect(await getAdminOwnerRequests()).toEqual({ status: "error" });
  expect(await getAdminOwnerRequests()).toEqual({ status: "ready", pendingCount: null, rows: [] });
  const path = vi.mocked(supabaseRequest).mock.calls[0][0];
  expect(path).toContain("public_idempotency_key=not.is.null");
  vi.unstubAllEnvs();
  expect(path).not.toMatch(/phone|address|invite_token/);
});

