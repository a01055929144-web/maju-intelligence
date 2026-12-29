import { expect, test } from "@playwright/test";
import { lineFromCatalog, type DocumentContent } from "../../domains/pricing/document";

// 12/27 대표 "초안을 왜 저장해야 해?": 저장 안 된 변경이 있으면 [저장하고 버전 확정] 한 번 → 저장 → 그 저장본(revision)으로 확정.
for (const width of [1440, 390]) test(`저장하고 버전 확정 한 번 (${width}px)`, async ({ page }) => {
  const id = "10000000-0000-4000-8000-0000000000a1";
  const product = { id: "20000000-0000-4000-8000-0000000000a1", name: "합성 우유", displayName: "합성 우유", brand: "", spec: "1L", unit: "EA", price: 2000, taxType: "exempt" as const };
  let revision = 5;
  let content: DocumentContent = { kind: "sheet", title: "합성 저장확정 문서", companyName: "합성 회사", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true, lines: [lineFromCatalog(product)] };
  const calls: Array<{ action: string; expected?: number }> = [];
  const draft = () => ({ id, revision, content, updatedAt: "2026-12-27T00:00:00Z", recalculation: { publishedAt: null, needsRecalculation: false, changedProductCount: 0 } });
  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/pricing-documents*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/catalog-index")) return route.fulfill({ json: { items: [product] } });
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
    const action = body.action || url.searchParams.get("action") || "list";
    let result: unknown = [];
    if (action === "list") result = { items: [draft()], total: 1 };
    if (action === "profile") result = { revision: 0, content: { companyName: "합성 회사", contact: "", footer: "" } };
    if (action === "catalog") result = { items: [product], total: 1 };
    if (action === "versions") result = calls.some((call) => call.action === "publish") ? [{ id: "40000000-0000-4000-8000-0000000000a1", documentId: id, version: 1, revision: 6, content, publishedAt: "2026-12-27T00:00:00Z", unavailablePromotions: [] }] : [];
    if (action === "save") { calls.push({ action, expected: body.expected }); content = body.content; revision = 6; result = draft(); }
    if (action === "publish") { calls.push({ action, expected: body.expected }); result = { id: "40000000-0000-4000-8000-0000000000a1", documentId: id, version: 1, revision: 6, content, publishedAt: "2026-12-27T00:00:00Z", unavailablePromotions: [] }; }
    return route.fulfill({ json: { result, manager: true } });
  });
  await page.goto("/revenue/pricing/documents");
  await page.getByRole("button", { name: "합성 저장확정 문서", exact: true }).click();
  await page.getByRole("textbox", { name: "문서 제목", exact: true }).first().fill("합성 저장확정 문서 수정");
  await page.getByRole("button", { name: "저장하고 버전 확정", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /버전 1을 확정했습니다/ })).toBeVisible();
  expect(calls).toEqual([{ action: "save", expected: 5 }, { action: "publish", expected: 6 }]);
  await expect(page.getByRole("button", { name: "판매가 버전 확정", exact: true })).toBeVisible();
});

for (const width of [1440, 390]) test(`첫 상품 단가표 초안부터 발행본 재조회 (${width}px)`, async ({ page }) => {
  let id: string;
  const product = { id: "20000000-0000-4000-8000-0000000000a1", name: "합성 우유", displayName: "합성 우유", active: true, brand: "", spec: "1L", unit: "EA", price: 2000, taxType: "exempt" as const };
  let revision = 0;
  let published: { id: string; documentId: string; version: number; revision: number; content: DocumentContent; publishedAt: string; unavailablePromotions: never[] } | undefined;
  let versionReads = 0;
  let content: DocumentContent;
  const calls: Array<{ action: string; expected?: number }> = [];
  const draft = () => ({ id, revision, content, updatedAt: "2026-12-27T00:00:00Z", recalculation: { publishedAt: published?.publishedAt ?? null, needsRecalculation: false, changedProductCount: 0 } });
  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/price-sheets?*", route => route.fulfill({ json: { items: [product], pageSize: 50, total: 1 } }));
  await page.route("**/api/pricing-documents*", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith("/catalog-index")) return route.fulfill({ json: { items: [product] } });
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
    const action = body.action || url.searchParams.get("action") || "list";
    let result: unknown = [];
    if (action === "list") result = { items: revision ? [draft()] : [], total: revision };
    if (action === "profile") result = { revision: 0, content: { companyName: "합성 회사", contact: "", footer: "" } };
    if (action === "catalog") result = { items: [product], total: 1 };
    if (action === "versions") {
      if (published) versionReads++;
      result = published ? [published] : [];
    }
    if (action === "save") {
      expect(body.expected).toBe(0);
      expect(body.content.lines.map((line: { productId: string }) => line.productId)).toEqual([product.id]);
      expect(body.id).toEqual(expect.any(String));
      id = body.id;
      content = body.content;
      revision++;
      calls.push({ action, expected: body.expected });
      result = draft();
    }
    if (action === "publish") {
      expect(body).toMatchObject({ id, expected: 1 });
      calls.push({ action, expected: body.expected });
      published = { id: crypto.randomUUID(), documentId: id, version: 1, revision, content: structuredClone(content),
        publishedAt: new Date().toISOString(), unavailablePromotions: [] };
      result = published;
    }
    return route.fulfill({ json: { result, manager: true } });
  });
  await page.goto("/revenue/pricing/documents");
  await page.getByRole("button", { name: "상품으로 첫 단가표 만들기" }).click();
  const picker = page.getByRole("dialog", { name: "단가표에 담을 상품 선택" });
  await expect(picker.getByRole("status")).toContainText("담을 상품 1개");
  await picker.getByRole("button", { name: "초안 작성 시작" }).click();
  const title = page.getByRole("textbox", { name: "문서 제목", exact: true }).first();
  await expect(title).toHaveValue("단가표");
  await title.fill("합성 첫 발행");
  await page.getByRole("button", { name: "저장하고 버전 확정", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: /버전 1을 확정했습니다/ })).toBeVisible();
  expect(published?.content.lines).toMatchObject([{ productId: product.id, price: product.price }]);
  const before = versionReads;
  await page.reload();
  await page.getByRole("button", { name: "합성 첫 발행", exact: true }).click();
  await expect.poll(() => versionReads).toBeGreaterThan(before);
  await expect(page.getByRole("group", { name: /^최신 버전 1/ })).toBeVisible();
  await expect(title).toHaveValue("합성 첫 발행");
  expect(calls).toEqual([{ action: "save", expected: 0 }, { action: "publish", expected: 1 }]);
});
