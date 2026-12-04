import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = readFileSync("components/storefront-workspace.tsx", "utf8");

it("connects the desktop grid card to the storefront-owned cart boundaries", () => {
  expect(source).toContain("<StoreOrderGridCard");
  expect(source).toContain("quantity={cart[line.key] ?? 0}");
  expect(source).toContain("onQuantity={setQuantity}");
  expect(source).toContain("cutoffPassed={productCutoffPassed(line)}");
  expect(source).toContain("promotionLimitReached={Boolean(promotionState(line)");
  expect(source).toContain("recentOrderDate={recentOrderDate(line)}");
});
