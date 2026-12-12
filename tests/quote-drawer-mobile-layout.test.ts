import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("components/map/quote-drawer.tsx", "utf8");

describe("staff quote drawer responsive item editor", () => {
  it("keeps the expanded table on desktop and reuses cards on mobile", () => {
    expect(source).toContain('isExpanded ? <div className="hidden overflow-x-auto md:block">');
    expect(source).toContain('className={`divide-y divide-slate-100 ${isExpanded ? "md:hidden" : ""}`}');
    expect(source).toContain('aria-label="견적 품목 카드 편집"');
    expect(source).toContain('grid grid-cols-3 gap-2');
    expect(source).toContain('규격·단위는 확장 보기에서 편집');
  });

  it("does not change the quote calculations or print table", () => {
    expect(source).toContain("calculateQuoteLine(row).expectedProfit");
    expect(source).toContain("calculateQuoteTotals(rows)");
    expect(source).toContain('<table><thead><tr><th>상품명</th><th>규격·단위</th>');
    expect(source).toContain('className="mt-6 w-full border-collapse text-left text-xs"');
  });
});
