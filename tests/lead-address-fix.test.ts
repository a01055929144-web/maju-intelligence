import { beforeEach, expect, it, vi } from "vitest";
import { GET, PATCH, POST } from "@/app/api/admin/leads/fix-address/route";

const mock = vi.hoisted(() => ({ session: vi.fn(), db: vi.fn(), geo: vi.fn(), dong: vi.fn(), audit:vi.fn() }));
vi.mock("@/lib/store", () => ({ writeAdminAuditLog:mock.audit }));
vi.mock("@/lib/auth", () => ({ getAdminSession: mock.session }));
vi.mock("@/lib/store/00-core", () => ({ supabaseRequest: mock.db }));
vi.mock("@/lib/kakao-address-geocode", () => ({ geocodeAddress: mock.geo }));
vi.mock("@/lib/kakao-region-dong", () => ({ lookupAdministrativeDong: mock.dong }));

const companyId = "a".repeat(8) + "-aaaa-4aaa-8aaa-" + "a".repeat(12);
const row = { id: companyId.replace(/^a/, "b"), business_name: "합성 매장", address: "fixture-old", latitude: null, longitude: null, administrative_dong: null, updated_at: "2026-01-01T00:00:00Z" };
const url = "http://localhost/api/admin/leads/fix-address";
beforeEach(() => {
  vi.resetAllMocks();
  mock.session.mockResolvedValue({});
  mock.geo.mockResolvedValue({ lat: 35, lng: 127 });
  mock.dong.mockResolvedValue("합성동");
});

async function input() {
  mock.db.mockResolvedValueOnce([{ id:companyId, name:"fixture", business_permit_leads:[{count:26}] }]).mockResolvedValueOnce([row]);
  const result = await (await GET(new Request(url + "?companyId=" + companyId + "&page=2"))).json();
  expect(result).toMatchObject({ total:26, page:2, pageSize:25 });
  expect(mock.db.mock.calls[1][0]).toContain("limit=25&offset=25");
  return { companyId, leadId:row.id, revision:result.items[0].revision, address:"fixture-new", immediate:true };
}

it("rejects unauthenticated requests before reading", async () => {
  mock.session.mockResolvedValue(null);
  for (const handler of [GET, POST, PATCH]) expect((await handler(new Request(url))).status).toBe(401);
  expect(mock.db).not.toHaveBeenCalled();
});

it("returns counts only without a company", async () => {
  mock.db.mockResolvedValueOnce([]);
  expect(await (await GET(new Request(url))).json()).toMatchObject({items:[], total:0});
  expect(mock.db).toHaveBeenCalledTimes(1);
});

it("scopes lookup to the requested company", async () => {
  const body = await input();
  const other = companyId.replace(/^a/, "c");
  mock.db.mockResolvedValueOnce([]);
  expect((await POST(new Request(url,{method:"POST",body:JSON.stringify({...body,companyId:other})}))).status).toBe(404);
  expect(mock.db.mock.calls[2][0]).toContain("company_id=eq." + other);
  expect(mock.geo).not.toHaveBeenCalled();
});

it.each([null, "합성구"])("preserves the original when dong lookup fails or returns a district (%s)", async dong => {
  const body = await input();
  mock.db.mockResolvedValueOnce([row]);
  mock.dong.mockResolvedValue(dong);
  expect(await (await PATCH(new Request(url,{method:"PATCH",body:JSON.stringify(body)}))).json()).toEqual({status:"failed",revision:body.revision});
  expect(mock.db).toHaveBeenCalledTimes(3);
});

it.each([POST, PATCH])("checks the conditional write result", async handler => {
  const body = await input();
  mock.db.mockResolvedValueOnce([row]).mockResolvedValueOnce(handler === POST ? [] : [{...row,latitude:35,longitude:127,administrative_dong:"합성동"}]);
  const response = await handler(new Request(url,{method:handler === POST ? "POST":"PATCH",body:JSON.stringify(body)}));
  expect(mock.geo).toHaveBeenCalledWith(handler === POST ? row.address : body.address);
  const [path, options] = mock.db.mock.calls[3];
  expect(path).toContain("updated_at=eq.");
  expect(path).not.toContain("fixture");
  expect(JSON.parse(options.body)).toMatchObject({latitude:35,longitude:127,administrative_dong:"합성동"});
  expect(response.status).toBe(handler === POST ? 409 : 200);
  expect(mock.audit).toHaveBeenCalledTimes(handler === POST ? 0 : 1);
  expect(JSON.stringify(mock.audit.mock.calls)).not.toContain("fixture");
});

it("주소 저장은 다음 회차에 찾도록 기존 좌표와 행정동을 비우고 감사를 남긴다", async () => {
  const body = await input();
  mock.db.mockResolvedValueOnce([row]).mockResolvedValueOnce([{...row,address:body.address}]);
  const response = await PATCH(new Request(url, { method:"PATCH", body:JSON.stringify({...body,immediate:false}) }));
  expect(await response.json()).toMatchObject({status:"saved"});
  expect(JSON.parse(mock.db.mock.calls[3][1].body)).toMatchObject({
    address:body.address,latitude:null,longitude:null,administrative_dong:null
  });
  expect(mock.geo).not.toHaveBeenCalled();
  expect(mock.audit).toHaveBeenCalledWith(expect.objectContaining({action:"lead_address_fixed", companyId, targetId:row.id}));
});

it("이미 바뀐 주소는 다시 쓰지 않는다", async () => {
  const body = await input();
  mock.db.mockResolvedValueOnce([{...row,address:"fixture-changed"}]);
  expect((await PATCH(new Request(url,{method:"PATCH",body:JSON.stringify(body)}))).status).toBe(409);
  expect(mock.db).toHaveBeenCalledTimes(3);
  expect(mock.audit).not.toHaveBeenCalled();
});

it("주소 없음도 회사별 집계와 목록을 같은 조건으로 제한한 뒤 페이지를 나눈다", async () => {
  mock.db.mockResolvedValueOnce([{ id: companyId, name: "fixture", business_permit_leads: [{ count: 26 }] }])
    .mockResolvedValueOnce([{ ...row, address: null }]);
  const response = await GET(new Request(url + "?companyId=" + companyId + "&page=2&group=empty"));
  expect(await response.json()).toMatchObject({ total: 26, items: [{ address: "" }] });
  for (const [path] of mock.db.mock.calls) {
    expect(decodeURIComponent(path)).toContain('and=(or(latitude.is.null,longitude.is.null,administrative_dong.is.null,administrative_dong.eq.""),or(address.is.null,address.match.^[[:space:]]*$))');
    expect(path).toContain("merged_into_lead_id=is.null");
  }
  expect(mock.db.mock.calls[1][0]).toContain("limit=25&offset=25");
});
