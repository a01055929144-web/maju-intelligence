import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`R22 common menu and today-course terms at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: {
    email: "ci-owner@example.test",
    password: "ci-owner-layout-password-2026"
  } })).ok()).toBeTruthy();

  let shellReads = 0;
  await page.route("**/api/customer/me*", async route => {
    const shell = new URL(route.request().url()).searchParams.get("shell") === "1";
    if (shell) shellReads++;
    await new Promise(resolve => setTimeout(resolve, shell ? 200 : 3_000));
    return route.fulfill({ json: {
      companyName: shell ? "세션 고객사" : "최신 고객사",
      features: { pricing: true, storeOrdering: true },
      session: { companyId: "synthetic-company", userId: "synthetic-owner", workspaceRole: "owner" }
    } });
  });
  await page.route("**/api/orders?*", route => route.fulfill({ json: { items: [], statusCounts: {}, hasMore: false } }));

  await page.goto("/orders");
  if (width === 390) await page.getByRole("button", { name: "메뉴 열기" }).click();
  await expect(page.getByText("판매", { exact: true })).toBeVisible({ timeout: 1_000 });
  await expect(page.getByText("주문", { exact: true })).toBeVisible({ timeout: 1_000 });
  expect(shellReads).toBe(1);
  await expect(page.getByText("최신 고객사", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath(`r22-common-menu-${width}.png`), fullPage: true });
});
