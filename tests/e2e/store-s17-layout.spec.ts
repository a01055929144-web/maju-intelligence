import { expect, test } from "@playwright/test";


for (const width of [390, 1440]) test(`S17 매장 메뉴와 홈 배치 순서 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/store?fixture=x8-order&view=home");
  const nav = page.getByRole("navigation", { name: width === 390 ? "매장 메뉴" : "주요 작업공간" });
  const menu = width === 390 ? ["홈", "주문", "주문 내역", "내 매장"] : ["홈", "주문", "주문 내역", "데이터", "매장 정보"];
  const positions: number[] = [];
  for (const label of menu) {
    const item = nav.getByRole("link", { name: label, exact: true });
    await expect(item).toBeVisible();
    positions.push(await item.evaluate(el => el.getBoundingClientRect().left + el.getBoundingClientRect().top * innerWidth));
  }
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  const order = page.getByTestId("store-home-order-card");
  const recent = page.getByText("최근 주문", { exact: true });
  const bank = page.getByRole("region", { name: "입금 계좌" });
  await expect(order.getByRole("link", { name: "이어서 담기" })).toBeVisible();
  await expect(recent).toBeVisible();
  await expect(bank).toBeVisible();
  expect((await order.boundingBox())!.y).toBeLessThan((await recent.boundingBox())!.y);
  expect((await recent.boundingBox())!.y).toBeLessThan((await bank.boundingBox())!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
});
