import { expect, test } from "@playwright/test";

// CX-46a → 12/15 D-M5: 기사·영업 공용 아래 메뉴(오늘 코스·영업·영업 지도·배송 기록). 되돌아가던 "더보기"는 없앰.
test("기사 코스 화면: 공용 하단 메뉴 · 오늘 코스/영업/영업 지도/배송 기록", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.goto("/mobile/today");
  const nav = page.getByRole("navigation", { name: "기사 하단 메뉴" });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link")).toHaveCount(4);
  await expect(nav.getByRole("link", { name: "오늘 코스" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "배송 기록" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "영업", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "영업 지도" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "더보기" })).toHaveCount(0);
  const box = await nav.boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(844 + 1);
});
