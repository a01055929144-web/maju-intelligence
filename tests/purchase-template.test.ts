import { describe, expect, it } from "vitest";
import { buildPurchaseTemplateCsv } from "../application/pricing/purchase-template";
import { buildPurchaseSheet, parsePurchaseLines, suggestPurchaseMapping } from "../domains/pricing/purchase-import";

describe("purchase template", () => {
  const csv = buildPurchaseTemplateCsv();
  it("keeps the UTF-8 BOM so Excel shows Korean", () => expect(csv.charCodeAt(0)).toBe(0xfeff));
  it("is header only: 8 cells, 0 data rows", () => {
    const lines = csv.slice(1).split("\r\n");
    expect(lines).toHaveLength(1);
    expect(lines[0].split(",")).toHaveLength(8);
  });
  it("is recognised column-by-column with no manual mapping and dated rows read back", () => {
    const header = csv.slice(1).split(",").map((cell) => cell.slice(1, -1));
    const sheet = buildPurchaseSheet([header, ["", "합성 양파", "1KG", "KG", "", "2500", "2026-12-07", "3"]]);
    const mapping = suggestPurchaseMapping(sheet);
    expect(mapping).toMatchObject({ name: 1, cost: 5, purchaseDate: 6, quantity: 7 });
    const { lines, dateIssues } = parsePurchaseLines(sheet, mapping, "excluded");
    expect(dateIssues).toEqual([]);
    expect(lines[0]).toMatchObject({ purchaseDate: "2026-12-07", quantity: 3, cost: 2500 });
  });
});
