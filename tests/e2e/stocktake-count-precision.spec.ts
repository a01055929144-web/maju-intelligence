import { expect, test } from "@playwright/test";

test("실사 소수 넷째 자리 입력은 게시 요청 전에 안내한다", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();

  const product = { id: "fixture-item", code: "FIXTURE", name: "합성 상품", onHand: 17, baseUnit: "EA" };
  await page.route("**/api/inventory?**", (route) => {
    const mode = new URL(route.request().url()).searchParams.get("mode");
    if (mode === "stocktake-products") return route.fulfill({ json: { products: [product] } });
    if (mode === "conversions") return route.fulfill({ json: { products: [], conversions: [] } });
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  const posts: number[] = [];
  await page.route("**/api/inventory", (route) => {
    posts.push(route.request().postDataJSON().lines[0].countedQuantity);
    return route.fulfill({ json: { stocktake: { status: "posted" } } });
  });
  await page.goto("/operations/inventory");
  await page.getByRole("button", { name: "재고 실사", exact: true }).click();
  const count = page.getByPlaceholder("실사 수량");
  await page.getByPlaceholder("실사 사유 (필수)").fill("합성 실사");
  await count.fill("17.0014");
  await page.getByRole("button", { name: "실사 게시", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "실사 수량" })).toContainText("소수 셋째 자리");
  expect(posts).toEqual([]);

  await count.fill("17.001");
  await page.getByRole("button", { name: "실사 게시", exact: true }).click();
  await page.getByRole("button", { name: "게시", exact: true }).click();
  await expect(page.getByText("재고 실사를 게시했습니다.")).toBeVisible();
  expect(posts).toEqual([17.001]);
});
