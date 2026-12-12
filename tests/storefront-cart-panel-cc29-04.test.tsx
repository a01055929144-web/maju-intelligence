import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StorefrontCartLines, StorefrontCartPanel } from "../components/storefront/storefront-cart-panel";
import { taxKindLabel, vatBasisLabel } from "../components/storefront/store-order-table";

const line = { key: "p:", name: "합성 양파", spec: "1kg", unit: "망", taxType: "exempt" as const, unitPrice: 2200, priceIncludesTax: false, isMarketPrice: false };

describe("CC29-04 storefront cart panel", () => {
  it("shows name, spec, same amount text as before and keeps the stepper/remove labels", () => {
    const html = renderToStaticMarkup(<StorefrontCartLines lines={[line]} quantities={{ "p:": 2 }} pricesVisible busy={false} stepperEnabled={false} cutoffPassed={() => false} onStep={() => undefined} onRemove={() => undefined} />);
    expect(html).toContain("합성 양파");
    expect(html).toContain("1kg · 망");
    expect(html).toContain("2,200원 × 2 = 4,400원");
    for (const label of ["합성 양파 장바구니 수량 덜기", "합성 양파 장바구니 수량", "합성 양파 장바구니 수량 더하기", "합성 양파 장바구니에서 빼기"]) expect(html).toContain(label);
  });
  it("hides amounts when prices are not visible and says empty cart", () => {
    expect(renderToStaticMarkup(<StorefrontCartLines lines={[line]} quantities={{ "p:": 1 }} pricesVisible={false} busy={false} stepperEnabled={false} cutoffPassed={() => false} onStep={() => undefined} onRemove={() => undefined} />)).not.toContain("cart-line-amount");
    expect(renderToStaticMarkup(<StorefrontCartLines lines={[]} quantities={{}} pricesVisible busy={false} stepperEnabled={false} cutoffPassed={() => false} onStep={() => undefined} onRemove={() => undefined} />)).toContain("담은 품목이 없습니다.");
  });
  it("panel head shows store and delivery date in the sticky cart region", () => {
    const html = renderToStaticMarkup(<StorefrontCartPanel storeName="합성 매장" deliveryLabel="배송 12/2(수)">x</StorefrontCartPanel>);
    expect(html).toContain("합성 매장 · 배송 12/2(수)");
    expect(html).toContain('aria-label="장바구니"');
  });
  it("tax columns: taxable separate/included, exempt", () => {
    expect([taxKindLabel({ taxType: "taxable" }), vatBasisLabel({ taxType: "taxable", priceIncludesTax: false })]).toEqual(["과세", "별도"]);
    expect(vatBasisLabel({ taxType: "taxable", priceIncludesTax: true })).toBe("포함");
    expect([taxKindLabel({ taxType: "exempt" }), vatBasisLabel({ taxType: "exempt", priceIncludesTax: false })]).toEqual(["면세", "-"]);
  });
});
