import { calculateItemPrice, needsRecalculation } from "../domains/pricing/price-rules";
import { describe, expect, it } from "vitest";
import { buildMarginTree, effectiveMargin, folderMarginRule, folderMarginTarget, inFolder, rawPathsInFolder } from "../domains/pricing/margin-tree";
import type { PriceItem, PriceState } from "../domains/pricing/price-rules";

const item = (id: string, category: string, extra: Partial<PriceItem> = {}): PriceItem => ({
  id, name: id, category, groupId: null, itemMargin: null, cost: 1000, price: 1150, appliedCost: null, appliedMargin: null, appliedRounding: null, active: true, directPrice: null, ...extra,
});
const state = (items: PriceItem[], groups: PriceState["groups"] = [], categories: PriceState["categories"] = [], defaultMargin = 15): PriceState =>
  ({ groups, categories, items, defaultMargin, defaultRounding: 10, pendingCount: 0, total: items.length, page: 1, pageSize: 50, lastBatch: null, restored: false });

describe("margin tree (CC-18)", () => {
  it("matches folders by path steps, including children, not by string prefix", () => {
    expect(inFolder("농산 > 채소류 > 조미채소", "농산 > 채소류")).toBe(true);
    expect(inFolder("농산 > 채소류", "농산 > 채소류")).toBe(true);
    expect(inFolder("농산물 > 채소류", "농산")).toBe(false);
    expect(inFolder("농산>채소류", "농산 > 채소류")).toBe(true);
    expect(inFolder("공산품", null)).toBe(true);
  });

  it("counts active products per folder and shows each folder's margin source", () => {
    const items = [item("a", "농산 > 채소류"), item("b", "농산 > 과일류"), item("c", "수산 > 생선"), item("z", "수산 > 생선", { active: false })];
    const s = state(items, [{ id: "g1", name: "채소류 마진", margin: 20, rounding: 10 }], [{ category: "농산 > 채소류", groupId: "g1" }]);
    const tree = Object.fromEntries(buildMarginTree(items, s).map((n) => [n.path, n]));
    expect(tree["농산 > 채소류"]).toMatchObject({ count: 1, badge: "20%", tone: "margin", depth: 1, name: "채소류" });
    expect(tree["농산 > 과일류"]).toMatchObject({ badge: "기본", tone: "default" });
    expect(tree["농산"]).toMatchObject({ count: 2, badge: "혼합", tone: "mixed", depth: 0 });
    expect(tree["수산 > 생선"].count).toBe(1);
  });

  it("applies price priority: direct price, then item margin, then group, then default", () => {
    const g = [{ id: "g1", name: "그룹", margin: 20, rounding: 10 }];
    const links = [{ category: "농산", groupId: "g1" }];
    const s = state([], g, links);
    expect(effectiveMargin(item("1", "농산", { directPrice: 900 }), s)).toEqual({ margin: null, kind: "direct" });
    expect(effectiveMargin(item("2", "농산", { itemMargin: 7 }), s)).toEqual({ margin: 7, kind: "item" });
    expect(effectiveMargin(item("3", "농산"), s)).toEqual({ margin: 20, kind: "group" });
    expect(effectiveMargin(item("4", "수산"), s)).toEqual({ margin: 15, kind: "default" });
  });

  it("a folder whose products all share one non-default margin shows it, even from item overrides", () => {
    const items = [item("a", "공산품", { itemMargin: 12 }), item("b", "공산품", { itemMargin: 12 })];
    expect(buildMarginTree(items, state(items))[0]).toMatchObject({ badge: "12%", tone: "margin" });
    const mixed = [item("a", "공산품", { itemMargin: 12 }), item("b", "공산품")];
    expect(buildMarginTree(mixed, state(mixed))[0].badge).toBe("혼합");
    const direct = [item("a", "공산품", { directPrice: 500 })];
    expect(buildMarginTree(direct, state(direct))[0].badge).toBe("직접");
  });

  it("collects the original category strings for a folder, with or without children, from products and links", () => {
    const items = [item("a", "농산 > 채소류"), item("b", "농산 > 채소류 > 조미채소"), item("c", "농산>과일류"), item("d", "수산")];
    const links = [{ category: "농산 > 채소류 > 잎채소" }, { category: "수산 > 생선" }];
    expect(rawPathsInFolder(items, links, "농산 > 채소류", true)).toEqual(["농산 > 채소류", "농산 > 채소류 > conditional".replace("conditional", "잎채소"), "농산 > 채소류 > 조미채소"].sort((a, b) => a.localeCompare(b, "ko")));
    expect(rawPathsInFolder(items, links, "농산 > 채소류", false)).toEqual(["농산 > 채소류"]);
    expect(rawPathsInFolder(items, links, "농산", true).length).toBe(4);
  });
});

describe("ERP-30 회사별 폴더 마진 규칙", () => {
  const a = item("a", "합성");
  const b = item("b", "합성 > 하위");
  const group = { id: "g", name: "폴더 합성", margin: 12.5, rounding: 100 };
  const saved = state([a, b], [group], [a, b].map(row => ({ category: row.category, groupId: group.id })));

  it("상품 목록을 다시 읽은 뒤 회사별 같은 분류에 새 매입가와 신규 상품을 계산한다", () => {
    const loaded = JSON.parse(JSON.stringify(saved)) as PriceState;
    const next = { ...a, cost: 2000, appliedCost: 1000, appliedMargin: 12.5, appliedRounding: 100 };
    expect(folderMarginRule(loaded, ["합성", "합성 > 하위"]).group).toEqual(group);
    expect(needsRecalculation(next, loaded.groups, loaded.categories)).toBe(true);
    expect(calculateItemPrice(next, loaded.groups, loaded.categories)).toBe(2300);
    expect(calculateItemPrice({ ...next, id: "new", category: b.category }, loaded.groups, loaded.categories)).toBe(2300);
    expect(folderMarginRule(state([a]), [a.category]).group).toBeUndefined();
    expect(calculateItemPrice(next, [], [], 5, 10)).toBe(2100);
  });

  it("하위 분류를 빼거나 상품에 그룹을 직접 지정하면 기존 공유 그룹을 덮어쓰지 않는다", () => {
    expect(folderMarginTarget(saved, [a, b], [a.category], "합성")).toEqual({ name: "폴더 합성 (2)", group: undefined });
    const paths = [a.category, b.category];
    expect(folderMarginTarget(saved, [a, b], paths, "합성").group).toEqual(group);
    expect(folderMarginTarget(saved, [{ ...a, groupId: "g" }], paths, "합성").group).toBeUndefined();
  });

  it("상품별 마진 0과 직접 단가를 보존하고 분류 연결 일부만 있으면 혼합으로 표시한다", () => {
    expect(calculateItemPrice({ ...a, itemMargin: 0 }, saved.groups, saved.categories)).toBe(1000);
    expect(calculateItemPrice({ ...a, directPrice: 1234 }, saved.groups, saved.categories)).toBe(1234);
    expect(folderMarginRule(saved, [a.category, "합성 > 미연결"]).mixed).toBe(true);
    const zero = state([], [{ ...group, margin: 0 }], saved.categories);
    expect(folderMarginRule(zero, [a.category]).group?.margin).toBe(0);
  });
});
