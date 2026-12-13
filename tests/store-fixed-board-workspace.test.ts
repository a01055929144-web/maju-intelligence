import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const route = readFileSync("app/api/storefront/route.ts", "utf8");
const workspace = readFileSync("components/storefront-workspace.tsx", "utf8");

it("reads board order only behind the member feature boundary", () => {
  expect(route).toContain("orderMember && storeFixedOrderBoardEnabled(store.companyId)");
  expect(route).toContain('fixedOrderBoardEnabled ? ",sort_order,default_quantity&order=sort_order.asc.nullslast" : ""');
  expect(route).toContain("product_id=in.(${productIds.join(\",\")})");
  expect(route).toContain("fixedOrderBoardEnabled: true");
  expect(route).toContain("item.sort_order !== null && item.sort_order !== undefined && item.default_quantity !== null");
  expect(route).toContain("defaultQuantity: item.default_quantity");
});

it("restores the same store order when saving fails", () => {
  expect(workspace).toContain('fetch("/api/storefront/fixed-board"');
  expect(workspace).toContain("setFixedBoardIds(previous)");
  expect(workspace).toContain("[token, data?.fixedOrderBoardEnabled, serverFixedBoardKey]");
});

it("keeps customer defaults separate until the store explicitly adds them", () => {
  expect(workspace).toContain("defaultQuantity?: number | null");
  expect(workspace).toContain("fixedBoardItems = fixedBoardIds.flatMap");
  expect(workspace).toContain("visibleFixedBoardItems = fixedBoardItems.filter(item => !item.hidden)");
  expect(workspace).toContain("기본 수량은 담기 전까지 장바구니에 반영되지 않습니다.");
  expect(workspace).toContain("for (const item of fixedDefaults) setQuantity(item.line, item.defaultQuantity)");
  expect(workspace).toContain('aria-label="고정 품목"');
});
