import { needsSalesPrice, previewBulkMargin } from "../domains/pricing/bulk-preview";
import { describe, expect, it } from "vitest";
import { PRICE_ROUNDING_UNITS, calculatePrice, calculateItemPrice, resolvePriceRule, needsRecalculation, type PriceItem } from "../domains/pricing/price-rules";
import { priceSheetsEnabled } from "../lib/pricing/feature";
const groups = [{ id: "g", name: "기본", margin: 20, rounding: 10 }];
const item: PriceItem = { id: "p", name: "품목", category: "채소", itemMargin: null, cost: 800, price: 960, groupId: "g", appliedCost: 800, appliedMargin: 20, appliedRounding: 10, active: true, directPrice: null };
describe("pricing P0 boundaries", () => {
  it("defaults off and requires explicit activation", () => {
    expect(priceSheetsEnabled("")).toBe(false); expect(priceSheetsEnabled("false")).toBe(false); expect(priceSheetsEnabled("true")).toBe(true);
  });
  it("uses purchase-cost markup and rounds upward", () => {
    expect(calculatePrice(800, 20)).toBe(960); expect(calculatePrice(801, 20)).toBe(970);
    expect(calculatePrice(0, 1000)).toBe(0); expect(calculatePrice(1, 1000, 1)).toBe(11);
    expect(calculatePrice(18910, 12, 10)).toBe(21180);
    expect(calculatePrice(100, 100, 1)).toBe(200);
    expect(calculatePrice(1e12, 0, 1)).toBe(1e12);
    expect(calculatePrice(999999999999.98, 0, 1)).toBe(1e12);
    expect(() => calculatePrice(0.001, 0, 1)).toThrow();
  });
  it("honors direct prices including zero ahead of margin", () => {
    expect(calculatePrice(100, 20, 10, 0)).toBe(0); expect(calculatePrice(100, 20, 10, 999)).toBe(999);
    expect(() => calculatePrice(100, 20, 10, 1.5)).toThrow();
  });
  it.each([NaN, Infinity, -1, 1e13])("rejects invalid cost %s", cost => expect(() => calculatePrice(cost, 20)).toThrow());
  it.each([NaN, Infinity, -1, 1000.01])("rejects invalid margin %s", margin => expect(() => calculatePrice(10, margin)).toThrow());
  it("rejects overflow and invalid rounding", () => { expect(() => calculatePrice(1e12, 1000)).toThrow(); expect(() => calculatePrice(1, 20, 0)).toThrow(); });
  it("tracks cost and group changes; excludes fixed/inactive/zero", () => {
    expect(needsRecalculation(item, groups)).toBe(false);
    expect(needsRecalculation({ ...item, cost: 900 }, groups)).toBe(true);
    expect(needsRecalculation(item, [{ ...groups[0], margin: 21 }])).toBe(true);
    for (const change of [{ active: false }, { cost: 0 }, { directPrice: 0 }]) expect(needsRecalculation({ ...item, cost: 900, ...change }, groups)).toBe(false);
    expect(needsRecalculation({ ...item, appliedCost: null }, groups)).toBe(true);
  });
});

describe("pricing priority and category inheritance", () => {
  const categories = [{ category: "채소", groupId: "g" }];
  const inherited = { ...item, groupId: null };
  it("resolves category group before default and rounds after margin selection", () => {
    expect(calculateItemPrice(inherited, groups, categories, 10)).toBe(960);
    expect(calculateItemPrice(inherited, [], [], 10, 100)).toBe(900);
    expect(resolvePriceRule(inherited, groups, categories, 10).source).toBe("group");
    expect(resolvePriceRule(inherited, [], [], 10).source).toBe("default");
  });
  it("uses item margin including zero before group and default", () => {
    expect(calculateItemPrice({ ...inherited, itemMargin: 0 }, groups, categories, 10)).toBe(800);
    expect(calculateItemPrice({ ...inherited, itemMargin: 50 }, groups, categories, 10)).toBe(1200);
    expect(calculateItemPrice({ ...inherited, itemMargin: 50, directPrice: 801 }, groups, categories, 10, 100)).toBe(801);
    expect(calculateItemPrice({ ...inherited, itemMargin: 50, directPrice: 0 }, groups, categories, 10)).toBe(0);
  });
  it("counts missing groups against the default and ignores shadowed default changes", () => {
    expect(needsRecalculation(inherited, groups, categories, 10)).toBe(false);
    expect(needsRecalculation(inherited, groups, categories, 30)).toBe(false);
    expect(needsRecalculation(inherited, groups, [], 10)).toBe(true);
    expect(needsRecalculation(inherited, [], [], 20)).toBe(false);
    expect(needsRecalculation({ ...inherited, itemMargin: 0 }, groups, categories, 20)).toBe(true);
  });
});

import { canManagePriceSheets } from "../domains/pricing/access";
describe("pricing cost and margin visibility", () => {
  it.each(["owner", "manager"])("allows %s", workspaceRole => {
    expect(canManagePriceSheets({ role: "member", workspaceRole })).toBe(true);
  });
  it.each(["sales", "driver", "member", "temporary"])("denies %s even with stale legacy owner", workspaceRole => {
    expect(canManagePriceSheets({ role: "owner", workspaceRole })).toBe(false);
  });
  it("denies anonymous and retains legacy owner compatibility", () => {
    expect(canManagePriceSheets(null)).toBe(false);
    expect(canManagePriceSheets({ role: "owner" })).toBe(true);
  });
});

// CX-133: choosing a rounding rule is not applying it to confirmed prices.
it.each([[1,2017],[10,2020],[50,2050],[100,2100]])("rounds 1833 plus ten percent upward by %i won", (unit, expected) => {
 expect(calculatePrice(1833,10,unit)).toBe(expected);
});
it.each([[49.99,50],[50,50],[50.01,100],[2050,2050],[0,0]])("keeps exact fifty-won boundaries for %s", (cost,expected) => {
 expect(calculatePrice(cost,0,50)).toBe(expected);
});
it("queues a fifty-won rule without mutating the confirmed item", () => {
 expect(PRICE_ROUNDING_UNITS).toEqual([1,10,50,100]);
 const confirmed=Object.freeze({...item,groupId:null,cost:1833,price:2020,appliedCost:1833,appliedMargin:10,appliedRounding:10});
 expect(needsRecalculation(confirmed,[],[],10,50)).toBe(true);
 expect(calculateItemPrice(confirmed,[],[],10,50)).toBe(2050);
 expect(confirmed).toMatchObject({price:2020,appliedRounding:10});
 expect(calculatePrice(1833,10,50,1997)).toBe(1997);
 expect(()=>calculatePrice(1833,10,25)).toThrow();
});

it("매입가 있는 0원만 골라 그룹 올림과 고정가를 유지하고 범위 초과를 거절한다", () => {
  const zero = { ...item, price: 0 };
  expect([zero, item, { ...zero, cost: 0 }].filter(needsSalesPrice)).toEqual([zero]);
  const state = { groups, categories: [], defaultMargin: 0, defaultRounding: 1 };
  expect(previewBulkMargin([zero, { ...zero, directPrice: 0 }], state, 12.1)?.map(row => row.price)).toEqual([900, 0]);
  expect(previewBulkMargin([{ ...zero, cost: 1e12 }], state, 100)).toBeNull();
});

it("구분별 마진보다 상품 마진을 우선하고 0.5원 경계에서 반올림한다", () => {
  const state = { groups, categories: [{ category: "채소", groupId: "g" }], defaultMargin: 5, defaultRounding: 100 };
  const zero = { ...item, groupId: null, price: 0, cost: 101 };
  const items = [zero, { ...zero, itemMargin: 50 }, { ...zero, category: "기타" }, { ...zero, directPrice: 77 }];
  expect(previewBulkMargin(items, state, null, true)?.map(row => row.price)).toEqual([121, 152, 106, 77]);
  expect(previewBulkMargin(items, state, null)?.map(row => row.price)).toEqual([130, 160, 200, 77]);
  expect(previewBulkMargin([zero], state, 0, true)?.[0].price).toBe(101);
  expect(previewBulkMargin([{ ...zero, cost: 100.49 }], state, 0, true)?.[0].price).toBe(100);
});
