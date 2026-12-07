import { expect, test } from "@playwright/test";

// R32 FO-3: CI 전용 합성 fixture(fo3-address / fo3-order). 390 매장 홈.
for (const [fixture, heading, button] of [["fo3-address", "배송지만 적으면", "배송지 입력하기"], ["fo3-order", "첫 주문까지", "받은 단가표로 주문하기"]] as const)
  test(`FO-3 매장 홈 체크리스트 ${fixture} (390)`, async ({ page }, info) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`/store?fixture=${fixture}`);
    const list = page.getByTestId("store-home-checklist");
    await expect(list.getByRole("heading", { level: 1 })).toContainText(heading);
    await expect(list.getByRole("link", { name: button })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
    await page.screenshot({ path: info.outputPath(`first-order-home-${fixture}-390.png`) });
  });
