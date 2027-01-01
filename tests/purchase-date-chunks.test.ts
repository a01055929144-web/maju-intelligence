import { describe, expect, it, vi } from "vitest";
import { MAX_PURCHASE_DATE_BODY_BYTES, buildPurchaseDateRows, validPurchaseDateRows, type PurchaseDateRow } from "../domains/pricing/purchase-cost-date";
import { parsePurchaseLines } from "../domains/pricing/purchase-import";
import { oversizedPurchaseDays, planPurchaseDates, purchaseSavePlan, splitPurchaseDates } from "../lib/pricing/purchase-date-chunks";

const header = { action: "save" as const, companyId: "synthetic", fileName: "합성.csv", receiptDate: "2026-03-31" };
function days(counts: number[]) {
  return counts.flatMap((count, i) => Array.from({ length: count }, (_, line) => ({
    priceDate: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), line,
  })));
}

describe("purchase date save boundaries", () => {
  it("keeps three-decimal ERP costs valid across monthly uploads and preserves the newest cost", () => {
    const monthly = [
      { dates: [["2026-10-30", 1256], ["2026-10-01", 1300]], raw: "414.285", rounded: 414.29 },
      { dates: [["2026-11-30", 1200], ["2026-11-01", 1300]], raw: "415.555", rounded: 415.56 },
      { dates: [["2026-12-28", 1250], ["2026-12-01", 1251]], raw: "416.129", rounded: 416.13 },
    ] as const;
    for (const { dates, raw, rounded } of monthly) {
      const sheet = {
        headerRowNumber: 1,
        columns: ["품목명", "단가", "날짜"].map((header, index) => ({ index, letter: "ABC"[index], header })),
        rows: dates.flatMap(([date, count]) => Array.from({ length: count }, () => ["합성 거래", raw, date]))
          .map((cells, i) => ({ rowNumber: i + 2, cells })),
      };
      const { lines } = parsePurchaseLines(sheet, { name: 0, cost: 1, purchaseDate: 2 }, "excluded");
      expect(lines).toHaveLength(sheet.rows.length);
      const linked = lines.map(line => ({ ...line, productId: "20000000-0000-4000-8000-000000000001" }));
      const rows = buildPurchaseDateRows(linked, [2, dates[0][1] + 2], []);
      const groups = splitPurchaseDates(rows, header);
      expect(groups.map(group => group.length)).toEqual(sheet.rows.length === 2500 ? [2500] : [dates[1][1], dates[0][1]]);
      expect(groups.every(group => validPurchaseDateRows(group))).toBe(true);
      expect(groups.flat().every(row => row.unitPrice === rounded && row.rawValues.includes(raw))).toBe(true);
      expect(groups.flat().filter(row => row.priceSelected).at(-1)).toMatchObject({ priceDate: dates[0][0], cost: rounded });
    }
  });

  it("orders 7,600 rows without crossing day boundaries or changing order within a day", () => {
    const rows = days([...Array(75).fill(100), 100]).reverse();
    const groups = splitPurchaseDates(rows, header);
    expect(groups.map(group => group.length)).toEqual([2500, 2500, 2500, 100]);
    expect(groups.flat()).toEqual([...rows].sort((a, b) => a.priceDate.localeCompare(b.priceDate)));
    expect(splitPurchaseDates(rows.slice(100), header)).toHaveLength(3);
    expect(splitPurchaseDates(days([2000, 501, 1000]), header).map(chunk => chunk.length)).toEqual([2000, 1501]);
  });

  it("sends a 2,501~5,000-row day alone and holds only a day over 5,000 rows (AGENTS.md 0-0-6)", () => {
    expect(splitPurchaseDates(days(Array(12).fill(2500)), header)).toHaveLength(12);
    expect(() => splitPurchaseDates(days([...Array(12).fill(2500), 1]), header)).toThrow("30,000");
    expect(splitPurchaseDates(days([2500, 2501]), header).map(chunk => chunk.length)).toEqual([2500, 2501]);
    expect(splitPurchaseDates(days([100, 4000, 100]), header).map(chunk => chunk.length)).toEqual([100, 4000, 100]);
    const plan = planPurchaseDates(days([100, 5001, 200]), header);
    expect(plan.batches.map(chunk => chunk.length)).toEqual([300]);
    expect(plan.batches.flat().map(row => row.priceDate)).not.toContain("2026-01-02");
    expect(plan.held).toEqual([{ date: "2026-01-02", rows: 5001, reason: "rows" }]);
    expect(oversizedPurchaseDays(days([100, 5001]), row => row.priceDate)).toEqual([{ date: "2026-01-02", rows: 5001, reason: "rows" }]);
  });

  it("counts UTF-8, escaped cells and envelope bytes including the UUID", () => {
    const row = { priceDate: "2026-01-01", value: '가"\n'.repeat(300_000) };
    const chunks = splitPurchaseDates([row, { ...row, priceDate: "2026-01-02" }], header);
    expect(chunks).toHaveLength(2);
    for (const rows of chunks) expect(new Blob([JSON.stringify({ ...header, rows, batchId: crypto.randomUUID() })]).size).toBeLessThanOrEqual(MAX_PURCHASE_DATE_BODY_BYTES);
    const big = planPurchaseDates([row, row, { ...row, priceDate: "2026-01-03", value: "작은 행" }], header);
    expect(big.held).toEqual([{ date: "2026-01-01", rows: 2, reason: "bytes" }]);
    expect(big.batches.flat().map(item => item.priceDate)).toEqual(["2026-01-03"]);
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
      // 12/31: 입력이 바뀐 낡은 진행 기록은 막지 않고 버린 뒤 처음부터 저장한다.
      const changed = await purchaseSavePlan(header, rows.slice(1), "synthetic");
      expect(changed.completed).toEqual([]);
      expect(changed.pendingId).toBeUndefined();
      retry.finish();
      expect(storage.size).toBe(0);
    } finally { vi.unstubAllGlobals(); }
  });
});
