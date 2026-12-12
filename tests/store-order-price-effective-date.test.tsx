import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { StoreOrderTable, type OrderTableProduct } from "../components/storefront/store-order-table";

const row: OrderTableProduct = {
  key: "product:", productId: "product", promotionId: null, name: "합성 양파", brand: "", spec: "1kg", unit: "망",
  badge: "", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false,
  isMarketPrice: false, recentDispatchPrice: null, recentDispatchDate: null,
};

const render = (priceEffectiveDate?: string) => renderToStaticMarkup(<StoreOrderTable rows={[{ ...row, priceEffectiveDate }]}
  companyName="합성 유통" cart={{}} busy={false} pricesVisible catalogMode={false} preferences={new Map()}
  marketNotice="" onQuantity={() => undefined} onPreference={async () => undefined} quantityStepperEnabled={false}
  settingsKey="synthetic-effective-date" productCutoffLabel={() => ""} />);

it("shows only a stored agreement effective date as the price effective date", () => {
  expect(render("2026-12-04")).toContain("적용일 2026.12.04");
  expect(render()).not.toContain("적용일");
});
