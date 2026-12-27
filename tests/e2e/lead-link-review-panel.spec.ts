import { expect, test } from "@playwright/test";

// 12/27 CC-F10: 리드 화면 "리드 연결 확인" — 후보 중 하나를 골라 연결. 합성 값만.
for (const width of [1440, 390]) test(`리드 연결 확인: 후보를 골라 연결 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let resolved = false;
  const posts: unknown[] = [];
  await page.route("**/api/leads/link-reviews", async (route) => {
    if (route.request().method() === "POST") { posts.push(route.request().postDataJSON()); resolved = true; return route.fulfill({ json: { ok: true } }); }
    return route.fulfill({ json: { reviews: resolved ? [] : [
      { reviewType: "customer_link_review", customerId: "40000000-0000-4000-8000-0000000000c1", customerName: "합성 거래처", storeAccountId: null, blockedReason: null, candidates: [
        { id: "30000000-0000-4000-8000-0000000000a1", name: "합성 거래처 본점", address: "서울 합성로 1", status: "신규 수집" },
        { id: "30000000-0000-4000-8000-0000000000a2", name: "합성 거래처", address: "서울 합성로 1-1", status: "신규 수집" }
      ] },
      { reviewType: "customer_link_review", customerId: null, customerName: "같은 이름", storeAccountId: null, blockedReason: "ambiguous_customer", candidates: [{ id: "30000000-0000-4000-8000-0000000000a3", name: "같은 이름", address: "", status: "" }] }
    ] } });
  });
  await page.goto("/leads?type=permit");
  const panel = page.getByRole("region", { name: "리드 연결 확인" });
  await expect(panel).toContainText("리드 연결 확인 1건");
  await expect(panel).toContainText("보류 1건");
  await panel.getByRole("button", { name: "합성 거래처을(를) 합성 거래처 본점 리드로 연결" }).click();
  await expect(panel).toHaveCount(0);
  expect(posts).toEqual([{ customerId: "40000000-0000-4000-8000-0000000000c1", leadId: "30000000-0000-4000-8000-0000000000a1" }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
