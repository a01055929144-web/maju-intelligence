import { expect, it } from "vitest";
import type { PrintLine } from "../domains/pricing/document";
import { documentPriceEdit, reviewSheetLines, type ReviewPrices } from "../domains/pricing/document-publish-review";
import type { PriceItem } from "../domains/pricing/price-rules";

const item: PriceItem = {
  id: "p", name: "합성 사과", category: "청과", active: true, price: 1300, cost: 1000,
  groupId: null, itemMargin: null, directPrice: null, appliedCost: null, appliedMargin: null, appliedRounding: null
};
const line: PrintLine = {
  productId: item.id, displayName: item.name, brand: "", spec: "1", unit: "봉", price: 1200, taxType: "taxable",
  visible: true, promotionId: null, startsOn: null, endsOn: null, remaining: null, badge: ""
};
const state: ReviewPrices = { items: [item], groups: [{ id: "g", name: "합성 구분", margin: 20, rounding: 10 }],
  categories: [{ category: item.category, groupId: "g" }], defaultMargin: 15, defaultRounding: 10,
  stockEnabled: true, soldOutIds: new Set() };

it("초안 단가와 구분 기준을 비교하고 명시한 상품 0%를 우선한다", () => {
  const [ok, below, zero, blank] = reviewSheetLines([line, { ...line, price: 1199 }, { ...line, price: 0 }, { ...line, taxType: "unknown" }], state);
  expect(ok.needsReview).toBe(false);
  expect(below).toMatchObject({ below: true, suggested: 1200, target: 20 });
  expect(zero).toMatchObject({ zero: true, below: false });
  expect(blank).toMatchObject({ tax: true, margin: null });
  expect(reviewSheetLines([{ ...line, price: 1000 }], { ...state, items: [{ ...item, itemMargin: 0 }] })[0].below).toBe(false);
});

it("품절 숨김은 문서만 바꾸고 숨긴 과세 미확정 행은 저장 전 계속 확인한다", () => {
  const prices = { ...state, soldOutIds: new Set(["p"]) };
  const [sold, hidden, unknown] = reviewSheetLines([line, { ...line, visible: false }, { ...line, visible: false, taxType: "unknown" }], prices);
  expect(sold.soldOut).toBe(true);
  expect(hidden.needsReview).toBe(false);
  expect(unknown.tax).toBe(true);
  expect(prices.soldOutIds.has("p")).toBe(true);
});

it("행사 단가를 잠그고 잔여 0개를 품절로 표시하며 세금 포함 가격은 공급가로 비교한다", () => {
  const promo = { ...line, priceIncludesTax: true, promotionId: "event", remaining: 0, price: 1320 };
  const [review] = reviewSheetLines([promo], state);
  expect(review).toMatchObject({ margin: 20, below: false, soldOut: true, suggested: null });
  expect(documentPriceEdit(promo, 450, true)).toBe(promo);
  expect(documentPriceEdit(line, 1320, true)).toMatchObject({ price: 1200, priceSource: "edited" });
  expect(documentPriceEdit({ ...line, priceIncludesTax: true }, 1320, true).price).toBe(1320);
});

it("매입가 미등록과 가격 조회 실패를 통과로 표시하지 않는다", () => {
  expect(reviewSheetLines([line], null)[0].unchecked).toBe(true);
  expect(reviewSheetLines([line], { ...state, items: [{ ...item, cost: 0 }] })[0]).toMatchObject({ unchecked: true, margin: null });
  expect(reviewSheetLines([{ ...line, price: 0, taxType: "unknown" }], null)[0]).toMatchObject({ zero: true, tax: true });
});
