import { expect, test } from "@playwright/test";

// FEATURE_NEW_STORE_REVIEW_V2가 켜진 서버에서만 돈다(CI 기본 설정은 꺼짐).
test.skip(process.env.FEATURE_NEW_STORE_REVIEW_V2 !== "true", "NEW_STORE_REVIEW_V2 off");

const shot = (name: string, width: number) => ({ path: `docs/captures/r35-payment-terms/${name}-${width}.png`, fullPage: true });

for (const width of [1440, 390]) test(`결제 조건 관리와 새 매장 확인 칸 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const terms = ["선불", "주말 결제", "월말 결제"].map((label, index) => ({ id: `40000000-0000-4000-8000-00000000000${index + 1}`, label, hidden: false }));
  await page.route(/\/api\/payment-terms/, async (route) => {
    const body = route.request().postDataJSON?.() as { action?: string; id?: string; hidden?: boolean; label?: string } | null;
    if (body?.action === "add") terms.push({ id: "40000000-0000-4000-8000-000000000009", label: body.label!, hidden: false });
    if (body?.action === "update") Object.assign(terms.find((term) => term.id === body.id)!, body.hidden === undefined ? { label: body.label } : { hidden: body.hidden });
    return route.fulfill({ json: { terms } });
  });
  await page.route(/\/api\/business-partners\/new-stores/, (route) => route.request().method() === "POST"
    ? route.fulfill({ json: { candidates: [] } })
    : route.fulfill({ json: { items: [{ storeAccountId: "20000000-0000-4000-8000-000000000001", customerId: "10000000-0000-4000-8000-000000000001", name: "새 합성 매장", address: "서울 합성로 1", businessNumber: null, createdAt: "2026-11-18T00:00:00Z" }], firstOrders: {} } }));

  await page.goto("/dashboard/settings/company?tab=payment");
  const card = page.getByRole("region", { name: "결제 조건" });
  await card.getByRole("textbox", { name: "새 결제 조건" }).fill("15일 결제");
  await card.getByRole("button", { name: "추가", exact: true }).click();
  await card.getByRole("button", { name: "주말 결제 숨기기" }).click();
  await expect(card.getByRole("button", { name: "주말 결제 다시 보이기" })).toBeVisible();
  await card.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot(shot("settings", width));

  await page.goto("/partners/new-stores");
  await page.getByRole("list", { name: "새 매장 목록" }).getByRole("button").first().click();
  const select = page.getByRole("combobox", { name: /결제 조건/ });
  await expect(select.locator("option")).toHaveText(["나중에 정하기", "선불", "월말 결제", "15일 결제"]);
  await page.screenshot(shot("review", width));
});
