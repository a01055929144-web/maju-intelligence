import { beforeEach, describe, expect, it, vi } from "vitest";

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock("../lib/store", () => ({ supabaseRequest: request }));

import { getPartnerLedger } from "../lib/business-documents";

const period = { partnerType: "customer", partnerId: "customer-1", dateFrom: "2026-12-01", dateTo: "2026-12-04" } as const;
const entry = (id: string, amount: number) => ({
  id, amount, created_at: "2026-12-03T11:00:00.000001+00:00", entry_date: "2026-12-03",
  source_document_id: "doc-1",
});

const historical = (id: string, amount: string) => ({
  id, amount, entry_date: "2026-11-30", created_at: "2026-12-01T08:00:00.000001+00:00",
});

function ledgerPages(opening: Array<unknown[] | Error>, current: Array<unknown[] | Error>) {
  request.mockImplementation(async (path: string) => {
    const page = (path.includes("entry_date=lt.") ? opening : current).shift();
    if (page instanceof Error) throw page;
    if (!page) throw new Error("unexpected page: " + path);
    return page;
  });
}

describe("partner ledger paging", () => {
  beforeEach(() => { request.mockReset(); });

  it("reads capped opening and period pages to exhaustion in stable order", async () => {
    ledgerPages(
      [[historical("old-1", "9007199254740993")], [historical("old-2", "-9007199254740893")], []],
      [[entry("entry-1", 6600)], [entry("entry-2", -500)], []],
    );

    const ledger = await getPartnerLedger("company-1", period);
    expect(ledger.openingBalance).toBe(100);
    expect(ledger.entries.map(({ id, runningBalance, source_document_id }) => [id, runningBalance, source_document_id]))
      .toEqual([["entry-1", 6700, "doc-1"], ["entry-2", 6200, "doc-1"]]);
    expect(ledger.closingBalance).toBe(6200);

    const paths = request.mock.calls.map(([path]) => String(path));
    expect(paths).toHaveLength(6);
    for (const path of paths) {
      expect(path).toContain("company_id=eq.company-1&partner_type=eq.customer&customer_id=eq.customer-1");
      expect(path).toContain("order=entry_date,created_at,id");
      expect(path).not.toContain(".sum()");
    }
    const openingPaths = paths.filter((path) => path.includes("entry_date=lt.2026-12-01"));
    expect(openingPaths).toHaveLength(3);
    expect(openingPaths.every((path) => path.startsWith("partner_ledger_entries?select=id,entry_date,created_at,amount::text&"))).toBe(true);
    expect(openingPaths[1]).toContain("created_at.eq.2026-12-01T08%3A00%3A00.000001%2B00%3A00,id.gt.old-1");
    expect(openingPaths[2]).toContain("id.gt.old-2");
    const periodPaths = paths.filter((path) => path.includes("entry_date=gte.2026-12-01&entry_date=lte.2026-12-04"));
    expect(periodPaths).toHaveLength(3);
    expect(periodPaths[1]).toContain("created_at.eq.2026-12-03T11%3A00%3A00.000001%2B00%3A00,id.gt.entry-1");
    expect(periodPaths[2]).toContain("id.gt.entry-2");
  });

  it("returns the allocated document without changing the payment ledger entry or balance", async () => {
    ledgerPages([[historical("old-1", "6600")], []], [[{
      ...entry("receipt-1", -2000), source_document_id: null,
      payment_allocations: [{ document_id: "allocated-sale", allocated_amount: 2000 }],
    }], []]);

    const result = await getPartnerLedger("company-1", period, true);
    expect(result.entries[0]).toMatchObject({
      amount: -2000, runningBalance: 4600, source_document_id: null,
      payment_allocations: [{ document_id: "allocated-sale", allocated_amount: 2000 }],
    });
    expect(result.closingBalance).toBe(4600);
    const paths = request.mock.calls.map(([path]) => String(path));
    expect(paths.find((path) => path.includes("entry_date=gte."))).toContain(
      "payment_allocations:business_document_payment_allocations!business_document_payment_allocations_ledger_fk(document_id,allocated_amount)&company_id=eq.company-1",
    );
    expect(paths.find((path) => path.includes("entry_date=lt."))).not.toContain("payment_allocations");
  });

  it("keeps the signed opening balance when a supplier has no period entries", async () => {
    ledgerPages([[historical("old-1", "-500")], []], [[]]);
    await expect(getPartnerLedger("company-1", { ...period, partnerType: "supplier", partnerId: "supplier-1" })).resolves.toEqual({
      openingBalance: -500, entries: [], closingBalance: -500,
    });
    expect(request).toHaveBeenCalledTimes(3);
    for (const [path] of request.mock.calls) {
      expect(path).toContain("company_id=eq.company-1&partner_type=eq.supplier&supplier_id=eq.supplier-1");
      expect(path).not.toContain("payment_allocations");
    }
  });

  it.each(["opening", "period"])("does not return a partial balance when a later %s page fails", async (range) => {
    const failure = new Error("page read failed");
    ledgerPages(
      [[historical("old-1", "500")], range === "opening" ? failure : []],
      [[entry("entry-1", 6600)], range === "period" ? failure : []],
    );
    await expect(getPartnerLedger("company-1", period)).rejects.toThrow("page read failed");
  });

  it("rejects an opening balance that cannot be represented exactly in the existing response", async () => {
    ledgerPages([[historical("old-1", "9007199254740993")], []], [[]]);
    await expect(getPartnerLedger("company-1", period)).rejects.toThrow("기초잔액이 지원되는 금액 범위를 초과했습니다.");
  });

  it("rejects a period entry outside the safe integer range", async () => {
    ledgerPages([[]], [[entry("entry-1", Number.MAX_SAFE_INTEGER + 1)], []]);
    await expect(getPartnerLedger("company-1", period)).rejects.toThrow("원장 금액이 지원되는 정수 범위를 벗어났습니다.");
  });

  it.each([1, -1])("rejects an unsafe intermediate balance in direction %s even when closing would fit", async (direction) => {
    ledgerPages(
      [[historical("old-1", String(direction * Number.MAX_SAFE_INTEGER))], []],
      [[entry("entry-1", direction), entry("entry-2", -direction)], []],
    );
    await expect(getPartnerLedger("company-1", period)).rejects.toThrow("원장 잔액이 지원되는 정수 범위를 벗어났습니다.");
  });

  it("accepts exact balances at the existing numeric response boundary", async () => {
    const limit = Number.MAX_SAFE_INTEGER;
    ledgerPages([[historical("old-1", String(-limit))], []], [[entry("entry-1", limit), entry("entry-2", limit)], []]);
    const ledger = await getPartnerLedger("company-1", period);
    expect(ledger.entries.map((row) => row.runningBalance)).toEqual([0, limit]);
    expect(ledger.closingBalance).toBe(limit);
  });
});
