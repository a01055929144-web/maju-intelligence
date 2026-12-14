import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { StoreCategoryFilter, storeCategoryMatches } from "../components/storefront/store-category-filter";

it("matches every descendant under the selected category path", () => {
  expect(storeCategoryMatches("농산 > 채소류 > 엽채류", "농산")).toBe(true);
  expect(storeCategoryMatches("농산 > 채소류 > 엽채류", "농산 > 채소류")).toBe(true);
  expect(storeCategoryMatches("축산 > 소고기", "농산")).toBe(false);
  expect(storeCategoryMatches("", "미분류")).toBe(true);
  expect(storeCategoryMatches(undefined, "전체")).toBe(true);
});

it("renders only stored paths and keeps the large category contract", () => {
  const html = renderToStaticMarkup(<StoreCategoryFilter categories={["농산 > 채소류 > 엽채류", "수산 > 패류", ""]} onSelect={() => undefined} selected="전체" />);
  expect(html).toContain('aria-label="품목 대분류"');
  expect(html).toContain('aria-label="농산"');
  expect(html).toContain('aria-label="수산"');
  expect(html).toContain("미분류");
  expect(html).not.toContain("임박");
});

it("12/15: 맨 위 분류가 하나뿐이면 그 아래 단계를 뱃지로 올리고, 고른 분류의 세부 분류를 한 줄로 연다", () => {
  const promoted = renderToStaticMarkup(<StoreCategoryFilter categories={["공산품 > 양념·조미료", "공산품 > 유제품", "공산품 > 유제품"]} onSelect={() => undefined} selected="전체" />);
  expect(promoted).toContain('aria-label="양념·조미료"');
  expect(promoted).toContain('aria-label="유제품"');
  expect(promoted).not.toContain('aria-label="공산품"');
  const opened = renderToStaticMarkup(<StoreCategoryFilter categories={["농산 > 채소류", "농산 > 과일류", "수산 > 패류"]} onSelect={() => undefined} selected="농산" />);
  expect(opened).toContain('aria-label="농산 세부 분류"');
  expect(opened).toContain("농산 전체");
  expect(opened).toContain('aria-label="채소류"');
});

it("12/15: 미분류 글자로 온 품목도 미분류로 센다", () => {
  expect(storeCategoryMatches("미분류", "미분류")).toBe(true);
  const html = renderToStaticMarkup(<StoreCategoryFilter categories={["미분류", "농산 > 채소류", "수산"]} onSelect={() => undefined} selected="전체" />);
  expect(html).toContain('aria-label="미분류"');
  expect(html).not.toContain('aria-label="미분류" aria-pressed="false" class="flex');
});
