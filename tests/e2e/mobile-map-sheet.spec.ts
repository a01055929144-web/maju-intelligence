import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`M2 지도 시트는 정류장과 리드를 같은 3단 틀로 보여 준다 (${width}px)`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  await page.goto("/mobile/today?fixture=r22");
  await expect(page.getByLabel("지도 목록 종류").getByText("정류장", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "지도 보기" }).click();
  await expect(page.getByLabel("배송 정류장 목록")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`m2-stops-${width}.png`), fullPage: false });

  await page.goto("/mobile/map?fixture=m2&tab=new");
  const tabs = page.getByLabel("지도 목록 종류");
  await expect(tabs.getByText("정류장", { exact: true })).toBeVisible();
  await expect(tabs.getByRole("button", { name: "신규" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /테스트 매장 01/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`m2-leads-${width}.png`), fullPage: false });
});
