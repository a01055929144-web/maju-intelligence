import { selectReviewPrices } from "./pricing-review-fixture";
import { expect, test } from "@playwright/test";
import { lineFromCatalog, type DocumentContent } from "../../domains/pricing/document";

for (const width of [1440, 390]) test(`단가표 점검에서 4가지 문제를 고친 뒤 저장하고 확정 (${width}px)`, async ({ page }) => {
  const id = "10000000-0000-4000-8000-0000000000a1";
  let revision = 5;
  let content: DocumentContent = { kind: "sheet", title: "합성 저장확정 문서", companyName: "합성 회사", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true, lines: [] };
  const products = ["판매가 없음", "마진 미달", "품절", "과세 확인", "정상"].map((name, index) => ({
    brand: "", spec: "1L", unit: "EA", taxType: "exempt" as const, id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    name, displayName: "합성 " + name, price: [0, 1100, 1400, 1600, 2000][index]
  }));
  content.lines = products.map((p, i) => ({ ...lineFromCatalog(p), taxType: i === 3 ? "unknown" : "exempt" }));
  let rejectSave = true;
  const calls: Array<{ action: string; expected?: number }> = [];
  const draft = () => ({ id, revision, content, updatedAt: "2026-12-27T00:00:00Z", recalculation: { publishedAt: null, needsRecalculation: false, changedProductCount: 0 } });
  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/pricing-documents*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/catalog-index")) return route.fulfill({ json: { items: products } });
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
    const action = body.action || url.searchParams.get("action") || "list";
    let result: unknown = [];
    if (action === "list") result = { items: [draft()], total: 1 };
    if (action === "profile") result = { revision: 0, content: { companyName: "합성 회사", contact: "", footer: "" } };
    if (action === "catalog") result = { items: products, total: products.length };
    if (action === "versions") result = calls.some((call) => call.action === "publish") ? [{ id: "40000000-0000-4000-8000-0000000000a1", documentId: id, version: 1, revision: 6, content, publishedAt: "2026-12-27T00:00:00Z", unavailablePromotions: [] }] : [];
    if (action === "save" && rejectSave) {
      rejectSave = false;
      return route.fulfill({ status: 409, json: { message: "합성 저장 실패" } });
    }
    if (action === "save") { calls.push({ action, expected: body.expected }); content = body.content; revision = 6; result = draft(); }
    if (action === "publish") { calls.push({ action, expected: body.expected }); result = { id: "40000000-0000-4000-8000-0000000000a1", documentId: id, version: 1, revision: 6, content, publishedAt: "2026-12-27T00:00:00Z", unavailablePromotions: [] }; }
    return route.fulfill({ json: { result, manager: true } });
  });
  await page.goto("/revenue/pricing/documents");
  await page.getByRole("button", { name: "합성 저장확정 문서", exact: true }).click();
  await selectReviewPrices(page, products, [products[2].id], 1000, 20);
  await page.getByRole("button", { name: "판매가 버전 확정", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "단가표 발행 전 점검" });
  const publish = dialog.getByRole("button", { name: "점검 후 버전 확정" });
  for (const reason of ["판매가 0원 1개", "마진 기준 미달 1개", "품절 1개", "과세 미확정 1개"]) await expect(dialog).toContainText(reason);
  await expect(publish).toBeDisabled();
  await expect(dialog).not.toContainText("합성 정상");
  expect(calls).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  const apply = dialog.getByRole("button", { name: "기준가 1,200원 적용" });
  await apply.first().click();
  await apply.first().click();
  await dialog.getByRole("button", { name: "발행 제외" }).nth(2).click();
  await dialog.getByRole("combobox", { name: /합성 과세 확인/ }).selectOption("taxable");
  await publish.click();
  await expect(dialog.getByRole("alert")).toContainText("합성 저장 실패");
  expect(calls).toEqual([]);
  await publish.click();
  await expect(dialog).toHaveCount(0);
  expect(calls).toEqual([{ action: "save", expected: 5 }, { action: "publish", expected: 6 }]);
  expect(content.lines.map(line => line.price)).toEqual([1200, 1200, 1400, 1600, 2000]);
  expect(content.lines[2].visible).toBe(false);
  expect(content.lines[3].taxType).toBe("taxable");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});
