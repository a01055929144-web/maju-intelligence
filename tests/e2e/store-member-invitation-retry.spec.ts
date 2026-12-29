import { expect, test } from "@playwright/test";

for (const viewport of [{ name: "PC", width: 1280, height: 720 }, { name: "390px", width: 390, height: 844 }]) test(`retries a temporary store member invitation failure on ${viewport.name}`, async ({ page }) => {
  await page.setViewportSize(viewport);
  let attempts = 0;
  await page.route("**/api/store/members/accept", async route => {
    attempts += 1;
    await route.fulfill(attempts === 1
      ? { status: 503, contentType: "application/json", body: JSON.stringify({ message: "temporary" }) }
      : { status: 200, contentType: "application/json", body: JSON.stringify({ loginUrl: "/api/auth/kakao/start?store=1" }) });
  });
  await page.route("**/api/auth/kakao/start?store=1", route => route.fulfill({ status: 200, body: "ok" }));

  await page.goto(`/store/member-invite#${"a".repeat(43)}`);
  const button = page.getByRole("button", { name: "카카오로 초대 수락" });
  await button.click();
  await expect(page.locator('p[role="alert"]')).toContainText("잠시 후 이 화면에서 다시 시도");
  await expect(button).toBeEnabled();
  await expect(page).toHaveURL(/\/store\/member-invite$/);

  await button.click();
  await expect.poll(() => attempts).toBe(2);
});

for (const viewport of [{ name: "PC", width: 1280, height: 720 }, { name: "390px", width: 390, height: 844 }]) test(`leaves an expired store member invitation without retrying on ${viewport.name}`, async ({ page }) => {
  await page.setViewportSize(viewport);
  let attempts = 0;
  await page.route("**/api/store/members/accept", async route => {
    attempts += 1;
    await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ message: "expired" }) });
  });

  await page.goto(`/store/member-invite#${"a".repeat(43)}`);
  await page.getByRole("button", { name: "카카오로 초대 수락" }).click();
  await expect(page.locator('p[role="alert"]')).toContainText("초대가 만료되었거나 이미 사용되었습니다");
  await expect(page.getByRole("button", { name: "카카오로 초대 수락" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "매장 로그인으로 돌아가기" })).toHaveAttribute("href", "/store");
  expect(attempts).toBe(1);
});
