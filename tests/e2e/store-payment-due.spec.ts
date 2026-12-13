import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`confirmed store order shows its saved payment due at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/store/order-payment-due?**", route => route.fulfill({ json: {
    due: { date: "2026-12-28", rule: "15일" },
  } }));
  await page.goto("/store?fixture=s6-history&view=history");
  await page.getByText("주문 상세", { exact: true }).click();
  await page.getByTestId("store-payment-due").scrollIntoViewIfNeeded();
  await expect(page.getByText(/입금 기한.*2026.*12.*28.*확정 당시 15일/)).toBeVisible();
  await expect(page.getByText("전표 합성-명세서-001 · 11,100원")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`store-payment-due-${width}.png`), fullPage: true });
});
