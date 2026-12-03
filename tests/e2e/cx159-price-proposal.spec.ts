import { expect, test } from "@playwright/test";
import { lineFromCatalog, type DocumentContent } from "../../domains/pricing/document";

for (const width of [1440, 390]) test(`CX-159 proposal stays customer-only and saves a draft at ${width}px`, async ({ page }) => {
  const id = "10000000-0000-4000-8000-000000000001";
  const product = { id: "20000000-0000-4000-8000-000000000001", name: "합성 양파", displayName: "합성 양파", brand: "", spec: "15kg", unit: "망", price: 1_300, cost: 1_000, taxType: "exempt" as const };
  let revision = 1;
  let published = false;
  let content: DocumentContent = { kind: "sheet", title: "CX-159 합성 단가표", companyName: "합성 회사", contact: "", recipient: "", footer: "", validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true, lines: [lineFromCatalog(product)] };
  const draft = () => ({ id, revision, content, updatedAt: "2026-11-30T00:00:00Z", recalculation: { publishedAt: null, needsRecalculation: false, changedProductCount: 0 } });

  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/pricing-documents*", async route => {
    const url = new URL(route.request().url());
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
    const action = body.action || url.searchParams.get("action") || "list";
    let result: unknown = [];
    if (action === "list") result = { items: [draft()], total: 1 };
    if (action === "profile") result = { revision: 0, content: { companyName: "합성 회사", contact: "", footer: "" } };
    if (action === "versions") result = [];
    if (action === "catalog") result = { items: [product], total: 1 };
    if (action === "save") {
      expect(body.content.lines[0].price).toBe(1_200);
      content = body.content; revision += 1; result = draft();
    }
    if (action === "publish") published = true;
    return route.fulfill({ json: { result, manager: true } });
  });

  await page.goto("/revenue/pricing/documents");
  await page.getByRole("button", { name: content.title, exact: true }).click();
  if (width === 390) {
    await page.getByRole("button", { name: "더보기", exact: true }).click();
    await page.getByRole("menuitem", { name: "표로 보기", exact: true }).click();
  } else {
    await page.getByRole("tab", { name: "표", exact: true }).click();
  }

  const proposal = page.getByRole("region", { name: "매입가 기반 단가 제안" });
  await expect(proposal).toContainText("계산만으로 단가표가 바뀌거나 발행되지 않습니다.");
  await proposal.getByRole("spinbutton", { name: "목표 마진(매입가 대비)", exact: true }).fill("20");
  await proposal.getByRole("button", { name: "제안가 계산", exact: true }).click();
  await expect(proposal).toContainText("1,000원");
  await expect(proposal).toContainText("1,300원");
  await expect(proposal).toContainText("1,200원");
  expect(published).toBe(false);

  await proposal.getByRole("button", { name: "단가표에 반영 (초안 저장)", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "제안가를 단가표 초안에 저장했습니다" })).toBeVisible();
  expect(revision).toBe(2);
  expect(published).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});
