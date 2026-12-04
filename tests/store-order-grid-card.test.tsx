import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { StoreOrderGridCard } from "../components/storefront/store-order-grid-card";

it("keeps the grid quantity editable beside the product and price", () => {
  const html = renderToStaticMarkup(<StoreOrderGridCard
    line={{ key: "line-1", productId: "product-1", promotionId: null, name: "합성 양파", brand: "", spec: "10kg", unit: "망", badge: "행사", documentKind: "sheet", taxType: "exempt", unitPrice: 12000, priceEffectiveDate: "2026-12-04", priceIncludesTax: true, isMarketPrice: false, recentDispatchPrice: null, recentDispatchDate: null }}
    quantity={1.234} busy={false} pricesVisible catalogMode={false} marketNotice="" preference={{ isFavorite: false, isHidden: false }} stepperEnabled
    cutoffPassed={false} promotionLimitReached={false} cutoffLabel="" recentOrderDate="12.03" onQuantity={() => undefined} onPreference={async () => undefined} />);
  expect(html).toContain('aria-label="합성 양파 수량"');
  expect(html).toContain('value="1.234"');
  expect(html).toContain("12,000");
  expect(html).toContain("10kg");
  expect(html).toContain("단가표");
  expect(html).toContain('aria-label="합성 양파 즐겨찾기"');
  expect(html).toContain("최근 주문 12.03");
  expect(html).toContain("적용일 2026.12.04");
});
