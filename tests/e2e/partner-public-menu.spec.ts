import { expect, test } from "@playwright/test";
import { publicDocumentOutput } from "../../domains/pricing/document-share";
import { lineFromCatalog, type DocumentContent } from "../../domains/pricing/document";

const companyCode = `co-${"a".repeat(32)}`;
const content: DocumentContent = { kind: "sheet", title: "합성 연락 단가표", companyName: "합성 유통", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
  display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: false },
  lines: [lineFromCatalog({ id: "00000000-0000-4000-8000-0000000000b1", name: "합성 양파", displayName: "합성 양파", brand: "", spec: "10kg", unit: "망", price: 12000, taxType: "exempt" })] };
const document = publicDocumentOutput({ id: "synthetic-version", documentId: "synthetic-document", version: 1, revision: 1, publishedAt: "2099-01-01T00:00:00Z", content, unavailablePromotions: [] });
for (const width of [390, 1024, 1440]) test(`QR 발급사 단가표 다음에 지역 확인 후에만 제휴 분야 표시 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const writes: string[] = [];
  await page.route("**/api/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path !== "/api/pricing-documents/public") {
      if (req.method() !== "GET") writes.push(path);
      return route.abort();
    }
    const token = req.postDataJSON().token;
    return route.fulfill({ json: { document, expiresAt: "2099-12-31T00:00:00Z", storeInquiry: { companyCode },
      ...(token === "fixture-on" ? { partnerMenu: [{ region: "서울특별시 중구", categories: ["meat", "ads"] }] } : {}) } });
  });
  const menu = page.getByRole("region", { name: "지역 제휴 혜택" });
  const product = page.getByText("합성 양파", { exact: true }).filter({ visible: true }).first();
  for (const mode of ["off", "missing", "on"]) {
    await page.goto("/pricing-document?case=" + mode + "#" + "fixture-" + mode);
    await product.waitFor();
    if (mode !== "on") {
      await expect(menu).toHaveCount(0);
    }
  }
  await expect(menu).toBeVisible();
  expect((await product.boundingBox())!.y).toBeLessThan((await menu.boundingBox())!.y);
  await expect(menu.getByRole("button", { name: "상담 요청" })).toBeVisible();
  await expect(menu.getByRole("listitem")).toHaveCount(0);
  await menu.getByRole("combobox").selectOption({ label: "서울특별시 중구" });
  await expect(menu.getByRole("listitem")).toHaveCount(2);
  await expect(menu.getByText("축산 혜택")).toBeVisible();
  await expect(menu.getByText("광고", { exact: true })).toBeVisible();
  await expect(menu.getByRole("button")).toHaveCount(0);
  expect(await page.evaluate(() => window.document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(writes).toEqual([]);
});
