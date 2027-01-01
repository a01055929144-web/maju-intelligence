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
  const referrals: Record<string, unknown>[] = [];
  await page.route("**/api/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === "/api/public/partner-referrals" && req.method() === "POST") {
      referrals.push(req.postDataJSON());
      return route.fulfill({ status: 202, json: { ok: true } });
    }
    if (path !== "/api/pricing-documents/public") {
      if (req.method() !== "GET") writes.push(path);
      return route.abort();
    }
    const token = req.postDataJSON().token;
    return route.fulfill({ json: { document, expiresAt: "2099-12-31T00:00:00Z", storeInquiry: { companyCode },
      ...(token === "fixture-on" ? { partnerCode: companyCode, partnerMenu: [{ region: "서울특별시 중구", categories: ["meat", "ads"], options: [
        { category: "meat", membershipId: "00000000-0000-4000-8000-0000000000c1", partner: "합성 축산" },
        { category: "ads", membershipId: "00000000-0000-4000-8000-0000000000c2", partner: "합성 광고" }] }] } : {}) } });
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
  await expect(menu.getByRole("listitem")).toHaveCount(0);
  await menu.getByRole("combobox").selectOption({ label: "서울특별시 중구" });
  await expect(menu.getByRole("listitem")).toHaveCount(2);
  await expect(menu.getByText("축산 · 합성 축산")).toBeVisible();
  await expect(menu.getByText("광고 · 합성 광고")).toBeVisible();
  const meat = menu.getByRole("listitem").filter({ hasText: "합성 축산" });
  await meat.getByRole("button", { name: "상담 요청" }).click();
  await meat.getByLabel("매장 이름").fill("합성 매장");
  await meat.getByLabel("휴대폰 번호").fill("01000000000");
  await meat.getByRole("button", { name: "동의하고 상담 요청" }).click();
  await expect(meat.getByRole("status")).toContainText("동의해 주세요");
  expect(referrals).toEqual([]);
  await meat.getByRole("checkbox").check();
  await meat.getByRole("button", { name: "동의하고 상담 요청" }).click();
  await expect(meat.getByRole("status")).toContainText("합성 축산에 전달했습니다");
  expect(referrals).toHaveLength(1);
  expect(referrals[0]).toMatchObject({ companyCode, membershipId: "00000000-0000-4000-8000-0000000000c1", region: "서울특별시 중구",
    storeName: "합성 매장", consent: true, consentPolicyVersion: "partner-v1" });
  expect(referrals[0]).not.toHaveProperty("targetCompanyId");
  expect(await page.evaluate(() => window.document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  expect(writes).toEqual([]);
});
