import { expect, test } from "@playwright/test";

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`CC29-09 미연결 점검과 일괄 호차 지정 ${viewport.width}px`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport });
    try {
      expect((await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
      const page = await context.newPage();
      let sent: { customerIds?: string[]; deliveryVehicle?: string } | null = null;
      await page.route("**/api/customers/bulk-vehicle", async (route) => {
        sent = route.request().postDataJSON();
        await route.fulfill({ json: { updated: sent?.customerIds?.length ?? 0 } });
      });
      expect((await page.goto("/dashboard/settings/routes", { waitUntil: "domcontentloaded" }))?.ok()).toBeTruthy();
      const panel = page.getByTestId("route-link-check");
      await expect(panel).toBeVisible();
      // fixture: 거래처 3곳 중 2곳이 미연결(비어 있음 1 · 등록 안 된 이름 1), 호차 1호차는 기사·차량 모두 있음
      await expect(page.getByTestId("link-check-customers")).toContainText("2곳");
      await expect(page.getByTestId("link-check-customers")).toContainText("비어 있음 1 · 등록 안 된 이름 1");
      await expect(page.getByTestId("link-check-drivers")).toContainText("0대");
      await expect(page.getByRole("button", { name: /^호차 지정/ })).toBeDisabled();
      await page.getByRole("button", { name: /모두 선택/ }).click();
      await page.getByLabel("지정할 호차").selectOption("1호차");
      await page.getByRole("button", { name: "호차 지정 (2)" }).click();
      await expect(page.getByText("2곳을 1호차에 지정했습니다.")).toBeVisible();
      expect(sent).toEqual({ customerIds: ["fixture-customer-1", "fixture-customer-2"], deliveryVehicle: "1호차" });
      await expect(page.getByTestId("link-check-customers")).toContainText("0곳");
      await expect(panel).toContainText("모두 연결돼 있습니다.");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 3)).toBeTruthy();
      await panel.screenshot({ path: testInfo.outputPath(`route-link-check-${viewport.width}.png`) });
    } finally {
      await context.close();
    }
  });
}
