import { expect, test } from "@playwright/test";
import { lineFromCatalog, type DocumentContent, type Promotion } from "../../domains/pricing/document";

const documentId = "10000000-0000-4000-8000-000000000001";
const existing = { id: "20000000-0000-4000-8000-000000000001", name: "기존 초안 품목", displayName: "기존 초안 품목", brand: "", spec: "1kg", unit: "박스", price: 12000, cost: 9000, taxType: "exempt" as const };
const promoted = { ...existing, id: "20000000-0000-4000-8000-000000000002", name: "합성 새 행사", displayName: "합성 새 행사" };
const content: DocumentContent = { kind: "sheet", title: "초안 유지 문서", companyName: "합성", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true, lines: [lineFromCatalog(existing)] };

for (const width of [1440, 390]) test(`registering a promotion keeps the current document draft at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let saved: Promotion | null = null;
  await page.route("**/api/pricing-documents/catalog-index*", route => route.fulfill({ json: { items: [promoted] } }));
  await page.route("**/api/pricing-documents*", async route => {
    const url = new URL(route.request().url());
    const action = url.searchParams.get("action") || "list";
    if (route.request().method() === "POST" && action === "save-promotion") {
      const body = route.request().postDataJSON() as { id: string; content: Omit<Promotion, "id" | "revision" | "price"> & { margin: number } };
      saved = { ...body.content, id: body.id, revision: 1, price: 11250 };
    }
    let result: unknown = [];
    if (action === "list") result = { items: [{ id: documentId, revision: 1, content, updatedAt: "2026-12-04T00:00:00Z", recalculation: { publishedAt: null, needsRecalculation: false, changedProductCount: 0 } }], total: 1 };
    if (action === "profile") result = { revision: 0, content: { companyName: "합성", contact: "", footer: "" } };
    if (action === "promotions") result = saved ? [saved] : [];
    if (action === "catalog") result = { items: [existing, promoted], total: 2 };
    return route.fulfill({ json: { result, manager: true } });
  });

  await page.goto("/revenue/pricing/documents");
  await page.getByRole("button", { name: "초안 유지 문서", exact: true }).click();
  await page.getByRole("tab", { name: /행사/ }).click();
  await page.getByRole("button", { name: "+ 행사 상품 등록" }).click();
  const basket = page.getByRole("region", { name: /상품 담기/ });
  await basket.getByRole("checkbox", { name: "합성 새 행사 선택" }).check();
  await basket.getByRole("button", { name: "선택 1개 담기" }).click();
  await basket.getByRole("button", { name: /1개 행사 등록/ }).click();

  await expect(page.getByRole("dialog", { name: /행사 상품 등록/ })).toHaveCount(0);
  await expect(page.getByText("기존 초안 품목", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("합성 새 행사", { exact: true }).first()).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
});
