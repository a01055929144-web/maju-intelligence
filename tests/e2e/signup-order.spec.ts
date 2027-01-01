import { expect, test } from "@playwright/test";

import { store, egg } from "./signup-catalog";

// Post-Kakao session. The API fixture supplies the DB decision, never a client policy.
for (const width of [390, 1440]) {
  for (const [scenario, visible] of [["ON", true], ["OFF", false], ["타회사", false], ["가격 차단", false]] as const) {
    test("가입 직후 전체 상품 " + scenario + " " + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const submissions: unknown[] = [];
      await page.route("**/api/storefront/**", route => route.fulfill({ json: {} }));
      await page.route("**/api/storefront", route => {
        const body = route.request().postDataJSON();
        if (route.request().method() === "PUT") {
          submissions.push(body.lines);
          return route.fulfill({ json: { result: { id: "synthetic-order" } } });
        }
        return route.fulfill({ json: {
          store: { ...store, canOrder: visible }, catalogPriceVisible: visible,
          orders: [], preferences: [], historyPage: 1, historyHasMore: false,
        } });
      });
      await page.route("**/api/storefront/catalog", route => route.fulfill({ json: {
        lines: visible ? [
          egg(7150, false),
          { ...egg(7150, false), productId: "fish", name: "합성 왕란시세", isMarket: true, price: null },
        ] : [], page: 1, hasMore: false, marketPriceNotice: "",
      } }));
      await page.goto("/store?view=order#synthetic-catalog-token");

      await page.getByRole("button", { name: "전체 상품", exact: true }).click();
      await page.getByLabel("상품 검색").first().fill("왕란");
      const submit = page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).last();
      if (!visible) {
        await expect(page.getByText(/이 매장은 상품 단가/)).toBeVisible();
        await expect(page.getByText("7,150원")).toHaveCount(0);
        await expect(submit).toBeDisabled();
        expect(submissions).toHaveLength(0);
        return;
      }
      await expect(page.getByText("합성 왕란", { exact: true }).first()).toBeVisible();
      const add = page.getByRole("button", { name: "합성 왕란 수량 늘리기" }).first();
      await expect(page.getByText("7,150원").first()).toBeVisible();
      if (width === 390) await add.click();
      else await page.getByRole("textbox", { name: "합성 왕란 수량", exact: true }).fill("1");
      await expect(page.getByText(width === 390 ? "시세 · 가격 미정" : "시가", { exact: true }).first()).toBeVisible();
      await submit.click();
      await expect.poll(() => submissions).toEqual([[expect.objectContaining({ productId: "egg", quantity: 1 })]]);
      await expect(page.getByText(/주문을 받았습니다/).first()).toBeVisible();
    });
  }
}
