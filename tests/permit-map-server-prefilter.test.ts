import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { listPermitLeads } from "../lib/store";
import { permitMapFilterParam } from "../lib/store/05-permit-map-filters";

const original = { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
const rows = Array.from({ length: 3001 }, (_, index) => ({
  id: `synthetic-${index}`,
  company_id: "synthetic-company",
  business_name: `합성 리드 ${index}`,
  industry_primary: index === 3000 ? "양식" : "한식",
  status: index === 3000 ? "영업" : "제외",
  score_total: 3001 - index,
  lead_period: "older",
  is_active: true,
  is_duplicate: false,
  is_target_industry: true
}));
const leadQueries: URL[] = [];

beforeAll(() => {
  process.env.SUPABASE_URL = "https://synthetic.supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "synthetic-key";
  vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/business_permit_leads")) {
      leadQueries.push(url);
      const filter = url.searchParams.get("and") || "";
      const selected = rows.filter((row) =>
        (!filter.includes('industry_primary.eq."양식"') || row.industry_primary === "양식") &&
        (!filter.includes("status.not.in.") || !["제외", "거절"].includes(row.status))
      );
      const offset = Number(url.searchParams.get("offset") || 0);
      const limit = Number(url.searchParams.get("limit") || 3000);
      return new Response(JSON.stringify(url.searchParams.get("select") === "id" ? [] : selected.slice(offset, offset + limit)), {
        headers: { "Content-Type": "application/json", "Content-Range": `0-0/${selected.length}` }
      });
    }
    return new Response("[]", { headers: { "Content-Type": "application/json" } });
  }));
});

afterAll(() => {
  if (original.url === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = original.url;
  if (original.key === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = original.key;
  vi.unstubAllGlobals();
});

it("3,000건 뒤의 활성 업종도 DB 필터 후 첫 페이지와 동일 count에 나타난다", async () => {
  const result = await listPermitLeads("synthetic-company", {
    mapStatus: "active", mapIndustries: ["양식"], targetType: "restaurant", includeOutsideSalesArea: true
  });
  expect(result.leads.map((lead) => lead.id)).toEqual(["synthetic-3000"]);
  expect(result.total).toBe(1);
  const [page, count] = leadQueries.filter((url) => url.searchParams.get("select") === "*" || url.searchParams.get("select") === "id");
  expect(page.searchParams.get("and")).toBe(count.searchParams.get("and"));
  expect(page.searchParams.get("order")).toContain("id.asc");
  expect(page.searchParams.get("company_id")).toBe("eq.synthetic-company");
  expect(page.searchParams.get("target_type")).toBe("eq.restaurant");
});

it("지도 상태의 null, 미분류와 특수문자 업종을 안전한 조건으로 묶는다", () => {
  const filter = decodeURIComponent(permitMapFilterParam("active", ["미분류", "한식,뷔페)"]) || "");
  expect(filter).toContain("status.is.null");
  expect(filter).toContain('industry_primary.eq.""');
  expect(filter).toContain("industry_primary.is.null");
  expect(filter).toContain('industry_primary.eq."한식,뷔페)"');
  expect(permitMapFilterParam()).toBeUndefined();
  expect(decodeURIComponent(permitMapFilterParam("dismissed") || "")).toContain('status.eq."제외"');
  expect(decodeURIComponent(permitMapFilterParam("rejected") || "")).toContain('status.eq."거절"');
});
