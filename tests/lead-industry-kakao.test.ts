import { afterEach, describe, expect, it, vi } from "vitest";

const leads = [
  { id: "00000000-0000-4000-8000-000000000001", business_name: "표본 중국집", address: null, latitude: null, longitude: null, industry_raw: "중국식", industry_primary: "중국식", industry_tags: [], is_target_industry: true, kakao_place_url: null, kakao_category_name: null },
  { id: "00000000-0000-4000-8000-000000000002", business_name: "표본 이자카야", address: null, latitude: null, longitude: null, industry_raw: "일식", industry_primary: "일식", industry_tags: [], is_target_industry: true, kakao_place_url: "https://place.map.kakao.com/1", kakao_category_name: "음식점 > 술집 > 일본식주점" },
  { id: "00000000-0000-4000-8000-000000000003", business_name: "표본 한식", address: null, latitude: null, longitude: null, industry_raw: "한식", industry_primary: "한식", industry_tags: [], is_target_industry: true, kakao_place_url: null, kakao_category_name: null }
];

function stubSupabase() {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role");
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method || "GET", body: typeof init?.body === "string" ? init.body : undefined });
    if (url.includes("business_permit_leads?select=")) return new Response(JSON.stringify(leads), { status: 200, headers: { "content-type": "application/json" } });
    return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
  });
  return calls;
}

describe("runLeadIndustryBatch reclassify", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("dry run counts changes without writing", async () => {
    const calls = stubSupabase();
    const { runLeadIndustryBatch } = await import("../lib/lead-industry-kakao");
    const result = await runLeadIndustryBatch({ companyId: "00000000-0000-4000-8000-0000000000c1", mode: "reclassify", apply: false });
    expect(result).toMatchObject({ read: 3, changed: 2, nextCursor: null });
    expect(result.samples.map((sample) => sample.after).sort()).toEqual(["주점", "중식"]);
    expect(calls.filter((call) => call.method !== "GET")).toHaveLength(0);
  });

  it("backs up then updates only changed leads in its own company", async () => {
    const calls = stubSupabase();
    const { runLeadIndustryBatch } = await import("../lib/lead-industry-kakao");
    await runLeadIndustryBatch({ companyId: "00000000-0000-4000-8000-0000000000c1", mode: "reclassify", apply: true });
    const writes = calls.filter((call) => call.method !== "GET");
    expect(writes[0].url).toContain("lead_industry_backup_20261215");
    expect(JSON.parse(writes[0].body || "[]")).toHaveLength(2);
    const patches = writes.filter((call) => call.method === "PATCH");
    expect(patches).toHaveLength(2);
    expect(patches.every((call) => call.url.includes("company_id=eq.00000000-0000-4000-8000-0000000000c1"))).toBe(true);
    expect(calls[0].url).toContain("company_id=eq.00000000-0000-4000-8000-0000000000c1");
  });
});
