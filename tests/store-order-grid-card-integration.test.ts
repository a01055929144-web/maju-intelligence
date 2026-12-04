import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("connects the compact grid card to the storefront cart", () => {
  const source = readFileSync("components/storefront-workspace.tsx", "utf8");
  expect(source).toContain("<StoreOrderGridCard");
  expect(source).toContain("quantity={cart[line.key] ?? 0}");
  expect(source).toContain("onQuantity={setQuantity}");
  expect(source).toContain("recentOrderDate={recentOrderDate(line)}");
  expect(source).toContain("<StoreOrderQuantityInput name={line.name}");
  expect(source).toContain("onQuantity={value => setQuantity(line, value)}");
});
