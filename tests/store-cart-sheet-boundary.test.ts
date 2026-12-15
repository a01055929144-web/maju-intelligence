import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const source = readFileSync("components/storefront-workspace.tsx", "utf8");

it("closes the store cart sheet without clearing the storefront cart", () => {
  // 12/15 대표: 장바구니는 주문 화면 위로 아래에서 올라오는 큰 창(닫으면 주문 화면으로, 담은 품목 유지).
  expect(source).toContain('<BottomSheet height="large" mode={sharedConflict || deliverySheet ? "docked" : "modal"} onClose={() => setCheckoutStep("order")} title="장바구니">');
  expect(source).toContain("<StorefrontCartLines lines={selected} quantities={cart}");
  expect(source).not.toContain('onClose={() => setCart({})}');
});
