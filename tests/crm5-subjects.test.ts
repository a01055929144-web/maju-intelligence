import { NextRequest } from "next/server";
import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { createHmac } from "node:crypto";
const mock = vi.hoisted(() => ({ scope: vi.fn(), permission: vi.fn(), request: vi.fn() }));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mock.scope, scopeHasCapability: mock.permission }));
vi.mock("@/lib/store", () => ({ supabaseRequest: mock.request }));
import { GET, POST, PUT, DELETE } from "../app/api/crm/subjects/[kind]/[id]/route";

const co = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const actor = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const context = (kind = "store-inquiry") => ({ params: Promise.resolve({ id, kind }) });
const request = (method = "GET", body?: object) => new NextRequest("http://localhost/api/crm/subjects/store-inquiry/" + id, {
  method, body: JSON.stringify(body),
});
beforeEach(() => {
  vi.stubEnv("FEATURE_CRM_SUBJECTS_COMPANY_IDS", co);
  vi.stubEnv("FEATURE_STORE_INQUIRY_COMPANY_IDS", co);
  mock.scope.mockResolvedValue({ ok:true, companyId:co, role:"customer", customerSession:{ userId:actor } });
  mock.permission.mockReturnValue(true);
  mock.request.mockResolvedValue({ enabled:true });
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
it("OFF·권한·세션과 관리자 쓰기를 조회 전에 차단한다", async () => {
  mock.scope.mockResolvedValueOnce({ok:false});
  expect((await GET(request(),context())).status).toBe(401);
  mock.permission.mockReturnValueOnce(false);
  expect((await GET(request(),context())).status).toBe(403);
  mock.scope.mockResolvedValueOnce({ok:true,role:"admin",companyId:co,adminSession:{userId:actor}});
  expect((await POST(request("POST",{body:"합성"}),context())).status).toBe(403);
  vi.stubEnv("FEATURE_CRM_SUBJECTS_COMPANY_IDS", "");
  expect((await GET(request(),context())).status).toBe(404);
  expect(mock.request).not.toHaveBeenCalled();
});
it("위조 실행자·타사 범위 입력·미동의·빈 메모를 거부한다", async () => {
  for (const body of [{body:"합성",actor},{body:"합성",companyId:co},{body:" "},{body:"가".repeat(2001)}]) {
    expect((await POST(request("POST",body),context())).status).toBe(400);
  }
  expect((await PUT(request("PUT",{method:"manual",customerId:id}),context())).status).toBe(400);
  expect((await DELETE(request("DELETE",{}),context())).status).toBe(400);
  expect(mock.request).not.toHaveBeenCalled();
});
it("세션 값만 사용하며 RPC 미설치·경합·오류를 구분한다",async()=>{
  const body={method:"manual",customerId:id,consent:true};
  expect((await PUT(request("PUT",body),context())).status).toBe(200);
  expect(JSON.parse(mock.request.mock.calls[0][1].body)).toEqual({p_actor:actor,p_company:co,p_kind:"store-inquiry",p_source:id,p_op:"link",p_method:"manual",p_customer:id,p_consent:true});
  mock.request.mockRejectedValueOnce(new Error("PGRST202")).mockRejectedValueOnce(new Error("crm_conflict")).mockRejectedValueOnce(new Error("timeout"));
  expect(await (await GET(request(),context())).json()).toEqual({enabled:false});
  expect((await DELETE(request("DELETE",{linkId:id}),context())).status).toBe(409);
  expect((await GET(request(),context())).status).toBe(503);
});
it("제휴 키를 서버에서만 계산하고 다른 회사 연락처를 반환하지 않는다",async()=>{
  const secret="synthetic-only".repeat(4);
  vi.stubEnv("FEATURE_PARTNER_NETWORK_COMPANY_IDS",co+","+actor);
  vi.stubEnv("PARTNER_STORE_KEY_SECRET",secret);
  const phone="0".repeat(10);
  mock.request.mockResolvedValueOnce([{contact_phone:phone,source_company_id:actor}]);
  const response=await GET(request(),context("partner-referral"));
  expect(response.status).toBe(200);
  expect(mock.request.mock.calls[0][0]).toContain("target_company_id=eq."+co);
  expect(JSON.parse(mock.request.mock.calls[1][1].body).p_store_key).toBe(createHmac("sha256",secret).update("partner-store:"+phone).digest("hex"));
  expect(await response.text()).not.toContain(phone);
});
