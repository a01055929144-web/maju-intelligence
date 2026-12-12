import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("CC-35-2: the document editor registers promotions without leaving its draft", () => {
  const doc = readFileSync("components/pricing-documents-workspace.tsx", "utf8");
  expect(doc).toContain("onOpenLibrary={setPromotionBasketKind}");
  expect(doc).toContain("<PricingPromotionBasket");
  expect(doc).toContain("await addPromotions(fresh.filter");
  expect(doc).not.toContain('window.open("/revenue/pricing/promotions?add=1"');
  expect(doc).toContain('window.addEventListener("focus", refresh)');
});
