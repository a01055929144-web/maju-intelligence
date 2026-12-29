import { afterEach, describe, expect, it, vi } from "vitest";

const company = "00000000-0000-4000-8000-0000000000c1";
const account = "00000000-0000-4000-8000-0000000000a1";
const customer = "00000000-0000-4000-8000-0000000000b1";
const template = "00000000-0000-4000-8000-0000000000e1";

function stub(content: Record<string, unknown>, patched: unknown[] = [{ id: customer }]) {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role");
  const calls: Array<{ url: string; method: string; body?: string }> = [];
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = decodeURIComponent(String(input));
    calls.push({ url, method: init?.method || "GET", body: typeof init?.body === "string" ? init.body : undefined });
    if (url.includes("store_owner_activation_requests")) return json([{ document_id: "00000000-0000-4000-8000-0000000000d1", document_version_id: "00000000-0000-4000-8000-0000000000d2" }]);
    if (url.includes("store_accounts?")) return json([{ customer_id: customer }]);
    if (url.includes("pricing_document_versions")) return json([{ content }]);
    if (url.includes("margin_templates")) return json([{ id: template }]);
    if (url.includes("normalized_customers")) return json(patched);
    return json([]);
  });
  return calls;
}

describe("카탈로그 링크로 가입하면 그 카탈로그 지정", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("sets the document's catalog only when the store has none", async () => {
    const calls = stub({ marginTemplateId: template });
    const { assignSignupCatalog } = await import("../lib/pricing/catalog-signup");
    expect(await assignSignupCatalog({ companyId: company, storeAccountId: account })).toBe(template);
    const patch = calls.find((call) => call.method === "PATCH")!;
    expect(patch.url).toContain(`company_id=eq.${company}`);
    expect(patch.url).toContain("margin_template_id=is.null");
    expect(JSON.parse(patch.body!)).toEqual({ margin_template_id: template });
  });

  it("does nothing for a document without a catalog", async () => {
    const calls = stub({});
    const { assignSignupCatalog } = await import("../lib/pricing/catalog-signup");
    expect(await assignSignupCatalog({ companyId: company, storeAccountId: account })).toBeNull();
    expect(calls.some((call) => call.method === "PATCH")).toBe(false);
  });
});
