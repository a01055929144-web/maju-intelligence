import { describe, expect, it, vi } from "vitest";
import { MAX_PURCHASE_DATE_BODY_BYTES, type PurchaseDateRow } from "../domains/pricing/purchase-cost-date";
import { purchaseSavePlan, splitPurchaseDates } from "../lib/pricing/purchase-date-chunks";

const header = { action: "save" as const, companyId: "synthetic", fileName: "합성.csv", receiptDate: "2026-03-31" };
function days(counts: number[]) {
  return counts.flatMap((count, i) => Array.from({ length: count }, (_, line) => ({
    priceDate: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), line,
  })));
}

describe("purchase date save boundaries", () => {
  it("orders 7,600 rows without crossing day boundaries or changing order within a day", () => {
    const rows = days([...Array(75).fill(100), 100]).reverse();
    const groups = splitPurchaseDates(rows, header);
    expect(groups.map(group => group.length)).toEqual([2500, 2500, 2500, 100]);
    expect(groups.flat()).toEqual([...rows].sort((a, b) => a.priceDate.localeCompare(b.priceDate)));
    expect(splitPurchaseDates(rows.slice(100), header)).toHaveLength(3);
    expect(splitPurchaseDates(days([2000, 501, 1000]), header).map(chunk => chunk.length)).toEqual([2000, 1501]);
  });

  it("checks the full file and rejects an oversized day before the first write", () => {
    expect(splitPurchaseDates(days(Array(12).fill(2500)), header)).toHaveLength(12);
    expect(() => splitPurchaseDates(days([...Array(12).fill(2500), 1]), header)).toThrow("30,000");
    expect(() => splitPurchaseDates(days([2500, 2501]), header)).toThrow("2026-01-02");
  });

  it("counts UTF-8, escaped cells and envelope bytes including the UUID", () => {
    const row = { priceDate: "2026-01-01", value: '가"\n'.repeat(300_000) };
    const chunks = splitPurchaseDates([row, { ...row, priceDate: "2026-01-02" }], header);
    expect(chunks).toHaveLength(2);
    for (const rows of chunks) expect(new Blob([JSON.stringify({ ...header, rows, batchId: crypto.randomUUID() })]).size).toBeLessThanOrEqual(MAX_PURCHASE_DATE_BODY_BYTES);
    expect(() => splitPurchaseDates([row, row], header)).toThrow("400만");
  });

  it("resumes only the matching company and file without storing prices or raw cells", async () => {
    const storage = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
      removeItem: (k: string) => storage.delete(k),
    });
    try {
      const rows = days([2000, 2100, 2200]).map(row => ({ priceDate: row.priceDate, productName: "합성 상품" })) as PurchaseDateRow[];
      const plan = await purchaseSavePlan(header, rows, "synthetic");
      const id = crypto.randomUUID();
      plan.begin(id);
      const lostResponse = await purchaseSavePlan(header, rows, "synthetic");
      expect(lostResponse.pendingId).toBe(id);
      expect(lostResponse.completed).toHaveLength(0);
      lostResponse.confirm(id);
      expect(Array.from(storage.values()).join("")).not.toContain("합성 상품");
      const retry = await purchaseSavePlan(header, rows, "synthetic");
      expect(retry.completed).toEqual([id]);
      expect(retry.pendingId).toBeUndefined();
      const secondId = crypto.randomUUID();
      retry.begin(secondId);
      const reopened = await purchaseSavePlan(header, rows, "synthetic");
      expect(reopened.completed).toEqual([id]);
      expect(reopened.pendingId).toBe(secondId);
      expect((await purchaseSavePlan({ ...header, companyId: "other" }, rows, "synthetic")).completed).toEqual([]);
      await expect(purchaseSavePlan(header, rows.slice(1), "synthetic")).rejects.toThrow("처음 저장");
      retry.finish();
      expect(storage.size).toBe(0);
    } finally { vi.unstubAllGlobals(); }
  });
});
