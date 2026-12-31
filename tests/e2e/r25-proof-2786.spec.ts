import { expect, test } from "@playwright/test";

for (const width of [1440,1024,390]) {
  test(`CX-107 store link detail stays readable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    expect((await page.request.post("/api/customer/login", {
      data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" }
    })).ok()).toBeTruthy();

    await page.route("**/api/pricing-documents?**", route => route.fulfill({
      contentType: "application/json",
      body: JSON.stringify({ result: { items: [] } })
    }));
    await page.route("**/api/pricing-store-links?**", route => {
      const url = new URL(route.request().url());
      if (url.searchParams.has("linkId")) return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          ledgerExposure: "orders-only",
          items: [{ name: "긴 상품 이름도 모바일에서 잘립니다 없이 표시", spec: "1kg × 10봉", source: "promotion" }],
          events: [{ id: "event-1", event_type: "view", occurred_at: "2026-11-22T09:00:00.000Z", device_class: "mobile", actor_name: null }]
        })
      });
      return route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          catalogEnabled: false,
          hasMore: false,
          items: [{
            id: "link-1", kind: "document", customerId: "customer-1", customerName: "제이에스리테일 1호점",
            documentTitle: "11월 행사 단가표", documentVersion: 3, documentValidUntil: "2026-12-31", url: "https://store.example.test/link-1",
            issuedAt: "2026-11-22T08:00:00.000Z", expiresAt: "2026-12-22T08:00:00.000Z", revokedAt: null,
            canOrder: true, viewCount: 2, lastViewedAt: "2026-11-22T09:00:00.000Z",
            orderCount: 1, interest: "관심", stage: "열람"
          }, {
            id: "link-old", kind: "document", customerId: "customer-1", customerName: "제이에스리테일 1호점",
            documentTitle: "숨겨야 할 이전 버전", documentVersion: 2, documentValidUntil: "2026-11-30", url: "https://store.example.test/link-old",
            issuedAt: "2026-11-20T08:00:00.000Z", expiresAt: "2026-11-30T08:00:00.000Z", revokedAt: "2026-11-21T08:00:00.000Z",
            canOrder: false, viewCount: 1, lastViewedAt: "2026-11-20T09:00:00.000Z",
            orderCount: 0, interest: "", stage: "열람"
          }]
        })
      });
    });

    await page.goto("/revenue/pricing/links");
    const summary = page.locator("summary").filter({ hasText: "매장별 링크 (이전 방식)" });
    const list = page.getByRole("heading", { name: "매장별 링크", exact: true });
    await expect(summary.or(list)).toBeVisible();
  await page.screenshot({path:'r25-proof/2786-'+width+'-before.png',animations:'disabled',fullPage:true});
    if (await summary.isVisible() && !await list.isVisible()) await summary.click();
    await expect(list).toBeVisible();
    const workspace = list.locator("..");
    const documents = workspace.getByRole("combobox", { name: "문서별", exact: true });
    await expect(documents).toBeVisible();
    await documents.selectOption({ label: "11월 행사 단가표" });
    await expect(documents).toHaveValue("11월 행사 단가표");
  await page.screenshot({path:'r25-proof/2786-'+width+'-after.png',animations:'disabled',fullPage:true});
    await expect(page.getByText("숨겨야 할 이전 버전", { exact: true })).toHaveCount(0);
    await expect(workspace.getByRole("button", { name: "복사", exact: true })).toBeVisible();
    await page.getByLabel("제이에스리테일 1호점 링크 동작 더보기").click();
    await expect(page.getByRole("button", { name: "전달 기록" })).toBeVisible();
    await expect(page.getByRole("button", { name: "QR 보기" })).toBeVisible();
    await expect(page.getByRole("button", { name: "주문 끄기" })).toBeVisible();
    await expect(page.getByRole("button", { name: "회수", exact: true })).toHaveCount(0);
    await page.getByLabel("열람 0").check();
    await expect(page.getByRole("button", { name: "제이에스리테일 1호점" })).toHaveCount(0);
    await page.getByLabel("열람 0").uncheck();
    await page.getByRole("button", { name: "제이에스리테일 1호점" }).click();
    const detail = page.getByRole("region", { name: "매장 링크 상세" });
    await expect(detail.getByText("보이는 품목 · 가격 출처")).toBeVisible();
    await expect(detail.getByText("행사", { exact: true })).toBeVisible();
    await expect(detail.getByText("주문 기록만 표시", { exact: true })).toBeVisible();
    await expect(detail.getByText("view", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  });
}
