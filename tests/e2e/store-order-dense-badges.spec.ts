import { expect, test } from "@playwright/test";

for (const width of [1440, 1920, 390]) test(`매장 주문 표 밀도와 확인된 배지 (${width}px)`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const line = {
    key: "synthetic-product:synthetic-promotion", productId: "synthetic-product", promotionId: "synthetic-promotion",
    name: "합성 긴 상품명 양파", category: "농산", brand: "", spec: "10kg", unit: "망",
    badge: "행사", documentKind: width === 1920 ? "sheet" : "quote", taxType: "exempt", unitPrice: 12000,
    priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null,
    recentDispatchPrice: null, recentDispatchDate: null,
  };
  const store = {
    source: "document", title: "합성 공개 문서", companyName: "합성 유통", customerName: "합성 매장",
    deliveryAddress: "합성 주소", version: 1, validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
    nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "",
    policy: { weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 },
    lines: [line],
  };
  await page.route("**/api/storefront", route => route.fulfill({ json: {
    store, orders: [], preferences: [], historyPage: 1, historyHasMore: false, quantityStepperEnabled: true,
  } }));
  await page.goto("/store?view=order#synthetic-dense-badges");
  await expect(page.getByText(line.name, { exact: true })).toBeVisible();
  if (width >= 768) {
    const table = page.locator(".common-data-table");
    await expect(table.getByRole("group", { name: "줄 높이" })).toHaveCount(0);
    await expect(table.getByText("행사", { exact: true })).toBeVisible();
    await expect(table.getByText(width === 1920 ? "단가표" : "견적서", { exact: true })).toBeVisible();
    const quantity = table.locator('td[data-col="quantity"]');
    const input = quantity.getByRole("textbox", { name: `${line.name} 수량` });
    await input.fill("1.001");
    await input.blur();
    await expect(input).toHaveValue("1.001");
    await input.fill("1.0001");
    await input.blur();
    await expect(input).toHaveValue("1.001");
    await expect(quantity.getByRole("alert")).toHaveText("수량은 소수 셋째 자리까지 입력해 주세요.");
    const minus = await quantity.getByRole("button", { name: "수량 줄이기" }).boundingBox();
    const plus = await quantity.getByRole("button", { name: "수량 늘리기" }).boundingBox();
    expect(Math.abs((minus!.y + minus!.height / 2) - (plus!.y + plus!.height / 2))).toBeLessThan(4);
    expect(await table.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
  } else {
    await expect(page.getByRole("button", { name: `${line.name} 수량 늘리기` })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  }
  await page.screenshot({ path: info.outputPath(`store-order-dense-badges-${width}.png`), fullPage: true });
});
