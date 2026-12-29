import { describe, expect, it } from "vitest";
import { storeLineInclusive, storePriceView } from "../domains/order/store-price-display";

describe("U6 매장 금액 기준: 부가세 포함가를 크게", () => {
  it("과세·부가세 별도: 45,980원(포함) = 공급가 41,800 + 부가세 4,180", () => {
    expect(storePriceView({ unitPrice: 41800, taxType: "taxable", priceIncludesTax: false })).toMatchObject({ inclusive: 45980, supply: 41800, tax: 4180 });
  });
  it("과세·부가세 포함 단가는 그대로 포함가, 공급가·부가세는 역산", () => {
    expect(storePriceView({ unitPrice: 45980, taxType: "taxable", priceIncludesTax: true })).toMatchObject({ inclusive: 45980, supply: 41800, tax: 4180 });
  });
  it("면세는 그대로, 줄 금액은 한 번만 반올림", () => {
    expect(storePriceView({ unitPrice: 2200, taxType: "exempt", priceIncludesTax: false })).toMatchObject({ inclusive: 2200, tax: 0, note: "면세" });
    expect(storeLineInclusive({ unitPrice: 41800, taxType: "taxable", priceIncludesTax: false }, 3)).toBe(137940);
    expect(storeLineInclusive({ unitPrice: 1000, taxType: "taxable", priceIncludesTax: false }, 1.5)).toBe(1650);
  });
});
