import { beforeEach, describe, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../lib/store", () => ({ supabaseRequest: request }));

import { getPartnerLedger } from "../lib/business-documents";

const period = { partnerType: "customer", partnerId: "customer-1", dateFrom: "2026-12-01", dateTo: "2026-12-04" } as const;
const entry = (id: string, amount: number) => ({
  id, amount, created_at: "2026-12-03T11:00:00.000001+00:00", entry_date: "2026-12-03",
  source_document_id: "doc-1",
});

describe("partner ledger paging", () => {
  beforeEach(() => request.mockReset());

  it("reads beyond a capped response and calculates the complete balance in stable order", async () => {
    request.mockResolvedValueOnce([{ opening_balance: 100 }])
      .mockResolvedValueOnce([entry("entry-1", 6600)])
      .mockResolvedValueOnce([entry("entry-2", -500)])
      .mockResolvedValueOnce([]);

    const ledger = await getPartnerLedger("company-1", period);
    expect(ledger.openingBalance).toBe(100);
    expect(ledger.entries.map(({ id, runningBalance, source_document_id }) => [id, runningBalance, source_document_id]))
      .toEqual([["entry-1", 6700, "doc-1"], ["entry-2", 6200, "doc-1"]]);
    expect(ledger.closingBalance).toBe(6200);
    expect(request).toHaveBeenCalledTimes(4);
    for (const [path] of request.mock.calls.slice(1)) {
      expect(path).toContain("company_id=eq.company-1&partner_type=eq.customer&customer_id=eq.customer-1");
      expect(path).toContain("entry_date=gte.2026-12-01&entry_date=lte.2026-12-04&order=entry_date,created_at,id");
    }
    expect(request.mock.calls[2][0]).toContain("created_at.eq.2026-12-03T11%3A00%3A00.000001%2B00%3A00,id.gt.entry-1");
    expect(request.mock.calls[3][0]).toContain("id.gt.entry-2");
  });

  it("keeps the opening balance when there are no period entries", async () => {
    request.mockResolvedValueOnce([{ opening_balance: 500 }]).mockResolvedValueOnce([]);
    await expect(getPartnerLedger("company-1", period)).resolves.toEqual({
      openingBalance: 500, entries: [], closingBalance: 500,
    });
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("does not return a partial balance when a later page fails", async () => {
    request.mockResolvedValueOnce([{ opening_balance: 0 }])
      .mockResolvedValueOnce([entry("entry-1", 6600)])
      .mockRejectedValueOnce(new Error("page read failed"));
    await expect(getPartnerLedger("company-1", period)).rejects.toThrow("page read failed");
  });
});
