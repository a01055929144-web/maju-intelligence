import { expect, test, type Page } from "@playwright/test";
import type { PurchaseDateRow } from "../../domains/pricing/purchase-cost-date";

// R33 PU-7. 스위치는 시험 전용 회사에만 켜져 있고, 가격·저장 응답은 모두 합성입니다.
const companyId = "00000000-0000-4000-8000-0000000000f7";
const id = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const shot = (page: Page, name: string) => process.env.PU7_SHOTS ? page.screenshot({ fullPage: true, path: `${process.env.PU7_SHOTS}/${name}.png` }) : Promise.resolve();

async function open(page: Page, documentsGate: Promise<void> = Promise.resolve(), dateEnabled = true) {
  const products = [["양파", "15kg"], ["대파", "1kg"], ["간장", "1L"], ["깐마늘", "1kg"]].map(([name, spec], index) => ({ id: id(index + 1), code: `ERP-${index + 1}`, name, spec, unit: "봉", cost: 100, priceDate: "2026-11-05", taxType: "taxable" }));
  const writes: Array<{ action: string; batchId: string; rows: PurchaseDateRow[] }> = [];
  let batch: Record<string, unknown> | null = null;
  await page.request.post("/api/admin/login", { data: { email: "ci-admin@example.test", password: "ci-admin-layout-password-2026" } });
  await page.route("**/api/price-sheets/costs*", route => route.fulfill({ json: { products, changes: [], suppliers: [], batchEnabled: dateEnabled, latestBatch: null } }));
  await page.route("**/api/price-sheets/costs/date-batches*", route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON(); writes.push(body);
      const status = body.action === "restore" ? "restored" : "completed";
      batch = { id: body.batchId, status, recalcRunId: null, rowCount: body.rows?.length || 0, historyOnlyProductCount: 1, sourceFileName: body.fileName, receiptDate: body.receiptDate };
      return route.fulfill({ json: { ...batch, batchId: body.batchId } });
    }
    return route.fulfill({ json: { enabled: dateEnabled, historyOnlyDefaultEnabled: dateEnabled, latestBatch: batch, undatedPrices: [] } });
  });
  await page.route(/\/api\/price-sheets(?:\?|$)/, route => route.fulfill({ json: { groups: [], categories: [], items: [], defaultMargin: 0, defaultRounding: 10, pendingCount: 0, total: 0, page: 1, pageSize: 50 } }));
  await page.route("**/api/price-sheets/receipts*", route => route.fulfill({ json: { summary: [], rows: [], hasMore: false } }));
  await page.route("**/api/price-sheets/excluded-codes*", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/pricing-documents*", async route => { await documentsGate; await route.fulfill({ json: { result: { items: [], total: 0 }, manager: true } }); });
  await page.route("**/api/product-catalog/imports", () => { throw new Error("연결로 정리한 파일은 새 상품을 만들지 않습니다"); });
  const status = page.waitForResponse(response => response.url().includes("/costs/date-batches"));
  await page.goto(`/revenue/pricing?companyId=${companyId}`);
  // 저장 상태와 상품 목록을 읽은 뒤에 파일을 고릅니다.
  await status;
  if (page.viewportSize()!.width >= 768) await expect(page.getByRole("button", { name: "① 엑셀 올리기", exact: true })).toBeEnabled();
  return { writes };
}

const csv = ["ERP 코드,품목,규격,단위,일자,단가,수량",
  "ERP-1,양파,15kg,봉,2026-11-07,110,10", "ERP-1,양파,15kg,봉,2026-11-07,120,2",
  "ERP-2,대파,1kg,봉,2026-11-07,200,1", "ERP-3,간장,1L,봉,2026-11-07,0,1",
  "NEW-1,깐마늘,2kg,봉,2026-11-07,150,1", ""].join("\n");

test("확인 목록만 따라 저장하고 되돌린다 at 1440px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { writes } = await open(page);
  await page.locator('input[type="file"]').setInputFiles({ name: "합성-확인목록.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await expect(page.getByRole("radio")).toHaveCount(0);
  await page.getByRole("button", { name: "② 열 확인하고 상품 연결", exact: true }).click();

  const list = page.getByRole("region", { name: "진행" });
  await expect(list).toContainText("확인할 것 4개 중 2개 남음");
  await expect(page.locator('li[id^="check-"]')).toHaveCount(4);
  for (const item of ["priceConflict", "newProduct", "zero", "priceJump"]) await expect(page.locator(`#check-${item}`)).toBeVisible();
  const next = page.getByRole("button", { name: "저장 전 요약 보기" });
  await expect(next).toBeDisabled();
  await shot(page, "after-checklist-1440");

  await page.getByRole("button", { name: /원본 3행/ }).click();
  await expect(list).toContainText("1개 남음");
  await page.getByRole("group", { name: "저장하려면" }).getByRole("button", { name: "새 상품 · 중복 의심 1건" }).click();
  // 과세 구분을 고르고 기존 상품에 연결
  await page.getByRole("button", { name: "이 상품으로 연결" }).first().click();
  await expect(next).toBeEnabled();
  await next.click();

  const summary = page.getByRole("region", { name: "저장 요약" });
  for (const label of ["매입 이력", "현재 매입가 바뀜", "판매가 바뀜", "영향 문서", "보류 (이력만)"]) await expect(summary.getByRole("term").filter({ hasText: label })).toBeVisible();
  await expect(summary).not.toContainText("직접");
  await summary.getByRole("radio", { name: /이력만 저장/ }).check();
  await summary.getByRole("radio", { name: /현재 매입가 바꾸기/ }).check();
  await shot(page, "after-summary-1440");
  await summary.getByRole("button", { name: "다시 확인" }).click();
  await page.locator("#check-priceConflict > button").click();
  await expect(page.getByRole("button", { name: /원본 3행/ })).toHaveAttribute("aria-pressed", "true");
  await next.click();
  await summary.getByRole("button", { name: "저장하기" }).click();

  const result = page.getByRole("region", { name: "저장 결과" });
  await expect(result).toBeVisible();
  const saved = writes[0].rows;
  expect(saved.filter(row => row.priceSelected).map(row => row.cost).sort()).toEqual([120, 150]);
  await shot(page, "after-result-1440");
  await result.getByRole("button", { name: "이번 저장 되돌리기" }).click();
  await page.getByRole("dialog", { name: "직전 변경 되돌리기", exact: true }).getByRole("button", { name: "되돌리기", exact: true }).click();
  await expect(result.getByRole("button", { name: "이번 저장 되돌리기" })).toBeDisabled();
  expect(writes[1].action).toBe("restore");
});

test("이력만 저장은 현재가를 하나도 고르지 않고 새 상품을 만들지 않는다 at 1440px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  let release = () => {};
  const { writes } = await open(page, new Promise<void>(resolve => { release = resolve; }));
  await page.locator('input[type="file"]').setInputFiles({ name: "합성-이력만.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await page.getByRole("button", { name: "② 열 확인하고 상품 연결", exact: true }).click();
  await page.getByRole("button", { name: "남은 것 모두 이번엔 보류" }).click();
  await page.getByRole("group", { name: "저장하려면" }).getByRole("button", { name: "새 상품 · 중복 의심 1건" }).click();
  await page.getByRole("button", { name: "새 상품 맞음" }).click();
  await page.getByLabel("1행 과세").selectOption("taxable");
  await page.getByRole("button", { name: "저장 전 요약 보기" }).click();
  // 문서 목록을 읽는 중에는 영향 문서가 0개로 보이면 안 됩니다.
  const documentsCard = page.getByRole("region", { name: "저장 요약" }).locator("dl > div").filter({ hasText: "영향 문서" });
  await expect(documentsCard).toContainText("확인 중…");
  release();
  await expect(documentsCard).toContainText("0개");
  await page.getByRole("radio", { name: /이력만 저장/ }).check();
  await page.getByRole("button", { name: "저장하기" }).click();
  await expect(page.getByRole("region", { name: "저장 결과" })).toBeVisible();
  expect(writes[0].rows).toHaveLength(4);
  expect(writes[0].rows.some(row => row.priceSelected)).toBe(false);
});

test("저장 결과를 닫고 직접 고쳐 저장하면 지난 업로드 결과가 다시 뜨지 않는다 at 1440px", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, Promise.resolve(), false);
  await page.locator('input[type="file"]').setInputFiles({ name: "합성-날짜없음.csv", mimeType: "text/csv", buffer: Buffer.from("ERP 코드,품목,규격,단위,단가,수량\nERP-1,양파,15kg,봉,110,10\n", "utf8") });
  await page.getByRole("button", { name: "② 열 확인하고 상품 연결", exact: true }).click();
  await page.getByRole("button", { name: "저장 전 요약 보기" }).click();
  await page.getByRole("button", { name: "저장하기" }).click();
  const result = page.getByRole("region", { name: "저장 결과" });
  await result.getByRole("button", { name: "매입가 목록 보기" }).click();
  await page.getByRole("navigation", { name: "매입가 보기" }).getByRole("button", { name: "전체", exact: true }).click();
  await page.getByRole("row").filter({ has: page.getByRole("textbox", { name: "대파 품목명" }) }).getByRole("button", { name: "수정" }).click();
  await page.getByLabel("대파 변경 후 매입가 수정").fill("130");
  await page.getByRole("button", { name: /^③ 저장/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "판매가 재계산 완료" })).toBeVisible();
  await expect(result).toHaveCount(0);
});

test("휴대폰은 PC 안내와 최근 저장·이력만 보여 준다 at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  await expect(page.getByRole("region", { name: "PC 안내" })).toContainText("PC에서");
  await expect(page.getByRole("region", { name: "최근 저장" })).toBeVisible();
  await expect(page.getByRole("button", { name: "매입 이력 전체" })).toBeVisible();
  await expect(page.getByRole("button", { name: "① 엑셀 올리기" })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await shot(page, "after-mobile-390");
});

test("회사별 열 복원과 머리글 변경", async ({ page }) => {
  await page.setViewportSize({width: 1440, height: 900});
  const presets = new Map<string, unknown>();
  await page.route("**/api/price-sheets/costs/columns?*", async route => {
    const req = route.request();
    if (req.method() === "PUT") presets.set(req.url(), req.postDataJSON());
    return route.fulfill({ json: { mapping: presets.get(req.url()) ?? null } });
  });
  await open(page);
  const upload = (text: string) => page.locator('input[type="file"]').setInputFiles({ name: "합성.csv", mimeType: "text/csv", buffer: Buffer.from(text, "utf8") });
  const save = page.getByRole("button", { name: "이 회사 열 구성 저장" });
  await upload(csv);
  await save.click();
  await expect(page.getByText("회사 열 연결을 저장했습니다.")).toBeVisible();
  await upload(csv.replace("양파", "합성양파"));
  await expect(page.getByText(/회사 열 연결을 적용했습니다/)).toBeVisible();
  await upload(csv.replace("단가", "매입가"));
  await expect(save).toBeEnabled();
  await expect(page.getByText(/회사 열 연결을 적용했습니다/)).toHaveCount(0);
  expect(presets.size).toBe(1);
});
