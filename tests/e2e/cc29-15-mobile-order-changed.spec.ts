import { expect, test } from "@playwright/test";

test("고객사 모바일 오늘은 수정 접수 주문을 주문 변경으로 구분한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/orders?*", (route) => route.fulfill({ json: { items: [
    { id: "order-new", customerName: "합성 새 주문 매장", deliveryDate: "2026-12-04", knownTotal: 12000, revision: 1, status: "submitted", lines: [{ name: "양파", quantity: 2, unit: "망" }] },
    { id: "order-changed", customerName: "합성 변경 주문 매장", deliveryDate: "2026-12-04", knownTotal: 18000, revision: 3, status: "submitted", lines: [{ name: "감자", quantity: 3, unit: "박스" }] }
  ] } }));

  await page.goto("/dashboard");
  const tasks = page.getByRole("region", { name: "확인할 주문" });
  await expect(tasks).toContainText("합성 새 주문 매장");
  await expect(tasks).toContainText("새 주문");
  await expect(tasks).toContainText("합성 변경 주문 매장");
  await expect(tasks).toContainText("주문 변경");
  await tasks.getByRole("button", { name: /합성 변경 주문 매장/ }).click();
  await expect(page.getByRole("dialog")).toContainText("주문 변경");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("접수 주문 목록이 비어도 기존 새 주문 알림 건수로 주문 입구를 유지한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/orders?*", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/customer/order-notification-count?*", (route) => route.fulfill({ json: { count: 2, orders: [] } }));

  await page.goto("/dashboard");
  const tasks = page.getByRole("region", { name: "확인할 주문" });
  await expect(tasks).toContainText("새 주문 알림");
  await expect(tasks).toContainText("2건");
  await expect(tasks.getByRole("link")).toHaveAttribute("href", "/orders");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("접수 주문 목록이 비어도 주문 변경 알림을 새 주문으로 바꾸지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/orders?*", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/customer/order-notification-count?*", (route) => route.fulfill({ json: { count: 1,
    orders: [{ id: "changed", notificationType: "order_changed", subject: "합성 변경 매장", createdAt: "2026-12-04T00:00:00Z" }] } }));

  await page.goto("/dashboard");
  const tasks = page.getByRole("region", { name: "확인할 주문" });
  await expect(tasks).toContainText("주문 변경 알림");
  await expect(tasks).not.toContainText("새 주문 알림");
  await expect(tasks.getByRole("link")).toHaveAttribute("href", "/orders");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

test("모바일 종 시트는 기존 알림 조회에서 주문 변경을 새 주문과 구분한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/customer/order-notification-count*", (route) => route.fulfill({ json: {
    count: 1, hasNewOrders: false, hasOrderChanges: true,
  } }));

  await page.goto("/dashboard");
  await page.getByRole("button", { name: "알림 열기" }).click();
  await expect(page.getByRole("dialog")).toContainText("확인할 주문 변경 알림이 1건 있습니다.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
