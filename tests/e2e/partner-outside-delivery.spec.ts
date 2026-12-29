import { expect, test } from "@playwright/test";
import { authenticate, createTenantApp, onlyA, tenantA } from "./fixtures/tenant-isolation";
import { safeGoto } from "./fixtures/tenant-isolation-transport";

let app: Awaited<ReturnType<typeof createTenantApp>>;
test.beforeAll(async () => {
  test.setTimeout(300_000);
  app = await createTenantApp();
  await expect.poll(() => fetch(app.origin + "/store", { signal: AbortSignal.timeout(20_000) })
    .then(r => r.status).catch(() => 0), { timeout: 180_000 }).toBe(200);
});
test.afterAll(async () => { await app?.close(); });

for (const width of [390, 1440]) {
  test(`배송 권역 밖 매출처만 조회하고 다시 전체 보기 ${width}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: 900 });
    await authenticate(page.context(), app.origin, tenantA);
    const rows = [
      { customerName: "합성 권역외", address: "합성 지역 가", outsideDeliveryArea: true },
      { customerName: "합성 연결", address: "합성 지역 나", outsideDeliveryArea: false, deliveryTerritoryId: onlyA },
      { customerName: "합성 미조회", address: "합성 지역 다" },
      { customerName: "합성 공란", address: "", outsideDeliveryArea: true },
    ];
    await page.route(/\/api\/customers(\?|$)/, route => route.fulfill({ json: {
      source: "supabase", truncated: false, customers: rows.map(row => ({
        ...row, id: crypto.randomUUID(), monthlyRevenue: 0, memoCount: 0, visitCount: 0,
      })),
    } }));
    await page.route(/\/api\/customers\/[^/]+\/order-status/, route => route.fulfill({ json: {
      orderable: false, headline: "합성 확인 대기",
    } }));
    await safeGoto(page, app.origin + "/crm/timeline?section=partners", { waitUntil: "domcontentloaded", timeout: 180_000 });
    const list = page.getByRole("region", { name: "매출처 목록" });
    const outside = page.getByRole("checkbox", { name: "배송 권역 밖만 보기" });
    const row = (name: string) => list.getByRole("button", { name: new RegExp("^" + name) }).first();
    for (const item of rows) await expect(row(item.customerName)).toBeVisible({ timeout: 75_000 });
    await outside.check();
    await expect(row(rows[0].customerName)).toBeVisible();
    for (const item of rows.slice(1)) await expect(row(item.customerName)).toHaveCount(0);
    await row(rows[0].customerName).click();
    await expect(page.getByRole("region", { name: "매출처 상세" })).toContainText("배송 권역 · 배송 권역 밖");
    await outside.uncheck();
    for (const item of rows) await expect(row(item.customerName)).toBeVisible();
  });
}
