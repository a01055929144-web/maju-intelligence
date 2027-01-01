import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(), capability: vi.fn(), list: vi.fn(), link: vi.fn(), resolve: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getRequestAuthScope: mocks.auth, scopeHasCapability: mocks.capability }));
vi.mock("@/lib/lead-link-reviews", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/lead-link-reviews")>();
  return { ...actual, listLeadLinkReviews: mocks.list, linkLeadCustomers: mocks.link, resolveLeadLinkReview: mocks.resolve };
});
import { GET, POST } from "../app/api/leads/link-reviews/route";
import { LeadLinkReviewError } from "../lib/lead-link-reviews";

const companyId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const leadId = "40000000-0000-4000-8000-000000000001";
const customerId = "10000000-0000-4000-8000-000000000001";

beforeEach(() => {
  vi.stubEnv("FEATURE_LEAD_LINK_REVIEWS_COMPANY_IDS", companyId);
  mocks.auth.mockResolvedValue({ ok: true, companyId, customerSession: { name: "관리자", userId: "u1" } });
  mocks.capability.mockReturnValue(true);
  mocks.list.mockResolvedValue([{ reviewType: "customer_link_review", candidates: [] }]);
  mocks.resolve.mockResolvedValue([]);
});
afterEach(() => { vi.clearAllMocks(); vi.unstubAllEnvs(); });

it("keeps GET and POST dark outside the exact company allowlist", async () => {
  vi.stubEnv("FEATURE_LEAD_LINK_REVIEWS_COMPANY_IDS", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
  expect((await GET(new NextRequest("http://localhost/api/leads/link-reviews"))).status).toBe(404);
  expect((await POST(new NextRequest("http://localhost/api/leads/link-reviews", { method: "POST", body: JSON.stringify({ leadId, customerId }) }))).status).toBe(404);
  expect(mocks.list).not.toHaveBeenCalled();
  expect(mocks.resolve).not.toHaveBeenCalled();
});

it("requires manage_sales and uses only the authenticated company", async () => {
  mocks.capability.mockReturnValue(false);
  expect((await GET(new NextRequest("http://localhost/api/leads/link-reviews"))).status).toBe(403);
  mocks.capability.mockReturnValue(true);
  const response = await GET(new NextRequest("http://localhost/api/leads/link-reviews"));
  expect(response.status).toBe(200);
  expect(mocks.list).toHaveBeenCalledWith(companyId);
});

it("passes the selected lead and customer to the atomic resolver", async () => {
  const response = await POST(new NextRequest("http://localhost/api/leads/link-reviews", {
    method: "POST", body: JSON.stringify({ leadId, customerId }),
  }));
  expect(response.status).toBe(200);
  expect(mocks.resolve).toHaveBeenCalledWith(companyId, leadId, customerId, { name: "관리자", userId: "u1" });
});

it("returns conflict without pretending the review was resolved", async () => {
  mocks.resolve.mockRejectedValue(new LeadLinkReviewError("이미 다른 거래처에 연결된 리드입니다.", 409));
  const response = await POST(new NextRequest("http://localhost/api/leads/link-reviews", {
    method: "POST", body: JSON.stringify({ leadId, customerId }),
  }));
  expect(response.status).toBe(409);
  await expect(response.json()).resolves.toMatchObject({ message: expect.stringContaining("다른 거래처") });
});

it("한 리드의 복수 거래처는 세션 회사에서만 처리하고 이전 방향·중복·빈 선택을 거부한다", async () => {
  const other = "aaaaaaaa-bbbb-4aaa-8aaa-aaaaaaaaaaaa";
  const send = (data: object) => POST(new NextRequest("http://localhost/api/leads/link-reviews", {
    method:"POST", body:JSON.stringify(data),
  }));
  for (const data of [{leadId,customerIds:[]},{leadId,customerIds:[customerId,customerId]},
    {leadIds:[leadId],customerId},{leadId,customerId,customerIds:[other]}]) expect((await send(data)).status).toBe(400);
  mocks.link.mockResolvedValueOnce(1);
  expect(await (await send({leadId,customerIds:[customerId,other],companyId:other})).json()).toEqual({ok:true,added:1});
  expect(mocks.link).toHaveBeenCalledWith(companyId,leadId,[customerId,other],expect.any(Object));
});
