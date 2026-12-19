import { expect, test } from "@playwright/test";

const completedAt = "2026-11-18T10:00:00.000Z";

test("R23 기사 완료 상태와 시각이 매장·고객사 주문 화면에서 같다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let driverCompletedAt = "";
  await page.route("**/api/mobile/driver-route-actions", async route => {
    if (route.request().method() !== "PATCH") return route.continue();
    driverCompletedAt = completedAt;
    return route.fulfill({ json: { completedAt, customerIds: route.request().postDataJSON().customerIds, ok: true, stopIds: ["20000000-0000-4000-8000-000000000001"] } });
  });
  await page.goto("/mobile/today/cx108-preview");
  await page.getByRole("button", { name: "남은 3곳 전체 완료" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "3곳 완료" }).click();
  await expect(page.getByText("3곳 완료 · 5초 안에 되돌릴 수 있어요.")).toBeVisible();
  expect(driverCompletedAt).toBe(completedAt);

  await page.goto("/store?fixture=s6-history&view=history");
  const deliveredStatusCell = page.getByRole("cell")
    .filter({ has: page.locator('[data-order-status="delivered"]') })
    .filter({ hasText: /26\. 11\. 18\..*오후 7:00/ });
  await expect(deliveredStatusCell).toHaveCount(1);
  await expect(deliveredStatusCell.locator('[data-order-status="delivered"]')).toHaveText("배송 완료");
  await expect(deliveredStatusCell).toContainText(/26\. 11\. 18\..*오후 7:00/);

  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/orders*", route => route.fulfill({ json: { hasMore: false, items: [{
    id: "40000000-0000-4000-8000-000000000001", customerName: "합성 완료 매장", deliveryAddress: "서울 송파구 합성로 1",
    orderedBy: "합성 점주", deliveryDate: "2026-11-18", status: "delivered", knownTotal: 11000, hasMarketPrice: false,
    supplyAmount: 10000, taxAmount: 1000, loadingPosition: "후문", recipientPhoneLast4: "0001", deliveryPasswordSet: false,
    requestMemo: "", submittedAt: "2026-11-18T09:00:00.000Z", updatedAt: completedAt, revision: 3, lines: [],
  }], statusCounts: { delivered: 1 } } }));
  await page.goto("/orders");
  await page.getByRole("button", { name: "합성 완료 매장" }).click();
  const history = page.getByRole("dialog", { name: "합성 완료 매장 주문 상세" }).getByText(/배송 완료 ·/);
  await expect(history).toContainText("26. 11. 18. 오후 7:00");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

for (const width of [1440, 390]) test(`R26 D3 기사 완료 뒤 매장 내역에서 상태·사진·수령 확인이 이어진다 at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.route("**/api/store/order-delivery-photos?*", route => route.fulfill({ json: { photos: [
    { id: "50000000-0000-4000-8000-000000000001", sortOrder: 1, url: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==" },
  ] } }));

  await page.goto("/store?fixture=s6-history&view=history");
  await page.getByText("주문 상세", { exact: true }).click();

  await expect(page.getByRole("list", { name: "배송 단계" }).locator('[aria-current="step"]')).toContainText("배송 완료");
  await expect(page.getByRole("region", { name: "배송 사진" }).getByRole("link", { name: "배송 사진 1" })).toBeVisible();
  await expect(page.getByRole("region", { name: "수령 확인" }).getByRole("button", { name: "수량 맞음" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});

for (const width of [1440, 390]) test(`R26 N3 고객사 주문 목록과 상세가 같은 배송 상태를 표시한다 at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/orders*", route => route.fulfill({ json: { hasMore: false, items: [{
    id: "40000000-0000-4000-8000-000000000001", customerName: "합성 완료 매장", deliveryAddress: "서울 송파구 합성로 1",
    orderedBy: "합성 점주", deliveryDate: "2026-12-01", status: "delivered", knownTotal: 11000, hasMarketPrice: false,
    supplyAmount: 10000, taxAmount: 1000, loadingPosition: "후문", recipientPhoneLast4: "0001", deliveryPasswordSet: false,
    requestMemo: "", submittedAt: "2026-12-01T00:00:00.000Z", updatedAt: completedAt, revision: 3, lines: [],
    deliveryStatus: { attachmentCount: 1, completedAt, confirmedVehicle: "1호차" },
  }], statusCounts: { delivered: 1 } } }));

  await page.goto("/orders");
  await expect(page.getByText(/1호차.*사진 있음/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath(`R26-N3-delivery-status-list-${width}.png`), fullPage: true });
  await page.getByRole("button", { name: "합성 완료 매장" }).click();
  await expect(page.getByTestId("delivery-status-detail")).toContainText("확정 호차 1호차");
  await expect(page.getByTestId("delivery-status-detail")).toContainText("사진 있음");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath(`R26-N3-delivery-status-detail-${width}.png`), fullPage: true });
});
