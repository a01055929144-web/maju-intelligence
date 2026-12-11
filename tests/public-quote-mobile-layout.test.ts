import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const page = readFileSync("app/quote/[token]/page.tsx", "utf8");

describe("public quote responsive item layout", () => {
  it("uses cards on mobile without changing the desktop and print table", () => {
    expect(page).toContain('aria-label="견적 품목"');
    expect(page).toContain('className="mt-6 space-y-2 md:hidden print:hidden"');
    expect(page).toContain("수량 × 단가");
    expect(page).toContain('className="mt-6 hidden md:block print:block"');
    expect(page).not.toContain("min-w-[620px]");
  });

  it("keeps the stored quote amounts and tax summary as display-only values", () => {
    expect(page).toContain("formatWon(item.salesUnitPrice)");
    expect(page).toContain("formatWon(item.amount)");
    expect(page).toContain("formatWon(quote.taxableSupplyAmount)");
    expect(page).toContain("formatWon(quote.exemptSupplyAmount)");
    expect(page).toContain("formatWon(quote.taxAmount)");
    expect(page).toContain("formatWon(quote.total)");
  });
});
