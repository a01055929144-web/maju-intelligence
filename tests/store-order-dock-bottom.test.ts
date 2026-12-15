import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// 12/15 대표 휴대폰 확인: 주문 화면에는 아래 매장 메뉴가 없으므로 주문 줄이 화면 맨 아래에 붙어야 한다.
test("휴대폰 주문 화면의 주문 줄은 맨 아래(bottom-0)에 고정된다", () => {
  const source = readFileSync("components/storefront-workspace.tsx", "utf8");
  expect(source).toContain('<div className="fixed inset-x-0 bottom-0 z-20 bg-white pb-[env(safe-area-inset-bottom)]">');
  expect(source).not.toContain("storeNavShown");
});
