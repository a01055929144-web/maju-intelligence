import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { moveFixedBoardItem, StoreFixedBoardOrderList } from "../components/storefront/store-fixed-board-order-list";

it("uses one product ID order for drag and directional moves", () => {
  const order = ["a", "b", "c"];
  expect(moveFixedBoardItem(order, "a", "c")).toEqual(["b", "c", "a"]);
  expect(moveFixedBoardItem(order, "c", "b")).toEqual(["a", "c", "b"]);
  expect(moveFixedBoardItem(order, "missing", "b")).toBe(order);
  expect(order).toEqual(["a", "b", "c"]);
});

it("offers a drag handle, keyboard guidance, remove action, and 44px directional buttons", () => {
  const html = renderToStaticMarkup(<StoreFixedBoardOrderList items={[{ productId: "a", name: "합성 양파", detail: "10kg" }, { productId: "b", name: "합성 대파" }]} onOrderChange={() => undefined} onRemove={() => undefined} />);
  expect(html).toContain('aria-label="합성 양파 순서 이동"');
  expect(html).toContain('aria-label="합성 양파 아래로"');
  expect(html).toContain('aria-label="합성 대파 위로"');
  expect(html).toContain('aria-label="합성 양파 발주판에서 빼기"');
  expect(html).toContain("min-h-11 min-w-11");
  expect(html).toContain("키보드 화살표");
});
