import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { StoreOrderDock } from "../components/store-order-dock";

it("keeps the mobile order dock flush above the bottom navigation", () => {
  const html = renderToStaticMarkup(
    <StoreOrderDock className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))]" count={2} onCart={() => undefined} onOrder={() => undefined} orderDisabled={false} total={12000} />,
  );

  expect(html).toContain("bottom-[calc(4.5rem+env(safe-area-inset-bottom))]");
  expect(html).toContain("pb-3");
  expect(html).not.toContain("pb-[calc(0.75rem+env(safe-area-inset-bottom))]");
});

it("휴대폰 주문 화면은 주문 버튼 없이 장바구니가 주 버튼(담기 → 장바구니 → 주문 확인)", () => {
  const html = renderToStaticMarkup(<StoreOrderDock count={0} onCart={() => undefined} onOrder={() => undefined} orderDisabled={false} showOrderAction={false} total={0} />);
  expect(html).not.toContain(">주문하기<");
  expect(html).toMatch(/disabled=""[^>]*>장바구니</);
  const filled = renderToStaticMarkup(<StoreOrderDock count={2} onCart={() => undefined} onOrder={() => undefined} orderDisabled={false} showOrderAction={false} total={1000} />);
  expect(filled).not.toMatch(/disabled=""[^>]*>장바구니</);
});
