import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`V1 배송 편성을 한 페이지에서 관리한다 ${viewport.width}px`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport });
    try {
      const login = await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } });
      expect(login.ok()).toBeTruthy();
      const page = await context.newPage();
      await page.route("**/api/customer/route-units", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        const body = route.request().postDataJSON();
        await route.fulfill({ json: { routeUnits: [{ ...body, id: "fixture-route-unit", companyId: "fixture-company", territoryName: "강남 권역", currentVehicleName: "냉장 트럭", currentVehiclePlateNumber: "12가3456", defaultDriverName: body.defaultDriverStaffMemberId === "fixture-driver-2" ? "이대체" : "김배송", createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z" }] } });
      });
      const response = await page.goto("/dashboard/settings/routes", { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByRole("heading", { name: "배송 편성" })).toBeVisible();
      await expect(page.getByTestId("delivery-ops-one-page")).toContainText("1호차");
      await expect(page.getByTestId("delivery-ops-one-page")).toContainText("김배송");
      await expect(page.getByTestId("delivery-ops-one-page")).toContainText("12가3456");
      await page.getByLabel("1호차 기본 기사").selectOption("fixture-driver-2");
      await page.getByRole("button", { name: "저장", exact: true }).click();
      await expect(page.getByText("호차를 저장했습니다.")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 3)).toBeTruthy();
      await page.screenshot({ path: testInfo.outputPath(`delivery-ops-${viewport.width}.png`), fullPage: true });
    } finally {
      await context.close();
    }
  });
}
