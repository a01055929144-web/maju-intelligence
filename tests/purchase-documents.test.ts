import { afterEach, describe, expect, it, vi } from "vitest";

describe("ERP-19 purchase document windows", () => {
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS; });

  it("groups upload dates into windows of at most three days", async () => {
    const { purchaseDocumentWindows } = await import("../lib/pricing/purchase-documents");
    expect(purchaseDocumentWindows(["2026-10-03", "2026-10-01", "2026-10-02", "2026-10-02", "2026-10-07", "bad"]))
      .toEqual([{ from: "2026-10-01", to: "2026-10-03" }, { from: "2026-10-07", to: "2026-10-07" }]);
    expect(purchaseDocumentWindows([])).toEqual([]);
  });

  it("splits a backfill range into three-day windows", async () => {
    const { purchaseDocumentRangeWindows } = await import("../lib/pricing/purchase-documents");
    expect(purchaseDocumentRangeWindows("2026-10-30", "2026-11-05")).toEqual([
      { from: "2026-10-30", to: "2026-11-01" }, { from: "2026-11-02", to: "2026-11-04" }, { from: "2026-11-05", to: "2026-11-05" }]);
    expect(purchaseDocumentRangeWindows("2026-11-05", "2026-11-01")).toEqual([]);
  });

  it("is off unless the company is on the allowlist", async () => {
    const { purchaseDocumentsEnabled } = await import("../lib/pricing/purchase-documents");
    expect(purchaseDocumentsEnabled("company-1")).toBe(false);
    process.env.FEATURE_PURCHASE_DOCUMENTS_COMPANY_IDS = "company-2, company-1";
    expect(purchaseDocumentsEnabled("company-1")).toBe(true);
  });

  it("retries a failed window day by day and reports days that still fail", async () => {
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-key";
    const calls: Array<{ from: string; to: string }> = [];
    vi.stubGlobal("fetch", vi.fn(async (_input: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      calls.push({ from: body.p_from, to: body.p_to });
      if (body.p_from !== body.p_to || body.p_from === "2026-10-02") return new Response("timeout", { status: 500 });
      return new Response(JSON.stringify({ documents_created: 2, documents_cancelled: 1, drafts_deleted: 0, lines_posted: 10, inventory_pending_lines: 1,
        skipped: { unmapped_supplier: 0, tax_unknown: 1, locked: 0, no_match: 0, zero_amount: 0 },
        samples: { unmapped_supplier: [], tax_unknown: [{ date: body.p_from, supplier: "합성", lines: 1 }], locked: [], no_match: [], zero_amount: [] } }), { status: 200, headers: { "Content-Type": "application/json" } });
    }));
    const { postPurchaseDocuments } = await import("../lib/pricing/purchase-documents");
    const summary = await postPurchaseDocuments("company-1", [{ from: "2026-10-01", to: "2026-10-03" }], "합성 담당");
    expect(calls).toEqual([{ from: "2026-10-01", to: "2026-10-03" }, { from: "2026-10-01", to: "2026-10-01" }, { from: "2026-10-02", to: "2026-10-02" }, { from: "2026-10-03", to: "2026-10-03" }]);
    expect(summary).toMatchObject({ documentsCreated: 4, documentsCancelled: 2, linesPosted: 20, inventoryPendingLines: 2, failedWindows: [{ from: "2026-10-02", to: "2026-10-02" }] });
    expect(summary.skipped.tax_unknown).toBe(2);
    expect(summary.samples.tax_unknown).toHaveLength(2);
  });
});
