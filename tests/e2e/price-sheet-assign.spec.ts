import { expect, test } from "@playwright/test";

// FEATURE_NEW_STORE_REVIEW_V2가 켜진 서버에서만 돈다(CI는 전용 단계에서 켠다).
test.skip(process.env.FEATURE_NEW_STORE_REVIEW_V2 !== "true", "NEW_STORE_REVIEW_V2 off");

const shot = (name: string, width: number) => ({ path: `docs/captures/r35-price-sheet-assign/${name}-${width}.png` });

for (const width of [1440, 390]) test(`새 매출처 확인 뒤 단가표 지정·실패·다시 지정 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const calls: string[] = [];
  await page.route(/\/api\/payment-terms/, (route) => route.fulfill({ json: { terms: [] } }));
  await page.route(/\/api\/business-partners\/new-stores/, (route) => {
    const body = route.request().method() === "POST" ? route.request().postDataJSON() as { action?: string } : null;
    if (body?.action === "confirm_customer") { calls.push("confirm"); return route.fulfill({ json: { customerId: "10000000-0000-4000-8000-000000000001" } }); }
    if (body) return route.fulfill({ json: { candidates: [] } });
    return route.fulfill({ json: { items: calls.includes("confirm") ? [] : [{ storeAccountId: "20000000-0000-4000-8000-000000000001", customerId: "10000000-0000-4000-8000-000000000001", name: "새 합성 매장", address: "서울 합성로 1", businessNumber: null, createdAt: "2026-11-18T00:00:00Z" }], firstOrders: {} } });
  });
  await page.route(/\/api\/customers\/price-sheet/, (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { sheets: [{ id: "50000000-0000-4000-8000-000000000001", title: "12월 합성 단가표" }] } });
    calls.push("assign");
    return calls.filter((call) => call === "assign").length === 1
      ? route.fulfill({ status: 409, json: { message: "기간이 지난 단가표예요" } })
      : route.fulfill({ json: { changed: true } });
  });

  await page.goto("/partners/new-stores");
  await page.getByRole("list", { name: "새 매장 목록" }).getByRole("button").first().click();
  await page.getByRole("combobox", { name: /적용 단가표/ }).selectOption({ label: "12월 합성 단가표" });
  await page.screenshot(shot("select", width));
  await page.getByRole("button", { name: "새 매출처로 확인하고 주문 받기" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("지정하면 이 매장에 보이는 가격이 바로 바뀝니다");
  expect(calls).toEqual(["confirm"]);
  await page.screenshot(shot("confirm", width));
  await dialog.getByRole("button", { name: "지정", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "확인은 됐어요. 단가표 지정은 실패했어요. 기간이 지난 단가표예요" })).toBeVisible();
  await page.screenshot(shot("failed", width));
  await page.getByRole("button", { name: "다시 지정" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "지정", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "지정했어요" })).toBeVisible();
  expect(calls).toEqual(["confirm", "assign", "assign"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
