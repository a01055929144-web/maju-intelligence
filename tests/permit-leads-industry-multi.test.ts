import { afterEach, describe, expect, it, vi } from "vitest";

describe("listPermitLeads multiple industries", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("sends one OR filter for several industries", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response("[]", { status: 200, headers: { "content-range": "0-0/0", "content-type": "application/json" } });
    });
    const { listPermitLeads } = await import("../lib/store");
    await listPermitLeads("company-1", { industries: ["한식", "분식"], skipTotal: true, includeOutsideSalesArea: true });
    const listUrl = decodeURIComponent(urls.find((url) => url.includes("business_permit_leads?select=*")) || "");
    expect(listUrl).toContain('industry_primary.eq."한식"');
    expect(listUrl).toContain('industry_primary.eq."분식"');
    expect(listUrl).not.toContain("industry_primary=eq.");
  });
});
