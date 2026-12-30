import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`리드 상세에서 이메일을 여는 동작과 발송 기록 저장을 구분한다 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

    const createdAt = new Date().toISOString();
    const lead = {
      id: "30000000-0000-4000-8000-000000000202", businessName: "합성상점", address: "합성구", email: "lead@example.test", phone: "",
      industryPrimary: "한식", status: "연락 완료", lastContactAt: createdAt, industryTags: [], nextActionReasons: [],
      isActive: true, isTargetIndustry: true, createdAt, updatedAt: createdAt, scoreTotal: 50,
      isDuplicate: false, leadPeriod: "new", isTemporaryOperation: false, isTemporaryOperationSuspected: false, scoreBreakdown: {},
    };
    const writes: unknown[] = [];
    await page.route("**/api/**", route => route.fulfill({ json: {} }));
    await page.route("**/api/leads/permits?**", route => route.fulfill({ json: { leads: [lead], salesAreas: [], salesRegionsConfigured: true } }));
    await page.route("**/api/leads/favorites?**", route => route.fulfill({ json: { favorites: [] } }));
    await page.route("**/api/leads/outreach-policy*", route => route.fulfill({ json: { acknowledged: true } }));
    await page.route(`**/api/leads/permits/${lead.id}/actions**`, route => route.fulfill({ json: { actions: [] } }));
    await page.route(`**/api/leads/permits/${lead.id}/action`, route => {
      const payload = route.request().postDataJSON();
      writes.push(payload);
      return route.fulfill({ json: { action: { ...payload, id: "activity-1", createdAt } } });
    });
    const listReady = page.waitForResponse(response => response.url().includes("/api/leads/permits?"));
    await page.goto("/mobile/leads");
    await listReady;
    await page.locator('#lead-list [aria-label="리드 탭"]').getByRole("button", { name: "전체", exact: true }).click();
    await page.locator("#lead-list").getByText(lead.businessName, { exact: true }).click({ timeout: 11000 });
    const detail = page.getByRole("dialog");
    const memo = "합성 방문 후 견적 안내";
    await detail.getByRole("textbox", { name: "보낼 문구" }).fill(memo, { timeout: 6000 });
    const mail = detail.locator('a[href^="mailto:"]');
    const href = new URL(await mail.getAttribute("href") || "");
    expect(href.pathname).toBe(lead.email);
    expect(href.searchParams.get("body")).toContain(memo);
    await mail.evaluate(link => link.addEventListener("click", event => event.preventDefault(), { once: true }));
    await mail.click({ timeout: 7000 });
    expect(writes).toEqual([]);
    await detail.getByRole("button", { name: "이메일 보냈음 기록" }).click({ timeout: 7000 });
    await expect(detail.getByText("과거 컨택 전체 흐름").locator("..").getByText(memo, { exact: true })).toBeVisible();
    expect(writes).toEqual([expect.objectContaining({ actionType: "email", result: "이메일 발송", memo: expect.stringContaining(memo) })]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await detail.screenshot({ path: test.info().outputPath(`lead-17-${width}.png`) });
  });
}
