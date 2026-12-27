import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

// 12/15 대표: 주문 줄은 화면 맨 아래에 붙는다. 12/28: 매장 앱 틀의 고정 메뉴가 있으면 그 바로 위(--store-bottom-nav, 없으면 0).
test("휴대폰 주문 화면의 주문 줄은 맨 아래(메뉴가 있으면 메뉴 위)에 고정된다", () => {
  const source = readFileSync("components/storefront-workspace.tsx", "utf8");
  expect(source).toContain('<div className="fixed inset-x-0 bottom-[var(--store-bottom-nav,0px)] z-20 bg-white pb-[env(safe-area-inset-bottom)]">');
  expect(source).not.toContain("storeNavShown");
  const shell = readFileSync("components/store-app-shell.tsx", "utf8");
  expect(shell).toContain("[--store-bottom-nav:calc(4.5rem+env(safe-area-inset-bottom))]");
  expect(shell).toContain("sm:[--store-bottom-nav:0px]");
});
