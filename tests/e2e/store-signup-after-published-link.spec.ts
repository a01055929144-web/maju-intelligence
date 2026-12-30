import { registerFromSheet } from "./ops-05-steps";
import { expect, test } from "@playwright/test";
import { DEFAULT_DISPLAY, lineFromCatalog } from "../../domains/pricing/document";
import { publicDocumentOutput } from "../../domains/pricing/document-share";

for (const width of [390, 1440]) test(`발행 단가표에서 점주 인증·배송지 확인 후 주문 진입 ${width}`, async ({ page, baseURL }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw Error("격리 로컬 전용");
  await page.setViewportSize({ width, height: 900 });
  const published = publicDocumentOutput({
    id: crypto.randomUUID(), documentId: crypto.randomUUID(), version: 1, revision: 1,
    publishedAt: new Date().toISOString(), unavailablePromotions: [],
    content: { kind: "sheet", title: "합성 발행본", companyName: "합성 유통", contact: "", recipient: "", footer: "",
      validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
      display: { ...DEFAULT_DISPLAY, info: [] },
      lines: [lineFromCatalog({ id: crypto.randomUUID(), name: "합성 품목", displayName: "합성 품목", brand: "", spec: "합성", unit: "EA", price: 100, taxType: "exempt" })] }
  });
  await registerFromSheet(page, baseURL, info, published);
});
