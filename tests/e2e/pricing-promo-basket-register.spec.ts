import { expect, test } from "@playwright/test";

// CC-34-2: ?add=1 로 전체 작업 화면을 열고 상품 3개를 담아 등록한 뒤 기존 행사도 같은 화면에서 수정한다.
const products = [1, 2, 3].map((n) => ({ id: `20000000-0000-4000-8000-00000000000${n}`, code: `P${n}`, name: `합성 담기 상품 ${n}`, displayName: `합성 담기 상품 ${n}`, spec: "1kg", unit: "박스", category: "합성" }));
const catalog = products.map((p) => ({ ...p, brand: "", price: 10000, cost: 8000, taxType: "exempt" as const }));
const existing = { id: "30000000-0000-4000-8000-000000000001", productId: products[0].id, name: "합성 기존 행사", displayName: "합성 기존 행사", startsOn: "2026-01-01", endsOn: "2099-12-31", cost: 8000, regularCost: 8000, margin: 25, price: 9000, stock: 30, perStoreLimit: 5, allowSheet: true, badge: "행사", revision: 2, taxType: "exempt" };

for (const width of [1440, 1920, 390]) test(`promotion workspace: pick 3 products, register, and return to list at ${width}px`, async ({ page }, info) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let saved = 0;
  await page.route("**/api/pricing-documents/catalog-index*", (route) => route.fulfill({ json: { items: products } }));
  await page.route("**/api/pricing-documents*", async (route) => {
    const action = new URL(route.request().url()).searchParams.get("action") || "list";
    if (route.request().method() === "POST" && action === "save-promotion") saved += 1;
    let result: unknown = [];
    if (action === "catalog") result = { items: catalog, total: 3 };
    if (action === "promotions") result = [existing];
    if (action === "profile") result = { revision: 0, content: { companyName: "합성", contact: "", footer: "" } };
    return route.fulfill({ json: { result, manager: true } });
  });
  await page.goto("/revenue/pricing/promotions?add=1");
  const workspace = page.getByRole("region", { name: /상품 담기/ });
  await expect(workspace).toBeVisible();
  await expect(workspace.getByRole("button", { name: "목록으로" })).toBeVisible();
  for (const p of products) await workspace.getByRole("checkbox", { name: `${p.displayName} 선택` }).check();
  await workspace.getByRole("button", { name: "선택 3개 담기" }).click();
  await expect(workspace.getByRole("button", { name: /3개 행사 등록/ })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  await page.screenshot({ path: info.outputPath(`cc34-full-page-${width}.png`), fullPage: true });
  await workspace.getByRole("button", { name: /3개 행사 등록/ }).click();
  await expect.poll(() => saved).toBe(3);
  await expect(workspace).toHaveCount(0);
  await expect(page.getByText("행사 3개를 등록했습니다.")).toBeVisible();
  await page.getByRole("button", { name: "수정", exact: true }).click();
  const editor = page.getByRole("region", { name: "행사 수정" });
  await expect(editor.getByLabel("노출 이름")).toHaveValue("합성 기존 행사");
  await expect(editor.getByRole("button", { name: "목록으로" })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "행사 수정" })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  await editor.getByRole("button", { name: "목록으로" }).click();
  await expect(page.getByText("합성 기존 행사", { exact: true })).toBeVisible();
});
