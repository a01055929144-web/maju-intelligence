import { expect, test } from "@playwright/test";
import * as XLSX from "xlsx";
import { planErpMaster, type ErpMasterRow } from "../../domains/product/erp-master";

const headers = [["과세구분", "과세", "면세"], ["과세여부", "Y", "N"], ["면세여부", "N", "Y"]];
const onlyA = crypto.randomUUID();
const onlyB = crypto.randomUUID();

for (const width of [390, 1440]) {
  test(`품목 마스터 과세 열과 숨김 상품 확인 ${width}`, async ({ page, baseURL }) => {
    test.setTimeout(420_000);
    if (!baseURL || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseURL).hostname)) {
      throw new Error("격리된 레이아웃 앱이 필요합니다.");
    }
    await page.setViewportSize({ width, height: 900 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    const products = [
      { id: onlyA, name: "합성 유지", code: "T01", taxType: "exempt" as const, unit: "kg", hidden: false, sources: [] },
      { id: onlyB, name: "합성 공란", code: "T02", unit: "kg", hidden: false, sources: [] },
    ];
    let appliedTax: string | undefined;
    const hidden: { id: string; name: string; productCode: string; isActive: boolean; salesUnit: string; taxType?: string }[] = [];
    await page.route(/\/api\/product-catalog(?:\?.*)?$/, route => route.fulfill({ json: {
      items: [...products.map(p => ({ id: p.id, name: p.name, productCode: p.code, isActive: true, salesUnit: p.unit, taxType: p.id === onlyB ? appliedTax : p.taxType })), ...hidden],
    } }));
    const calls: (ErpMasterRow & { taxType?: string })[][] = [];
    await page.route("**/api/product-catalog/imports*", route =>
      route.fulfill({ json: { items: [], suppliers: [], imports: [], catalogCount: 2 } }));
    await page.route("**/api/product-catalog/master", async route => {
      const body = route.request().postDataJSON();
      const plan = planErpMaster(body.rows, products);

      if (body.action === "preview") return route.fulfill({ json: plan });
      expect(body.action).toBe("apply");
      expect(body.expected).toEqual({ matched: 2, create: 1 });
      calls.push(body.rows);
      appliedTax = body.rows[1].taxType;
      for (const row of plan.create) hidden.push({ id: crypto.randomUUID(), productCode: row.code, name: row.name,
        isActive: false, taxType: row.taxType, salesUnit: row.unit });
      return route.fulfill({ json: { importId: onlyA, updated: plan.matched.filter(m => m.changed).length, created: plan.create.length } });
    });
    for (const [index, [header, taxable, exempt]] of headers.entries()) {
      hidden.length = 0;
      appliedTax = undefined;
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
        ["품목코드", "품목명", header], ["T01", "합성 유지", taxable], ["T02", "합성 공란", taxable], ["T03", "합성 신규", exempt],
      ]), "합성");
      const loaded = page.waitForResponse(r => new URL(r.url()).pathname === "/api/product-catalog" && r.ok(), { timeout: 180_000 });
      await page.goto("/revenue/products", { waitUntil: "domcontentloaded", timeout: 150_000 });
      await loaded;
      await page.getByRole("button", { name: "전체 상품 업로드" }).first().click({ timeout: 60_000 });
      const dialog = page.getByRole("dialog", { name: "ERP 품목등록 파일로 품목코드 맞추기" });
      await dialog.getByLabel("품목등록 파일").setInputFiles({
        name: "synthetic.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }),
      });
      await dialog.getByRole("button", { name: "확인하고 저장" }).click();
      await expect.poll(() => calls.length, { timeout: 20000 }).toBe(index + 1);
      await expect(dialog).toBeHidden();
      await expect(page.getByText(/1개 반영, 숨김 1개 등록/).first()).toBeVisible({ timeout: 9000 });

      if (width === 390) await page.getByRole("button", { name: "상세 필터" }).click();
      const status = page.locator("select:visible").filter({ has: page.locator('option[value="inactive"]') });
      await expect(status).toHaveValue("active");
      if (width === 390) await page.getByRole("button", { name: "상품 보기", exact: true }).click();
      const show = page.getByRole("button", { name: "전체 상태에서 보기", exact: true });
      await expect(page.getByText(/^합성 신규/).filter({ visible: true })).toHaveCount(0);
      const reloaded = page.waitForResponse(r => new URL(r.url()).pathname === "/api/product-catalog" && r.ok());
      await show.click();
      const items = (await (await reloaded).json()).items;
      expect(items).toMatchObject([
        { productCode: "T01", taxType: "exempt" },
        { productCode: "T02", taxType: "taxable" },
        { productCode: "T03", name: "합성 신규", isActive: false, taxType: "exempt" },
      ]);
      await expect(show).toHaveCount(0);
      if (width === 390) await page.getByRole("button", { name: "상세 필터" }).click();
      await expect(status).toHaveValue("all");
      await status.selectOption("inactive");
      await expect(status).toHaveValue("inactive");
      if (width === 390) await page.getByRole("button", { name: "상품 보기", exact: true }).click();
      await expect(page.getByText(/^합성 신규/).filter({ visible: true }).first()).toBeVisible();
      const rows = calls[calls.length - 1];
      expect(rows).toBeDefined();
      expect(rows.map(row => row.taxType)).toEqual(["taxable", "taxable", "exempt"]);
      const plan = planErpMaster(rows, products);
      expect(plan.matched.map(row => [row.productId, row.changed])).toEqual([[onlyA, false], [onlyB, true]]);
      expect(plan.create.map(row => row.code)).toEqual(["T03"]);
    }
    expect(calls).toHaveLength(headers.length);
  });
}
