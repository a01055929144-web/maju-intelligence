import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) test(`첫 주문 판매가 저장 후 재조회하여 단가표 작성으로 이동 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const id = crypto.randomUUID();
  let price = 0;
  const writes: unknown[] = [];
  const reads: number[] = [];
  await page.route("**/api/dashboard/first-order?*", route => {
    reads.push(price);
    return route.fulfill({ json: { product: true, customer: true, territory: true, sheet: false, link: false, order: false, unpricedCount: price === 0 ? 1 : 0 } });
  });
  await page.route("**/api/price-sheets?*", route => {
    if (route.request().method() === "POST") {
      const command = route.request().postDataJSON();
      writes.push(command);
      if (command.action === "direct" && command.productId === id) price = command.price;
    }
    const item = { id, name: "합성품목", active: true, category: "합성", cost: 1000, price, directPrice: price || null, groupId: null, itemMargin: null, appliedCost: 1000, appliedMargin: 0, appliedRounding: 10 };
    return route.fulfill({ json: { items: [item], groups: [], categories: [], defaultMargin: 10, defaultRounding: 10, pendingCount: 0, total: 1, page: 1, pageSize: 50, lastBatch: null, restored: false } });
  });
  await page.route("**/api/pricing-documents*", route => {
    if (route.request().method() !== "GET") return route.abort();
    const action = new URL(route.request().url()).searchParams.get("action");
    const result = action === "list" ? { items: [], total: 0 }
      : action === "profile" ? { revision: 0, content: { companyName: "합성", contact: "", footer: "" } } : [];
    return route.fulfill({ json: { result, manager: true } });
  });
  await page.goto("/dashboard?tab=today");
  await page.getByRole("link", { name: "판매가 정하기" }).click();
  await expect(page).toHaveURL(/\/revenue\/pricing\/catalog\?view=prices$/, { timeout: 60_000 });
  await page.getByRole("button", { name: /판매가 0 상품만/ }).click();
  const input = page.getByLabel("합성품목 판매가", { exact: true });
  await input.fill("1120");
  await input.blur();
  await page.getByRole("dialog").getByRole("button", { name: "고정", exact: true }).click();
  await expect.poll(() => writes).toEqual([{ action: "direct", productId: id, price: 1120 }]);
  await page.reload();
  await expect(input).toHaveValue(/^1,?120$/);
  await page.goto("/dashboard?tab=today");
  await expect(page.getByRole("link", { name: "판매가 정하기" })).toHaveCount(0);
  await page.getByRole("link", { name: "단가표 작성하기" }).click();
  expect(reads).toContain(0);
  expect(reads.at(-1)).toBe(1120);
  await expect(page).toHaveURL(/\/revenue\/pricing\/documents$/, { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "상품으로 첫 단가표 만들기" })).toBeVisible();
});
