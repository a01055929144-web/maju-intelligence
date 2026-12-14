import { describe, expect, it } from "vitest";
import { catalogCategoryFilter } from "../lib/pricing/storefront-catalog-read";

describe("전체 상품 분류 거르기(12/15)", () => {
  it("전체·빈 값은 거르지 않는다", () => {
    expect(catalogCategoryFilter(undefined)).toBe("");
    expect(catalogCategoryFilter("전체")).toBe("");
  });
  it("분류와 그 아래 단계만, 검색 or=와 겹치지 않게 and=(or(...))", () => {
    const filter = decodeURIComponent(catalogCategoryFilter("농산 > 채소류"));
    expect(filter).toBe('&and=(or(category.eq."농산 > 채소류",category.like."농산 > 채소류 >*"))');
  });
  it("미분류는 분류 없는 품목", () => {
    expect(decodeURIComponent(catalogCategoryFilter("미분류"))).toBe("&and=(or(category.is.null,category.eq.))");
  });
  it("따옴표·역슬래시는 지운다", () => {
    expect(decodeURIComponent(catalogCategoryFilter('농"산\\'))).toContain('category.eq."농산"');
  });
});
