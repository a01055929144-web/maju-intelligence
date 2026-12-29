import { expect, test } from "@playwright/test";
import { authenticate, createTenantApp, onlyA, onlyB, tenantA } from "./fixtures/tenant-isolation";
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
  test(`매출처 배송지 미입력 안내에서 연결한 매장 링크 확인 ${width}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width, height: 900 });
    await authenticate(page.context(), app.origin, tenantA);
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined });
    });
    const href = "/store?companyId=" + tenantA + "&storeAccountId=" + onlyB + "#store-address-management";
    await page.route(/\/api\/customers(\?|$)/, route => route.fulfill({ json: {
      source: "supabase", truncated: false, customers: [
        { id: onlyA, customerName: "합성 미연결", address: "", monthlyRevenue: 0, memoCount: 0, visitCount: 0 },
        { id: onlyB, customerName: "합성 연결", address: "", monthlyRevenue: 0, memoCount: 0, visitCount: 0 },
      ],
    } }));
    await page.route(/\/api\/customers\/[^/]+\/order-status/, route => {
      const connected = new URL(route.request().url()).pathname === "/api/customers/" + onlyB + "/order-status";
      return route.fulfill({ json: { orderable: false, headline: "상세 주소 없음",
        deliveryInfo: { addressEditHref: connected ? href : null,
          missing: [{ key: "addressDetail", label: "상세 주소" }], passwordSet: false } } });
    });
    await safeGoto(page, app.origin + "/crm/timeline?section=partners", { waitUntil: "domcontentloaded", timeout: 180_000 });
    const list = page.getByRole("region", { name: "매출처 목록" });
    const detail = page.getByRole("region", { name: "매출처 상세" });
    const send = detail.getByRole("button", { name: "매장 링크 보내기" });
    const open = async (name: string) => {
      await list.getByRole("button", { name: new RegExp("^" + name) }).first().click({ timeout: 75_000 });
      await expect(detail).toContainText(name);
      await expect(detail.getByTestId("order-status-delivery-info")).toContainText("상세 주소");
    };
    await open("합성 미연결");
    await expect(detail.getByRole("link", { name: "매장 연결 확인" })).toBeVisible();
    await expect(send).toHaveCount(0);
    await list.scrollIntoViewIfNeeded();
    await open("합성 연결");
    const guide = detail.getByTestId("order-status-address-guide");
    await expect(guide).toContainText("점주·관리자 로그인");
    await send.click();
    await expect(guide.getByRole("button", { name: "매장 링크 복사" })).toBeVisible();
    await expect(guide.getByRole("link", { name: "매장 계정으로 배송지 수정" })).toHaveAttribute("href", href);
    await expect(guide.getByText("링크를 복사해 점주에게 보내세요.")).toBeVisible();
  });
}
