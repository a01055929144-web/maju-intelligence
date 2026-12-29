import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) test(`매장 기본 정보 조회와 관리 권한을 구분한다 ${width}`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const scope = "fixture=store-portal-source-document&companyId=00000000-0000-4000-8000-000000000001&storeAccountId=20000000-0000-4000-8000-000000000001";
  await page.route("**/api/store/information?*", route => route.fulfill({ json: {
    storeName: "합성 매장", canEdit: false, deliverySettingsEnabled: false, profileSettingsEnabled: false,
  } }));
  await page.route("**/api/store/information/attachments?*", route => route.fulfill({ json: { attachments: [] } }));
  await page.goto("/store?" + scope + "&view=info");
  const card = page.getByRole("region", { name: "내 매장 정보" });
  await expect(card.getByText("기본 정보 조회 전용", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "정보 수정", exact: true })).toHaveCount(0);
  for (const name of ["배송지 관리", "구성원 관리"]) {
    const link = page.getByRole("navigation", { name: "매장 관리" }).getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    expect(await link.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await testInfo.attach("store-info-" + width, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});
