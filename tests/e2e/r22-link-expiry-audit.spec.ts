import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";

// Investigation only. Deliberately exposes a wrong 'normal' status; not a feature-completion test.
for (const width of [1440, 390]) test(`R22 link expiry must not look normal at ${width}px`, async ({ page }, info) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  await page.clock.setFixedTime(new Date("2026-11-30T03:00:00Z"));
  expect((await page.request.post("/api/customer/login", { data: {
    email: "ci-owner@example.test", password: "ci-owner-layout-password-2026",
  } })).ok()).toBeTruthy();
  await page.route("**/api/customer/order-notification-count", route => route.fulfill({ json: { count: 0 } }));
  await page.route("**/api/pricing-documents?**", route => route.fulfill({ json: { result: { items: [] } } }));
  const links = [
    { id: "expired-catalog", kind: "catalog", customerName: "합성 만료 전체 상품", documentTitle: "전체 상품", documentVersion: null, documentValidUntil: null, expiresAt: "2026-11-29T00:00:00Z", revokedAt: null },
    { id: "expired-document", kind: "document", customerName: "합성 만료 매장 문서", documentTitle: "합성 단가표", documentVersion: 1, documentValidUntil: "2099-12-31", expiresAt: "2026-11-29T00:00:00Z", revokedAt: null },
    { id: "active", kind: "catalog", customerName: "합성 정상 링크", documentTitle: "전체 상품", documentVersion: null, documentValidUntil: null, expiresAt: "2099-12-31T00:00:00Z", revokedAt: null },
    { id: "revoked", kind: "document", customerName: "합성 회수 링크", documentTitle: "합성 단가표", documentVersion: 1, documentValidUntil: "2099-12-31", expiresAt: "2099-12-31T00:00:00Z", revokedAt: "2026-11-29T00:00:00Z" },
  ].map(link => ({ ...link, url: "/store#synthetic-audit-only", issuedAt: "2026-11-28T00:00:00Z", canOrder: true,
    viewCount: 2, lastViewedAt: "2026-11-29T00:00:00Z", orderCount: 1, interest: "관심", stage: "열람(2회)" }));
  let writes = 0;
  await page.route("**/api/pricing-store-links?**", route => {
    if (route.request().method() !== "GET") writes++;
    return route.fulfill({ json: { items: links, hasMore: false, catalogEnabled: true } });
  });
  await page.goto("/revenue/pricing/links");
  const expired = page.locator("tbody tr").filter({ has: page.getByRole("button", { name: "합성 만료 전체 상품", exact: true }) });
  await expect(expired).toBeVisible();
  const rowText = await expired.innerText();
  const observation = {
    base: "13e1e409950f147d886a8b658b409127553ffa73", width,
    serverFixture: { expiresAt: links[0].expiresAt, revokedAt: null, documentValidUntil: null },
    renderedExpiredRow: rowText,
    renderedRows: await page.locator("tbody tr").allTextContents(), writes,
    overflow: await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3),
    boundary: "UI response fixture only; no server resolver, analytics write, or operating database validation",
  };
  await writeFile(info.outputPath(`r22-link-expiry-${width}.json`), JSON.stringify(observation, null, 2));
  await page.screenshot({ path: info.outputPath(`r22-link-expiry-${width}.png`), fullPage: true });
  expect(writes).toBe(0);
  // Expected regression failure on current main: link expiry is independent of document validity.
  expect(rowText).not.toContain("정상");
});
