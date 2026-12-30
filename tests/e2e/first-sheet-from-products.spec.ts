import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) test(`상품으로 첫 단가표를 작성만 한다 ${width}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 960 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const products = ["합성 가", "합성 나", "합성 다"].map((name, index) => ({
    id: crypto.randomUUID(), name, active: index !== 2, price: index === 1 ? 0 : 1200,
    displayName: name, brand: "", spec: "", unit: "EA", taxType: "exempt",
  }));
  let writes = 0;
  await page.route("**/api/price-sheets?*", route => route.fulfill({ json: { items: products, pageSize: 50, total: products.length } }));
  await page.route("**/api/pricing-documents*", async route => {
    const request = route.request();
    if (request.method() !== "GET") { writes++; return route.abort(); }
    const params = new URL(request.url()).searchParams;
    const action = params.get("action");
    const ids = params.get("productIds")?.split(",");
    if (action === "catalog" && ids) expect(ids).toEqual([products[0].id]);
    const result = action === "list" ? { items: [], total: 0 }
      : action === "profile" ? { revision: 0, content: { companyName: "합성", contact: "", footer: "" } }
      : action === "catalog" ? { items: products.slice(0, 1), total: 1 } : [];
    await route.fulfill({ json: { result, manager: true } });
  });
  await page.goto("/revenue/pricing/documents");
  await page.getByRole("button", { name: "상품으로 첫 단가표 만들기" }).click();
  const dialog = page.getByRole("dialog", { name: "단가표에 담을 상품 선택" });
  await expect(dialog.getByLabel(/판매중/)).toBeChecked();
  await expect(dialog.getByLabel("숨김 1개 (확인만)")).not.toBeChecked();
  await expect(dialog.getByRole("link", { name: "판매가 정하기" })).toHaveCount(0);
  await dialog.getByText("판매가 없는 상품 확인").click();
  await expect(dialog.getByText("합성 나 · 판매가 없음")).toBeVisible();
  await dialog.getByLabel("숨김 1개 (확인만)").check();
  await expect(dialog.getByText(/숨김 상품은 초안에 담기지 않습니다/)).toBeVisible();
  await dialog.getByLabel(/판매중/).uncheck();
  await expect(dialog.getByText("합성 다 · 숨김")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "초안 작성 시작" })).toBeDisabled();
  await dialog.getByLabel(/판매중/).check();
  await expect(dialog.getByRole("status")).toContainText("담을 상품 1개");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(3);
  await page.screenshot({ path: info.outputPath(`first-sheet-${width}.png`) });
  await dialog.getByRole("button", { name: "초안 작성 시작" }).click();
  await expect(page.getByRole("textbox", { name: "문서 제목", exact: true }).first()).toHaveValue("단가표");
  expect(writes).toBe(0);
  products[0].price = 0;
  await page.reload();
  await page.getByRole("button", { name: "상품으로 첫 단가표 만들기" }).click();
  await expect(dialog.getByRole("status")).toContainText("담을 상품 0개 · 판매가 없음 2개");
  await expect(dialog.getByText(/판매중인 상품의 판매가가 모두 0원입니다/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "초안 작성 시작" })).toBeDisabled();
  await expect(dialog.getByRole("link", { name: "판매가 정하기" })).toHaveAttribute("href", /^\/revenue\/pricing\/catalog\?companyId=[^&]+&view=prices$/);
  expect(writes).toBe(0);

  products.forEach(product => { product.active = false; });
  await page.reload();
  await page.getByRole("button", { name: "상품으로 첫 단가표 만들기" }).click();
  await expect(dialog.getByText(/모든 상품이 숨김 상태입니다/)).toBeVisible();
  await expect(dialog.getByText(/매입가를 먼저 올리면 판매중으로 바뀝니다/)).toBeVisible();
  await expect(dialog.getByRole("link", { name: "매입가 올리기" })).toHaveAttribute("href", /^\/revenue\/pricing\?companyId=.+/);
  await expect(dialog.getByRole("link", { name: "상품관리로 이동" })).toHaveAttribute("href", /^\/revenue\/products\?companyId=.+/);
  await expect(dialog.getByRole("button", { name: "초안 작성 시작" })).toBeDisabled();
  expect(writes).toBe(0);
});
