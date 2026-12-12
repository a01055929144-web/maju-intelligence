import { expect, test } from "@playwright/test";

// CC29-13b: 새 틀(MOBILE_SHELL_V2)에서는 운행 시작/종료 슬라이더·근무 표시·오늘 요약·revision이 사라지고, 꺼진 틀에서는 그대로다.
test("기사 화면: 새 틀은 슬라이더·근무 표시·오늘 요약·revision 없음, 옛 틀은 그대로", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  await page.goto("/mobile/today?fixture=r22&shell=off");
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
  await expect(page.getByText("밀어서 운행 시작", { exact: false }).first()).toBeVisible();
  await expect(page.getByTestId("driver-run-extras")).toBeVisible();

  await page.goto("/mobile/today?fixture=r22&shell=on");
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
  await expect(page.getByText("밀어서 운행", { exact: false })).toHaveCount(0);
  await expect(page.getByText(/근무 중|위치 공유 중|운행 종료|오늘 요약/)).toHaveCount(0);
  await expect(page.getByTestId("driver-run-extras")).toHaveCount(0);
  await expect(page.getByText(/revision/)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "배송 완료" }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("driver-shell-on-390.png") });
});
