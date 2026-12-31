import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, PUT } from "@/app/api/store/alert-settings/route";

const { member, rpc } = vi.hoisted(() => ({ member: vi.fn(), rpc: vi.fn() }));
vi.mock("@/lib/store/07-store-member-context", () => ({ getStoreMemberContext: member }));
vi.mock("@/lib/store", () => ({ supabaseRequest: rpc }));

const companyId = "00000000-0000-4000-8000-000000000001";
const storeAccountId = "00000000-0000-4000-8000-000000000002";
const url = `https://example.test/api/store/alert-settings?companyId=${companyId}&storeAccountId=${storeAccountId}`;
const prefs = { received: true, cutoff: false, departed: true };
const put = (body: unknown) => PUT(new NextRequest(url, {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
}));

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("기본 비활성 및 타 회사는 조회하지 않는다", async () => {
  for (const value of ["", storeAccountId]) {
    vi.stubEnv("STORE_OWNER_ALERT_COMPANY_IDS", value);
    expect((await GET(new NextRequest(url))).status).toBe(404);
  }
  expect(member).not.toHaveBeenCalled();
});

it("직원과 미로그인 사용자는 읽기·저장할 수 없다", async () => {
  vi.stubEnv("STORE_OWNER_ALERT_COMPANY_IDS", companyId);
  for (const actor of [null, { role: "staff" }]) {
    member.mockResolvedValue(actor);
    expect((await GET(new NextRequest(url))).status).toBe(403);
    expect((await put(prefs)).status).toBe(403);
  }
  expect(rpc).not.toHaveBeenCalled();
});

it("점주 본인 세션으로 세 가지 선택만 저장한다", async () => {
  vi.stubEnv("STORE_OWNER_ALERT_COMPANY_IDS", companyId);
  member.mockResolvedValue({ role: "owner", authUserId: "owner-a" });
  rpc.mockResolvedValue(prefs);
  for (const invalid of [{ ...prefs, p_actor: "other" }, { ...prefs, cutoff: "false" }, {}, null]) {
    expect((await put(invalid)).status).toBe(400);
  }
  expect(rpc).not.toHaveBeenCalled();
  expect(await (await put(prefs)).json()).toEqual(prefs);
  expect(member).toHaveBeenCalledWith({ companyId, storeAccountId });
  expect(JSON.parse(rpc.mock.calls[0][1].body)).toEqual({ p_company: companyId, p_store: storeAccountId, p_actor: "owner-a", p_settings: prefs });
  expect(await (await GET(new NextRequest(url))).json()).toEqual(prefs);
  expect(JSON.parse(rpc.mock.calls[1][1].body).p_settings).toBeNull();
});

it("설정 RPC 미설치만 건너뛰며 실제 오류는 숨기지 않는다", async () => {
  vi.stubEnv("STORE_OWNER_ALERT_COMPANY_IDS", companyId);
  member.mockResolvedValue({ role: "owner", authUserId: "owner-a" });
  for (const code of ["PGRST202", "42883"]) {
    rpc.mockRejectedValue(new Error(code + " function public.store_owner_alert_settings_v1"));
    expect((await GET(new NextRequest(url))).status).toBe(404);
    expect((await put(prefs)).status).toBe(404);
  }
  rpc.mockRejectedValue(new Error("42883 function public.other"));
  expect((await put(prefs)).status).toBe(503);
});
