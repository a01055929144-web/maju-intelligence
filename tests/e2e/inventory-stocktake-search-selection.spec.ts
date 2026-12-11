import { expect, test } from "@playwright/test";

test("stocktake posts counts entered across product searches, including zero", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();

  const first = { id: "fixture-a", name: "합성 두부", baseUnit: "EA", onHand: 4 };
  const second = { id: "fixture-b", name: "합성 계란", baseUnit: "EA", onHand: 8 };
  await page.route("**/api/inventory**", (route) => {
    if (route.request().method() === "POST") return route.fulfill({ json: { stocktake: { id: "fixture-stocktake" } } });
    const query = new URL(route.request().url()).searchParams;
    if (query.get("mode") === "stocktake-products") {
      const item = query.get("search") === "계란" ? second : first;
      return route.fulfill({ json: { products: [item] } });
    }
    return route.fulfill({ json: { items: [], nextCursor: null, products: [], conversions: [] } });
  });

  await page.goto("/operations/inventory");
  await page.getByRole("button", { name: "재고 실사", exact: true }).click();
  await expect(page.getByText(first.name)).toBeVisible();
  await page.getByPlaceholder("실사 수량").fill("0");
  await page.getByPlaceholder("품목명·품목코드 검색").fill("계란");
  await expect(page.getByText(second.name)).toBeVisible();
  await expect(page.getByText(first.name)).toHaveCount(0);
  await page.getByPlaceholder("실사 수량").fill("7");
  await page.getByPlaceholder("실사 사유 (필수)").fill("합성 실사");
  await page.getByRole("button", { name: "실사 게시", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "재고 실사 게시" });
  await expect(dialog).toContainText("상품 2개의 실사");
  const submission = page.waitForRequest((request) => request.method() === "POST"
    && new URL(request.url()).pathname === "/api/inventory");
  await dialog.getByRole("button", { name: "게시", exact: true }).click();
  expect((await submission).postDataJSON()).toMatchObject({
    action: "stocktake",
    lines: [{ productId: first.id, countedQuantity: 0 }, { productId: second.id, countedQuantity: 7 }],
  });
});
