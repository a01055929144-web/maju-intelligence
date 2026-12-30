import { expect, it } from "vitest";
import { isFreshCategory, profitCategories, profitRows } from "../domains/pricing/item-profit";
import type { PriceItem, PriceState } from "../domains/pricing/price-rules";

const item: PriceItem = {
  id: "a", name: "합성 품목", category: "신선 > 채소", cost: 1000, price: 1200, active: true,
  appliedCost: null, appliedMargin: null, appliedRounding: null, directPrice: null, itemMargin: null, groupId: null
};
const state: PriceState = {
  items: [item], groups: [{ id: "g", name: "합성 구분", margin: 20, rounding: 10 }],
  categories: [{ category: item.category, groupId: "g" }], defaultMargin: 25, defaultRounding: 10,
  total: 1, page: 1, pageSize: 50, lastBatch: null, restored: false, pendingCount: 0
};

it("매입가 기준 마진과 판매가 기준 이익률을 구분하고 기준과 같으면 통과한다", () => {
  const [first, short, fixed, fallback, loss] = profitRows([
    item, { ...item, price: 1199 }, { ...item, directPrice: 1100, price: 1100 },
    { ...item, category: "다른 구분" }, { ...item, itemMargin: 0, price: 900 }
  ], state, []);
  expect(first.profitRate).toBeCloseTo(16.6667);
  expect(first).toMatchObject({ profit: 200, margin: 20, target: 20, below: false });
  expect(short.below).toBe(true);
  expect(fixed.below).toBe(true);
  expect(fallback).toMatchObject({ target: 25, below: true });
  expect(loss).toMatchObject({ profit: -100, target: 0, below: true });
});

it("상품 마진 0%를 존중하고 가격 누락과 숨긴 품목은 기준 미달 집계에서 제외한다", () => {
  const rows = profitRows([{ ...item, price: 1000, itemMargin: 0 }, { ...item, cost: 0 }, { ...item, price: 0 }, { ...item, active: false }], state, []);
  expect(rows).toHaveLength(3);
  expect(rows[0]).toMatchObject({ target: 0, below: false });
  expect(rows[1].margin).toBeNull();
  expect(rows[2].profitRate).toBeNull();
  expect(profitCategories(rows)).toEqual([{ category: item.category, count: 3, priced: 1, cost: 1000, price: 1000, margin: 0, profitRate: 0, below: 0 }]);
});

it("구분별 평균은 가격이 등록된 각 품목 비율을 같은 비중으로 계산한다", () => {
  const rows = profitRows([item, { ...item, cost: 500, price: 550 }, { ...item, category: "", price: 0 }], state, []);
  expect(profitCategories(rows)[0]).toMatchObject({ cost: 750, price: 875, margin: 15, below: 1 });
  expect(profitCategories(rows)[1]).toMatchObject({ category: "미분류", priced: 0, margin: null });
});

it("최근 날짜가 같으면 낮은 매입가를 고르고 같은 매입처의 비교 단가를 사용한다", () => {
  const sample = { productId: "a", latestDate: "2026-12-29", supplier: "합성A", latestCost: 1100, previousCost: 1000 };
  const [row] = profitRows([item], state, [sample, { ...sample, latestDate: "2026-12-28", latestCost: 700 },
    { ...sample, supplier: "합성B", latestCost: 900, previousCost: 1200 }, { ...sample, productId: "b", latestCost: 100 }]);
  expect(row).toMatchObject({ fresh: true, change: -25, history: { supplier: "합성B" } });
  expect(profitRows([item], state, [{ ...sample, previousCost: 0 }])[0].change).toBeNull();
  expect(profitRows([item], state, [sample])[0].change).toBe(10);
  expect(isFreshCategory("수산 > 냉동")).toBe(false);
  expect(isFreshCategory("가공 > 과일 통조림")).toBe(false);
  expect(isFreshCategory("농산물 > 잎채소")).toBe(true);
});
