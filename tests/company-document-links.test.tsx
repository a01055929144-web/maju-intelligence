import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { SalesLinkSheetPicker } from "@/components/company-document-links";

const sheet = "00000000-0000-4000-8000-0000000000d1";
const quote = "00000000-0000-4000-8000-0000000000d2";

describe("단가표·견적서 링크 (2026-12-14 링크 정리)", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

  it("lists every published sheet and quote, one row per document", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role");
    const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      const url = decodeURIComponent(String(input));
      urls.push(url);
      if (url.includes("pricing_documents?")) return json([
        { id: sheet, kind: "sheet", content: { title: "이번 달 단가표" }, updated_at: "2026-12-14T00:00:00Z" },
        { id: quote, kind: "quote", content: { title: "" }, updated_at: "2026-12-13T00:00:00Z" }
      ]);
      if (url.includes("pricing_document_versions?")) return json([{ id: "v-sheet", document_id: sheet, version: 8 }, { id: "v-quote", document_id: quote, version: 1 }]);
      if (url.includes("pricing_document_share_links")) return json([]);
      return json([]);
    });
    const { companyDocumentLinkItems } = await import("@/lib/pricing/company-links");
    const items = await companyDocumentLinkItems("00000000-0000-4000-8000-0000000000c1", sheet);
    expect(items.map((item) => [item.kind, item.title, item.isDefault, item.link])).toEqual([
      ["sheet", "이번 달 단가표", true, null],
      ["quote", "견적서", false, null]
    ]);
    expect(urls.find((url) => url.includes("pricing_documents?"))).toContain("kind=in.(sheet,quote)");
  });

  it("puts the sales-link sheet picker in plain words", () => {
    const html = renderToStaticMarkup(<SalesLinkSheetPicker defaultDocumentId={sheet} defaultPinned={false} documents={[{ id: sheet, title: "이번 달 단가표" }]} />);
    expect(html).toContain("영업 링크에서 보여 줄 단가표");
    expect(html).toContain("가장 최근 게시한 단가표");
  });
});
