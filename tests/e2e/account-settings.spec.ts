import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`account login methods live on the account settings page at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.goto("/dashboard/settings/account");
  await expect(page.getByRole("heading", { name: "내 계정" })).toBeVisible();
  const settings = page.getByRole("navigation", { name: "회사 설정 페이지" });
  await expect(settings.getByRole("link", { name: "회사 설정", exact: true })).toHaveAttribute("href", "/dashboard/settings/company");
  await expect(settings.getByRole("link", { name: "내 계정", exact: true })).toHaveAttribute("href", "/dashboard/settings/account");
  await expect(page.getByText("이 계정의 로그인 방법을 확인할 수 없습니다. MAJU 관리자에게 문의하세요.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 3)).toBe(true);
});
