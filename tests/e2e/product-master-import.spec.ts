import { planErpMaster, type ErpMasterRow } from "../../domains/product/erp-master";
import { expect, test } from "@playwright/test";
import * as XLSX from "xlsx";

const file = () => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["회사명 : 합성회사"], ["품목코드", "품목명", "품목구분", "규격정보", "구매처명", "과세구분"], ["000002", "합성 양파", "[상품]", "kg", "합성농산"], ["02089", "합성 고수", "[상품]", "시범규격", ""], ["01500", "합성 귤", "[상품]", "box", "", "면세"], ["2026/12/15 오후 6:02:01"]]), "품목등록");
  return { name: "합성 품목등록.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) as Buffer };
};

for (const width of [1440, 390]) {
  test(`ERP master upload previews, asks about unclear products, then saves once at ${width}px`, async ({ browser, baseURL }, info) => {
    const context = await browser.newContext({ baseURL, viewport: { width, height: width === 390 ? 844 : 900 } });
    try {
      expect((await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
      const page = await context.newPage();
      const calls: Array<{ action: string; picks?: Record<string, string>; rows: Array<{ code: string }>; expected?: unknown }> = [];
      const clear = "10000000-0000-4000-8000-000000000001", unclear = "10000000-0000-4000-8000-000000000002", missing = "10000000-0000-4000-8000-000000000003";
      const items: Array<{ id: string; productCode: string; name: string; isActive: boolean; salesUnit: string }> = [];
      await page.route(/\/api\/product-catalog(?:\?.*)?$/, route => route.fulfill({ json: { items } }));
      await page.route("**/api/product-catalog/imports*", route => route.fulfill({ json: { items: [], suppliers: [], imports: [], catalogCount: items.length } }));
      const restores: string[] = [];
      const latest = "22222222-2222-4222-8222-222222222222";
      const upload = { id: latest, file_name: "합성 변경.xlsx", actor_name: "합성 담당자", created_at: "2026-12-30T01:00:00Z",
        status: "applied", updated_count: 1, created_count: 0, restored_at: null };
      await page.route("**/api/product-catalog/master", async (route) => {
        const body = route.request().postDataJSON();
        if (body.action === "history") {
          const older = { ...upload, id: "33333333-3333-4333-8333-333333333333", file_name: "합성 이전.xlsx" };
          const item = body.importId === latest ? upload : older;
          return route.fulfill({ json: body.importId ? { upload: item, more: false, canRestore: item.id === latest,
            changes: [{ productId: clear, name: "합성 양파", field: "품목코드", before: "007", after: "009" }] }
            : { uploads: [upload, older], more: false } });
        }
        if (body.action === "restore") {
          restores.push(body.importId);
          return route.fulfill({ json: { restoredCodes: 1, deleted: 0, kept: 0 } });
        }
        calls.push(body);
        const rows: ErpMasterRow[] = body.rows;
        expect(rows[2].taxType).toBe("exempt");
        const plan = planErpMaster(rows, [
          { id: clear, code: "000002", name: "합성 양파", unit: "kg", hidden: false, sources: [] },
          { id: unclear, code: "P-000001", name: "합성 고수", unit: "단", hidden: false, sources: [] },
          { id: missing, code: "P-000003", name: "없는 상품", unit: "EA", hidden: false, sources: [] },
        ], body.picks);
        if (body.action === "preview") return route.fulfill({ json: plan });
        const updated = plan.matched.filter(item => item.changed).length;
        if (body.action !== "apply" || items.length || body.expected?.create !== plan.create.length ||
          body.expected?.matched !== plan.matched.length || body.picks?.[unclear] !== "02089") {
          return route.fulfill({ status: 409, json: { message: "미리보기와 저장 대상이 다릅니다." } });
        }
        for (const row of plan.create) {
          items.push({ id: crypto.randomUUID(), productCode: row.code, name: row.name, isActive: false, salesUnit: row.unit });
        }
        return route.fulfill({ json: { importId: clear, updated, created: items.length } });
      });
      await page.goto("/revenue/products", { waitUntil: "domcontentloaded" });
      await page.getByRole("button", { name: /매입처 환산 확인/ }).click();
      await page.getByRole("button", { name: "매입처 단가표 업로드", exact: true }).click();
      const supplierDrawer = page.getByLabel("매입처 단가표 업로드", { exact: true }).filter({ has: page.locator("input[type=file]") });
      await expect(supplierDrawer.getByText("유통사명")).toBeVisible();
      await supplierDrawer.getByRole("button", { name: "닫기" }).click();
      await page.screenshot({ path: info.outputPath(`catalog-before-${width}.png`) });
      await page.getByRole("button", { name: "변경 이력", exact: true }).first().click();
      const history = page.getByRole("dialog", { name: "상품 마스터 변경 이력" });
      await history.getByRole("button", { name: "합성 이전.xlsx 변경 내역" }).click();
      await expect(history.getByText("가장 최근에 반영한 업로드부터 되돌릴 수 있습니다.")).toBeVisible();
      await expect(history.getByRole("button", { name: "이 업로드 되돌리기" })).toHaveCount(0);
      await history.getByRole("button", { name: "업로드 목록" }).click();
      await history.getByRole("button", { name: "합성 변경.xlsx 변경 내역" }).click();
      await expect(history.getByText("007", { exact: true }).first()).toBeVisible();
      await expect(history.getByText("009", { exact: true }).first()).toBeVisible();
      await history.getByRole("button", { name: "이 업로드 되돌리기" }).click();
      await history.getByRole("button", { name: "취소", exact: true }).click();
      expect(restores).toEqual([]);
      await history.getByRole("button", { name: "이 업로드 되돌리기" }).click();
      await history.getByRole("button", { name: "업로드 전체 되돌리기" }).click();
      await expect(history).toHaveCount(0);
      expect(restores).toEqual([latest]);
      await page.getByRole("button", { name: "전체 상품 업로드" }).first().click();
      await expect(page.getByRole("radio")).toHaveCount(0);
      await expect(page.getByText("유통사명")).toHaveCount(0);
      const dialog = page.getByRole("dialog", { name: "ERP 품목등록 파일로 품목코드 맞추기" });
      await expect(dialog.getByRole("button", { name: "확인하고 저장" })).toBeDisabled();
      await dialog.getByLabel("품목등록 파일").setInputFiles(file());
      await expect(dialog.getByText("숨김으로 새로 등록")).toBeVisible();
      expect(calls[0].rows.map((row) => row.code)).toEqual(["000002", "02089", "01500"]);
      await dialog.getByLabel("없는 상품 품목코드 직접 입력").filter({ visible: true }).fill("999");
      await expect(dialog.getByText("품목코드 999가 파일에 없습니다.")).toBeVisible();
      await expect(dialog.getByRole("button", { name: "확인하고 저장" })).toBeDisabled();
      await dialog.getByLabel("없는 상품 품목코드 직접 입력").filter({ visible: true }).fill("");
      await dialog.getByLabel("합성 고수 품목코드").filter({ visible: true }).selectOption("02089");
      await page.screenshot({ path: info.outputPath(`master-${width}.png`) });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(3);
      await dialog.getByRole("button", { name: "확인하고 저장" }).click();
      await expect(page.getByText(/품목코드·기본 구매처·과세 정보 2개 반영, 숨김 1개 등록/)).toBeVisible();
      const showAll = page.getByRole("button", { name: "전체 상태에서 보기", exact: true });
      await expect(showAll).toBeVisible();
      const status = page.locator("select:visible").filter({ has: page.locator('option[value="inactive"]') });
      if (width === 390) await page.getByRole("button", { name: "상세 필터" }).click();
      await expect(status).toHaveValue("active");
      await expect(page.getByText(/^합성 귤/).filter({ visible: true })).toHaveCount(0);
      if (width === 390) await page.getByRole("button", { name: "상품 보기", exact: true }).click();
      await showAll.click();
      await expect(showAll).toHaveCount(0);
      if (width === 390) await page.getByRole("button", { name: "상세 필터" }).click();
      await expect(status).toHaveValue("all");
      if (width === 390) await page.getByRole("button", { name: "상품 보기", exact: true }).click();
      await expect(page.getByText(/^합성 귤/).filter({ visible: true }).first()).toBeVisible();
      await page.screenshot({ path: info.outputPath(`catalog-after-${width}.png`) });
      const saved = calls.filter((call) => call.action === "apply");
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ picks: { [unclear]: "02089" }, expected: { matched: 2, create: 1 } });
    } finally { await context.close(); }
  });
}
