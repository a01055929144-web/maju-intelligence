import { beforeEach, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { PUT } from "../app/api/admin/companies/[id]/signup-price/route";
import { readSignupPrice } from "../lib/admin-signup-price";
import { StorePriceVisibilityPanel } from "../components/store-price-visibility-panel";

const session = vi.hoisted(() => vi.fn());
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth", () => ({ requireAdminSession: session }));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: request }));

const id = "00000000-0000-4000-8000-000000000001";
const admin = { userId: "00000000-0000-4000-8000-000000000002", role: "super_admin", appRole: "maju_super_admin" };
const origin = "https://fixture.example.test";
const change = (body: unknown, source = origin) => PUT(new Request(origin + "/api/admin/companies/" + id + "/signup-price", {
  method: "PUT", headers: { origin: source }, body: JSON.stringify(body),
}), { params: Promise.resolve({ id }) });
beforeEach(() => {
  session.mockReset().mockResolvedValue(admin);
  request.mockReset();
});

it("세션 없음·운영자·권한 불일치·비밀번호 갱신·타 출처 차단", async () => {
  for (const user of [null, { ...admin, role: "operator" }, { ...admin, appRole: "maju_operator" },
    { ...admin, userId: undefined }, { ...admin, mustChangePassword: true }]) {
    session.mockResolvedValueOnce(user);
    expect((await change({ enabled: true, expected: false })).status).toBe(403);
  }
  expect((await change({ enabled: true, expected: false }, "https://other.example.test")).status).toBe(403);
  expect((await change({ enabled: "false", expected: false })).status).toBe(400);
  expect(request).not.toHaveBeenCalled();
});

it.each([true,false])("경로 회사와 서버 세션으로만 전환 %s", async enabled => {
  request.mockResolvedValueOnce(enabled);
  const response = await change({ enabled, expected: !enabled, companyId: "other", actor: "forged" });
  expect(await response.json()).toEqual({ enabled });
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][0]).toBe("rpc/admin_set_signup_price_v1");
  expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ p_company:id, p_actor:admin.userId, p_enabled:enabled, p_expected:!enabled });
});

it("감사 실패·저장 불일치·미설치 RPC를 성공으로 표시하지 않는다", async () => {
  request.mockRejectedValueOnce(Error("audit failure")).mockResolvedValueOnce(false).mockRejectedValueOnce(Error("PGRST202"));
  for (const code of [409,409,503]) expect((await change({ enabled:true, expected:false })).status).toBe(code);
});

it("기본 OFF와 기존 ON, 미설치와 장애를 구별한다", async () => {
  request.mockResolvedValueOnce([]).mockResolvedValueOnce([{ open_on_signup:true }]).mockRejectedValueOnce(Error("PGRST205")).mockRejectedValueOnce(Error("offline"));
  expect(await readSignupPrice(id)).toBe(false);
  expect(await readSignupPrice(id)).toBe(true);
  expect(await readSignupPrice(id)).toBe(false);
  await expect(readSignupPrice(id)).rejects.toThrow("offline");
  expect(request.mock.calls[0][0]).toContain("company_id=eq." + id);
});

it("ON에서만 상단에 확인 생략 안내를 표시한다", () => {
  const panel = (immediate: boolean | null) => renderToStaticMarkup(<StorePriceVisibilityPanel canManage initialStores={[]} immediate={immediate} />);
  const notice = "가입 즉시 공개 중 — 확인 없이 가격이 보입니다";
  const on = panel(true);
  expect(on).toContain(notice);
  expect(on.indexOf(notice)).toBeLessThan(on.indexOf("새 매장 외식업 확인"));
  expect(on).not.toContain("직접 확인한 매장에만");
  expect(panel(false)).not.toContain(notice);
  expect(panel(null)).toContain("확인하지 못했습니다");
});
