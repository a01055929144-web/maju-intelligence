import { expect, test } from "@playwright/test";

test("고객사 모바일 오늘은 기사 배송 문제와 수량 차이를 코스로 연결한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let items = [
    { id: "a1", type: "delivery_partial", customerId: "10000000-0000-4000-8000-000000000001", customerName: "합성 수량 확인 매장" },
    { id: "a2", type: "delivery_problem", customerId: "10000000-0000-4000-8000-000000000002", customerName: "합성 배송 문제 매장" },
    { id: "a3", type: "delivery_quantity_difference", customerId: "10000000-0000-4000-8000-000000000003", customerName: "합성 수량 차이 신고 매장", orderId: "20000000-0000-4000-8000-000000000003" }
  ];
  await page.route("**/api/customer/delivery-alerts", (route) => route.fulfill({ json: { items } }));
  await page.route("**/api/orders?*", (route) => route.fulfill({ json: { items: [] } }));

  await page.goto("/dashboard");
  const alerts = page.getByRole("region", { name: "확인할 배송" });
  await expect(alerts).toContainText("합성 수량 확인 매장");
  await expect(alerts).toContainText("수량 다름");
  await expect(alerts).toContainText("합성 배송 문제 매장");
  await expect(alerts).toContainText("배송 문제");
  await expect(alerts).toContainText("합성 수량 차이 신고 매장");
  await expect(alerts).toContainText("수량 차이 신고");
  await expect(alerts.getByRole("link", { name: /합성 배송 문제 매장/ })).toHaveAttribute("href", /routeMode=course.*customer=/);
  await expect(alerts.getByRole("link", { name: /합성 수량 확인 매장/ })).toHaveAttribute("href", /routeMode=course.*customer=/);
  await expect(alerts.getByRole("link", { name: /합성 수량 차이 신고 매장/ })).toHaveAttribute("href", "/orders?orderId=20000000-0000-4000-8000-000000000003");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);

  items = [{ id: "a4", type: "delivery_quantity_difference", customerId: "10000000-0000-4000-8000-000000000004", customerName: "합성 ID 없는 수량 차이" }];
  await page.reload();
  await expect(page.getByRole("link", { name: /합성 ID 없는 수량 차이/ })).toHaveAttribute("href", /routeMode=course.*customer=/);
});
