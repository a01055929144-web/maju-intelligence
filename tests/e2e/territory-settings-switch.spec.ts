import { expect, test } from "@playwright/test";
import { authenticate, createTenantApp, onlyA, onlyB, tenantA, tenantB } from "./fixtures/tenant-isolation";
import { safeGoto } from "./fixtures/tenant-isolation-transport";

let app: Awaited<ReturnType<typeof createTenantApp>>;
test.beforeAll(async () => {
  test.setTimeout(300_000);
  app = await createTenantApp({ multiCompanyAccount: true });
  await expect.poll(() => fetch(app.origin + "/store", { signal: AbortSignal.timeout(135_000) })
    .then(async r => { await r.arrayBuffer(); return r.status; }).catch(() => 0), { timeout: 240_000 }).toBe(200);
});
test.afterAll(async () => { await app?.close(); });

for (const width of [390, 1440]) {
  test(`배송 권역 저장과 회사 전환 중 저장 대상 유지 ${width}`, async ({ page }) => {
    test.setTimeout(720_000);
    page.setDefaultTimeout(60_000);
    await page.setViewportSize({ width, height: 900 });
    await authenticate(page.context(), app.origin, tenantA);
    // Next dev가 화면 전환 도중 회사 설정을 처음 컴파일하지 않게 준비한다.
    const warm = await page.request.get(app.origin + "/dashboard/settings/company?tab=order", { timeout: 145_000 });
    expect(warm.status()).toBe(200);
    await warm.dispose();
    const a = { id: onlyA, name: "합성 A권역", is_active: true };
    const b = { id: onlyB, name: "합성 B권역", is_active: true };
    const writes: unknown[] = [];
    const days = new Map([[tenantA, [1]], [tenantB, [5]]]);
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    // 회사 기본 정보가 준비돼야 주문 탭의 실제 설정 컴포넌트가 마운트된다.
    await page.route(app.origin + "/api/company-profile**", route => route.fulfill({
      json: { company: { name: "합성 회사" }, values: {}, fileUrls: {}, canEdit: true, canEditLocked: true, isAdmin: false },
    }));
    await page.route(app.origin + "/api/customer/territories", async route => {
      const body = route.request().postDataJSON();
      writes.push({ name: body.name, areas: body.areas });
      await route.fulfill({ json: { id: a.id, territories: [{ ...a, isActive: true, areas: body.areas, defaultStaff: [] }] } });
    });
    await page.route(app.origin + "/api/pricing-order-settings**", async route => {
      const request = route.request();
      if (request.method() === "POST") {
        const { companyId, territoryId, weekdays, action } = request.postDataJSON();
        writes.push({ companyId, territoryId, weekdays, action });
        expect(territoryId).toBe(companyId === tenantA ? a.id : b.id);
        days.set(companyId, weekdays);
        return route.fulfill({ json: { ok: true } });
      }
      const company = new URL(request.url()).searchParams.get("companyId");
      expect([tenantA, tenantB]).toContain(company);
      const item = company === tenantA ? a : b;
      if (company === tenantB) await pending;
      await route.fulfill({ json: { settings: null, holidays: [], customers: [], territories: [item],
        territoryRules: [{ territory_id: item.id, delivery_weekdays: days.get(company!) }] } });
    });
    const go = async (path: string) => {
      const response = await safeGoto(page, app.origin + path, { waitUntil: "commit", timeout: 240_000 });
      expect(response?.status()).toBe(200);
    };
    const save = page.getByRole("button", { name: "권역 저장", exact: true });
    await go("/dashboard/settings/routes");
    const input = page.getByPlaceholder("예: 강남권");
    await expect(async () => {
      await input.clear();
      await input.fill(a.name);
      await expect(save).toBeEnabled({ timeout: 1000 });
    }).toPass({ timeout: 45_000 });
    await page.getByRole("checkbox", { name: "서울특별시 전체", exact: true }).check();
    await expect(input).toHaveValue(a.name);
    await save.click();
    await expect(page.getByText("권역을 저장했습니다.", { exact: true })).toBeVisible();
    expect(writes).toEqual([{ name: a.name, areas: ["서울특별시"] }]);

    const select = page.getByLabel("배송 권역", { exact: true });
    const region = page.locator("section").filter({ has: page.getByRole("heading", { name: "권역별 배송", exact: true }) }).last();
    const day = (name: string) => region.getByRole("checkbox", { name, exact: true });
    const companyPath = "/dashboard/settings/company?tab=order";
    const pricing = "/revenue/pricing/order-settings";
    await go(companyPath);
    await expect(select.locator("option", { hasText: a.name })).toHaveCount(1);
    await select.selectOption(a.id);
    await expect(day("월")).toBeChecked();
    await day("수").check();
    await save.click();
    await expect(page.getByText("저장되었습니다.", { exact: true }).first()).toBeVisible();
    await go(pricing);
    await expect(select.locator("option", { hasText: a.name })).toHaveCount(1);
    await select.selectOption(a.id);
    await expect(day("수")).toBeChecked();
    await expect(day("월")).toBeChecked();
    const switchTo = async (label: string) => {
      await go("/workspaces");
      await page.waitForLoadState("load", { timeout: 120_000 });
      await expect(page.getByRole("heading", { name: "회사 선택", exact: true })).toBeVisible();
      await expect.poll(() => new URL(page.url()).pathname, { timeout: 90_000 }).toBe("/workspaces");
      const card = page.locator("div.grid").filter({ has: page.getByText(label, { exact: true }) }).last();
      const changed = page.waitForResponse(r => new URL(r.url()).pathname === "/api/customer/workspaces" &&
        r.request().method() === "POST", { timeout: 30_000 });
      await card.getByRole("button", { name: "열기", exact: true }).click();
      const switched = await changed;
      expect(switched.status()).toBe(200);
      await expect.poll(() => new URL(page.url()).pathname, { timeout: 90_000 }).toBe("/dashboard");
    };
    await switchTo("TENANT_B_company");
    const loading = page.waitForRequest(r => r.url().startsWith(app.origin + "/api/pricing-order-settings?") &&
      new URL(r.url()).searchParams.get("companyId") === tenantB);
    try {
      await Promise.all([go(pricing), loading]);
      await expect(save).toBeHidden();
      await expect(select.locator("option", { hasText: a.name })).toHaveCount(0);
    } finally { release(); }
    await select.selectOption(b.id);
    await expect(day("금")).toBeChecked();
    await expect(day("수")).not.toBeChecked();
    await day("화").check();
    await save.click();
    await expect(page.getByRole("status").filter({ hasText: "저장되었습니다." })).toBeVisible();
    await go(pricing);
    await select.selectOption(b.id);
    await expect(day("화")).toBeChecked();
    await expect(day("금")).toBeChecked();
    await switchTo("TENANT_A_company");
    await go(companyPath);
    await expect(select.locator("option", { hasText: b.name })).toHaveCount(0);
    await select.selectOption(a.id);
    await expect(day("월")).toBeChecked();
    await expect(day("수")).toBeChecked();
    await expect(day("금")).not.toBeChecked();
    expect(writes.slice(1)).toEqual([
      { companyId: tenantA, territoryId: onlyA, weekdays: [1, 3], action: "territory" },
      { companyId: tenantB, territoryId: onlyB, weekdays: [2, 5], action: "territory" },
    ]);
  });
}
