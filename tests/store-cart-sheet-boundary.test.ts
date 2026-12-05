import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = readFileSync("components/storefront-workspace.tsx", "utf8");

it("closes the store cart sheet without clearing the storefront cart", () => {
  expect(source).toContain('<BottomSheet aboveBottomNav height="medium" mode="docked" onClose={() => setCheckoutStep("order")} safeAreaPadding={false} title="장바구니">');
  expect(source).toContain("<StorefrontCartLines lines={selected} quantities={cart}");
  expect(source).not.toContain('onClose={() => setCart({})}');
});
