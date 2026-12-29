import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`리드 상세에서 거절을 되돌리면 이전 사유가 저장되지 않는다 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    const lead = { id: "fake", businessName: "합성상점", address: "합성구", phone: "", industryPrimary: "한식", status: "연락 완료",
      lastContactAt: new Date().toISOString(), industryTags: [], nextActionReasons: [], isActive: true, isTargetIndustry: true,
      createdAt: new Date().toISOString(), scoreTotal: 50 };
    const writes: string[] = [];
    await page.route("**/api/leads/permits?**", route => route.fulfill({ json: { leads: [lead], salesAreas: [], salesRegionsConfigured: true } }));
    await page.route("**/api/leads/permits/fake/actions**", route => route.fulfill({ json: { actions: [] } }));
    await page.route("**/api/leads/permits/fake/action", route => {
      writes.push(route.request().postDataJSON().result);
      return route.fulfill({ json: { status: "견적 발송" } });
    });
    await page.route("**/api/leads/favorites?**", route => route.fulfill({ json: { favorites: [] } }));
    await page.goto("/mobile/leads?fixture=m2");
    await page.locator("#lead-list").getByText(lead.businessName, { exact: true }).click();
    const detail = page.getByRole("dialog");
    const stage = detail.getByLabel("리드 상태 바꾸기");
    await stage.selectOption("거절");
    await detail.getByLabel("거절 사유").selectOption({ index: 1 });
    await stage.selectOption("연락 완료");
    await expect(detail.getByLabel("거절 사유")).toHaveCount(0);
    expect(writes).toEqual([]);
    await stage.selectOption("견적 발송");
    await expect(stage).toHaveValue("견적 발송");
    expect(writes).toEqual(["견적 발송"]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
