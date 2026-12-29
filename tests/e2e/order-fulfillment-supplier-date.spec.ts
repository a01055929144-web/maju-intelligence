import { expect, test } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";
const line = (supplier: string) => ({
  orderId: "excel:b1:r1", customerName: "합성 식당", deliveryDate: "2026-12-01", territory: "동부", vehicle: "1호차", requestMemo: "",
  productId: "p1", productName: "양파", specification: "1kg", unit: "봉", quantity: 2, marketPrice: false, trackingEnabled: false,
  supplierNames: [supplier], mode: "purchase", source: "excel", supplier,
});

for (const width of [1440, 390]) test(`supplier report selects a valid supplier after changing date at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 900 : 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/orders/fulfillment*", async (route) => {
    const date = new URL(route.request().url()).searchParams.get("deliveryDate");
    const items = date === "2026-12-02" ? [line("합성 매입처 A")] : [line("합성 매입처 A"), line("합성 매입처 B")];
    return route.fulfill({ json: { items, overview: { deliveryDate: date || "2026-12-01", confirmedCount: 0, needsConfirmationCount: 0 } } });
  });

  await page.goto(`/orders/fulfillment?companyId=${companyId}`);
  await page.getByRole("tab", { name: "매입처 발주서", exact: true }).click();
  const supplier = page.getByLabel("매입처");
  await supplier.selectOption("합성 매입처 B");
  await expect(supplier).toHaveValue("합성 매입처 B");
  await page.getByRole("textbox", { name: "배송일", exact: true }).fill("2026-12-02");
  await expect(supplier).toHaveValue("합성 매입처 A");
  await expect(page.getByTestId("fulfillment-print-paper")).toContainText("합성 매입처 A");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
