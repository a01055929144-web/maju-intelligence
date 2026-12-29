import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CommonDataTable } from "../components/common-data-table";
import { StoreOrderTable, type OrderTableProduct } from "../components/storefront/store-order-table";

it("keeps store order rows compact and shows confirmed source badges", () => {
  const row: OrderTableProduct = {
    key: "product:promotion", productId: "product", promotionId: "promotion", name: "합성 양파", brand: "", spec: "1kg", unit: "망",
    badge: "행사", documentKind: "quote", taxType: "exempt", unitPrice: 12000, priceIncludesTax: false,
    isMarketPrice: false, recentDispatchPrice: null, recentDispatchDate: null,
  };
  const html = renderToStaticMarkup(<StoreOrderTable rows={[row]} companyName="합성 유통" cart={{ [row.key]: 1 }} busy={false}
    pricesVisible catalogMode={false} preferences={new Map()} marketNotice="" onQuantity={() => undefined}
    onPreference={async () => undefined} quantityStepperEnabled={false} settingsKey="synthetic-store-order"
    productCutoffLabel={() => ""} recentOrderDate={() => "2026. 12. 03."} />);
  expect(html).toContain("합성 양파");
  expect(html).toContain("행사");
  expect(html).toContain("견적서");
  expect(html).toContain("h-8");
  expect(html).not.toContain('aria-label="줄 높이"');
  expect(html).toContain("최근 주문 2026. 12. 03.");
});

it("fixes ordinary common tables to compact rows without a density toggle", () => {
  const html = renderToStaticMarkup(<CommonDataTable columns={[{ key: "name", label: "이름", value: (row: { name: string }) => row.name }]}
    rows={[{ name: "합성 품목" }]} rowKey={row => row.name} settingsKey="synthetic-common-table" />);
  expect(html).not.toContain('aria-label="줄 높이"');
  expect(html).not.toContain("보통");
  expect(html).not.toContain("촘촘");
  expect(html).toContain('class="h-8 ');
  expect(html).toContain("px-3 py-1");
});
