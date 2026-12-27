import { expect, test } from "@playwright/test";
import { publicDocumentOutput } from "../../domains/pricing/document-share";
import { lineFromCatalog, type DocumentContent } from "../../domains/pricing/document";

// 12/27 CC-F1: QR로 연 공개 단가표에서 사장님이 [번호 남기고 연락 받기] → 매장 이름·휴대폰·편한 시간 → CX-F2 API.
// 합성 응답만 쓴다(실제 번호·운영 저장 없음).
const companyCode = `co-${"a".repeat(32)}`;
const sourceCode = "00000000-0000-4000-8000-0000000000aa";
const content: DocumentContent = { kind: "sheet", title: "합성 연락 단가표", companyName: "합성 유통", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
  display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: false },
  lines: [lineFromCatalog({ id: "00000000-0000-4000-8000-0000000000b1", name: "합성 양파", displayName: "합성 양파", brand: "", spec: "10kg", unit: "망", price: 12000, taxType: "exempt" })] };
const document = publicDocumentOutput({ id: "synthetic-version", documentId: "synthetic-document", version: 1, revision: 1, publishedAt: "2099-01-01T00:00:00Z", content, unavailablePromotions: [] });

for (const width of [390, 1440]) test(`공개 단가표 연락 받기: 동의 후 매장·번호·편한 시간이 넘어가고 접수 안내가 보인다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.route("**/api/pricing-documents/public", (route) => route.fulfill({ json: { document, expiresAt: "2099-12-31T00:00:00Z",
    inquiry: { status: "not_configured" }, orderEntry: { available: false }, storeInquiry: { companyCode } } }));
  const posts: Array<Record<string, unknown>> = [];
  await page.route("**/api/public/store-inquiries", async (route) => {
    posts.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({ status: 201, json: { ok: true } });
  });
  await page.goto(`/pricing-document?sourceCode=${sourceCode}#synthetic-inquiry-token`);
  await page.getByRole("button", { name: "번호 남기고 연락 받기" }).click();
  const sheet = page.getByRole("dialog", { name: "연락 받기" });
  await sheet.getByRole("textbox", { name: "매장 이름" }).fill("합성 식당");
  await sheet.getByRole("textbox", { name: "휴대폰 번호" }).fill("010-0000-0000");
  await sheet.getByRole("button", { name: "브레이크" }).click();
  await sheet.getByRole("button", { name: "연락 받기", exact: true }).click();
  await expect(sheet.getByRole("alert")).toContainText("동의해 주세요");
  expect(posts).toHaveLength(0);
  await sheet.getByRole("checkbox").check();
  await sheet.getByRole("button", { name: "연락 받기", exact: true }).click();
  await expect(page.getByText("연락 요청을 받았습니다. 담당자가 곧 연락드립니다.")).toBeVisible();
  expect(posts[0]).toEqual({ companyCode, consent: true, phone: "01000000000", preferredTime: "break", sourceCode, storeName: "합성 식당" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("공개 단가표 연락 받기: 회사가 켜지 않았으면 버튼이 없다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route("**/api/pricing-documents/public", (route) => route.fulfill({ json: { document, expiresAt: "2099-12-31T00:00:00Z", inquiry: { status: "not_configured" }, orderEntry: { available: false } } }));
  await page.goto("/pricing-document#synthetic-inquiry-token");
  await expect(page.getByText("합성 양파", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "번호 남기고 연락 받기" })).toHaveCount(0);
});
