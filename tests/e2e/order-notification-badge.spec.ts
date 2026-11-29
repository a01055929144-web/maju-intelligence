import { expect, test } from "@playwright/test";

for (const width of [1440, 390]) test(`CX-161 company notification badge follows order confirmation at ${width}px`, async ({ page }, info) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: {
    email: "ci-owner@example.test", password: "ci-owner-layout-password-2026",
  } })).ok()).toBeTruthy();
  const companyId = "00000000-0000-4000-8000-000000000001";
  await page.route("**/api/customer/me", route => route.fulfill({ json: {
    companyName: "합성 회사", features: { pricing: true, storeOrdering: true },
    session: { companyId, userId: "synthetic-owner", workspaceRole: "owner" },
  } }));
  const confirmed = new Set<string>();
  let countError = false;
  await page.route("**/api/customer/order-notification-count", route => {
    expect(route.request().method()).toBe("GET");
    return countError ? route.fulfill({ status: 503, json: { message: "합성 조회 실패" } })
      : route.fulfill({ json: { count: 2 - confirmed.size } });
  });
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [
    ...["o1", "o2"].map(id => ({ id: `n-${id}`, notificationType: "new_order", subject: "합성 매장",
      createdAt: "2026-11-29T00:00:00Z", readAt: null, processedAt: confirmed.has(id) ? "2026-11-29T01:00:00Z" : null })),
    { id: "profile", notificationType: "store_profile_changed", subject: "합성 정보 변경", createdAt: "2026-11-29T00:00:00Z", readAt: null, processedAt: null },
  ] } }));
  await page.route("**/api/orders*", route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.action).toBe("confirm");
      confirmed.add(body.orderId);
      return route.fulfill({ json: { order: { id: body.orderId, status: "received", revision: 2 } } });
    }
    return route.fulfill({ json: { hasMore: false, statusCounts: { submitted: 2 - confirmed.size, received: confirmed.size }, items: ["o1", "o2"].map(id => ({
      id, customerName: `합성 매장 ${id}`, status: confirmed.has(id) ? "received" : "submitted", revision: confirmed.has(id) ? 2 : 1,
      deliveryDate: "2099-01-05", submittedAt: "2026-11-29T00:00:00Z", updatedAt: "2026-11-29T00:00:00Z",
      knownTotal: 1000, hasMarketPrice: false, supplyAmount: 1000, taxAmount: 0, requestMemo: "", deliveryAddress: "합성 주소", orderedBy: "합성 점주",
      lines: [{ name: "합성 품목", spec: "", unit: "봉", quantity: 1, unitPrice: 1000, supply: 1000, tax: 0, total: 1000, marketPrice: false, promotion: false }],
    })) } });
  });

  await page.goto("/orders");
  if (width === 390) await page.getByRole("button", { name: "메뉴 열기", exact: true }).click();
  const nav = page.getByRole("navigation", { name: "주요 작업공간", exact: true });
  const notifications = page.getByRole("region", { name: "회사 알림", exact: true });
  await expect(nav.getByRole("link", { name: "주문 관리 2", exact: true })).toBeVisible();
  await expect(notifications).toContainText("새 주문 2");
  await expect(notifications).toContainText("정보 변경 1");

  await page.getByRole("button", { name: "확인", exact: true }).first().click();
  // Existing confirmation event updates both consumers, without a screen change or timer advance.
  await expect(nav.getByRole("link", { name: "주문 관리 1", exact: true })).toHaveCount(1);
  await expect(notifications).toContainText("새 주문 1");
  await expect(notifications).toContainText("정보 변경 1");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  if (width === 390) {
    const badgeLink = nav.getByRole("link", { name: "주문 관리 1", exact: true });
    await badgeLink.scrollIntoViewIfNeeded();
    await expect(badgeLink).toBeInViewport();
    await page.screenshot({ path: info.outputPath("cx161-menu-390.png") });
  }
  await page.screenshot({ path: info.outputPath(`cx161-confirmed-${width}.png`), fullPage: true });

  await page.getByRole("button", { name: "확인", exact: true }).first().click();
  await expect(nav.getByRole("link", { name: "주문 관리", exact: true })).toHaveCount(1);
  await expect(notifications).toContainText("새 주문 0");
  expect(confirmed.size).toBe(2);

  countError = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(nav.getByRole("link", { name: "주문 관리 조회 실패", exact: true })).toHaveCount(1);
  countError = false;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(nav.getByRole("link", { name: "주문 관리", exact: true })).toHaveCount(1);
});
