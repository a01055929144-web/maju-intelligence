import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`store home shows the selected branch latest valid price sheet at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/store?fixture=s4-documents&view=home");

  const card = page.getByTestId("store-latest-price-sheet");
  await expect(card).toContainText("합성 가 매장");
  await expect(card).toContainText("합성 농산 단가표");
  await expect(card).toContainText("유효기간");
  await expect(card).not.toContainText("합성 기간 지난 단가표");
  await expect(card.getByRole("link", { name: "단가표 열기" })).toHaveAttribute("href", /document=issued-synthetic-s4-valid/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});
