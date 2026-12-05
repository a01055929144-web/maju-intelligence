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
  const html = renderToStaticMarkup(<StoreCategoryFilter categories={["농산 > 채소류 > 엽채류", "농산 > 과일류", ""]} onSelect={() => undefined} selected="전체" />);
  expect(html).toContain('aria-label="품목 대분류"');
  expect(html).toContain('aria-label="농산"');
  expect(html).toContain("미분류");
  expect(html).not.toContain("임박");
});
