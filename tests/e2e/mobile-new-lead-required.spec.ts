import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`신규 리드 필수값을 보완한 후 한 행만 등록한다 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    const rows = { businessName: "합성상점", industry: "한식", address: "합성구", phone: "" };
    const sent: unknown[] = [];
    await page.route("**/api/leads/permits**", route => {
      if (route.request().method() === "GET") return route.fulfill({ json: { leads: [], salesAreas: [], salesRegionsConfigured: true } });
      sent.push(route.request().postDataJSON().rows);
      return route.fulfill({ json: { inserted: 1 } });
    });
    await page.goto("/mobile/leads?fixture=m2");
    await page.getByRole("button", { name: "신규 리드", exact: true }).click();
    const sheet = page.getByRole("dialog");
    const save = sheet.getByRole("button", { name: "리드 등록", exact: true });
    for (const key of ["businessName", "industry", "address"] as const) {
      const field = sheet.locator(`input[name="${key}"]`);
      await field.fill("   ");
      await save.click();
      await expect(field).toBeFocused();
      await expect(sheet.getByRole("alert")).toBeVisible();
      expect(sent).toEqual([]);
      await field.fill(rows[key]);
    }
    await save.click();
    await expect(sheet.getByRole("status")).toHaveText("리드를 등록했습니다.");
    expect(sent).toEqual([[rows]]);
  });
}
