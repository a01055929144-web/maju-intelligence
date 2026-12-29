import { expect, test } from "@playwright/test";

// CC-47-4: 삭제 확인 창(영업 자료 삭제) — 취소·Esc면 안 지워지고, 확인하면 지워진다. 가짜 데이터·가짜 API만 쓴다.
for (const width of [1440, 390]) test(`삭제 확인 창: 취소·Esc는 그대로, 확인하면 삭제 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const kit = (materials: Array<{ code: string; kind: string; name: string; uploadedAt: string }>) => ({ contactLabel: "", contactPhone: "", defaults: {}, fields: [], materials, orderCode: "", orderUrl: "" });
  let materials = [{ code: "abc1234", kind: "price_sheet", name: "가짜단가표.pdf", uploadedAt: "2026-11-14T00:00:00Z" }];
  const deleted: string[] = [];
  await page.route(/\/api\/sales-kit(\?|$)/, (route) => route.fulfill({ json: { canEdit: true, fallbackPhone: "", kit: kit(materials) } }));
  await page.route(/\/api\/sales-kit\/file\?code=/, (route) => {
    deleted.push(new URL(route.request().url()).searchParams.get("code") ?? "");
    materials = [];
    return route.fulfill({ json: { kit: kit(materials) } });
  });
  await page.goto("/dashboard/settings/sales");

  const trigger = page.getByRole("button", { name: "가짜단가표.pdf 삭제" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "확인" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("가짜단가표.pdf");
  await expect(dialog.getByRole("button", { name: "취소" })).toBeFocused();

  // 취소: 안 지워지고, 포커스는 눌렀던 버튼으로 돌아온다.
  await dialog.getByRole("button", { name: "취소" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(deleted).toEqual([]);

  // Esc도 취소.
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(deleted).toEqual([]);
  await expect(trigger).toBeVisible();

  // 확인: 삭제 요청이 한 번 가고 목록에서 사라진다.
  await trigger.click();
  await dialog.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(page.getByRole("button", { name: "가짜단가표.pdf 삭제" })).toHaveCount(0);
  expect(deleted).toEqual(["abc1234"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
});

// CC-47-6: 저장 결과 알림 — 삭제가 서버에서 실패하면 빨간 알림(role=alert)이 뜨고 항목은 남는다. 성공은 알림 없이 사라진다(위 시험).
test("삭제 실패는 오류 알림으로 보이고 항목은 그대로", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const kit = { contactLabel: "", contactPhone: "", defaults: {}, fields: [], materials: [{ code: "abc1234", kind: "price_sheet", name: "가짜단가표.pdf", uploadedAt: "2026-11-14T00:00:00Z" }], orderCode: "", orderUrl: "" };
  await page.route(/\/api\/sales-kit(\?|$)/, (route) => route.fulfill({ json: { canEdit: true, fallbackPhone: "", kit } }));
  await page.route(/\/api\/sales-kit\/file\?code=/, (route) => route.fulfill({ json: { message: "가짜 서버 오류로 삭제하지 못했습니다." }, status: 500 }));
  await page.goto("/dashboard/settings/sales");
  await page.getByRole("button", { name: "가짜단가표.pdf 삭제" }).click();
  await page.getByRole("dialog", { name: "확인" }).getByRole("button", { name: "삭제", exact: true }).click();
  const alert = page.getByRole("alert").filter({ hasText: "가짜 서버 오류로 삭제하지 못했습니다." });
  await expect(alert).toBeVisible();
  await expect(page.getByRole("button", { name: "가짜단가표.pdf 삭제" })).toBeVisible();
});

test("작성중 전표 삭제는 취소하면 유지되고 확인하면 가짜 API를 호출한다", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const draft = { id: "draft-synthetic", documentType: "sale", documentNumber: "SYN-001", documentDate: "2026-11-15", status: "draft", partnerName: "합성 거래처", totalAmount: 1000, taxAmount: 91, createdAt: "2026-11-15T00:00:00Z", lines: [{ id: "line-1", productName: "합성 품목", unit: "EA", taxType: "taxable", quantity: 1, unitPrice: 1000 }] };
  let deleted = 0;
  await page.route("**/api/business-documents**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "DELETE") { deleted += 1; return route.fulfill({ json: {} }); }
    if (url.pathname.endsWith(`/${draft.id}`)) return route.fulfill({ json: { document: draft } });
    if (url.searchParams.get("mode") === "options") return route.fulfill({ json: { customers: [], suppliers: [], products: [], supplierProducts: [] } });
    return route.fulfill({ json: { items: deleted ? [] : [draft] } });
  });
  await page.goto("/operations/documents");
  await page.getByRole("button", { name: "열기", exact: true }).click();
  const trigger = page.getByRole("button", { name: "작성중 삭제" });
  await trigger.click();
  await page.getByRole("dialog", { name: "작성중 전표 삭제" }).getByRole("button", { name: "취소" }).click();
  expect(deleted).toBe(0);
  await expect(trigger).toBeVisible();
  await trigger.click();
  await page.getByRole("dialog", { name: "작성중 전표 삭제" }).getByRole("button", { name: "삭제", exact: true }).click();
  await expect(page.getByText("작성중 전표를 삭제했습니다.")).toBeVisible();
  expect(deleted).toBe(1);
});

for (const width of [1440, 390]) test(`전표 목록에서 여러 건을 한 번에 삭제하고 삭제 전표를 다시 본다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const documents = [
    { id: "draft-1", documentType: "purchase", documentNumber: "P-SYN-1", documentDate: "2026-11-17", status: "draft", partnerName: "합성 매입처", totalAmount: 1000, taxAmount: 91, createdAt: "2026-11-17T00:00:00Z" },
    { id: "confirmed-1", documentType: "sale", documentNumber: "S-SYN-1", documentDate: "2026-11-17", status: "confirmed", partnerName: "합성 매출처", totalAmount: 2000, taxAmount: 182, createdAt: "2026-11-17T00:00:00Z" },
  ];
  const removed = new Set<string>();
  const cancelBodies: unknown[] = [];
  const listUrls: string[] = [];
  await page.route("**/api/business-documents**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "DELETE") { removed.add(url.pathname.split("/").at(-1)!); return route.fulfill({ json: { ok: true } }); }
    if (request.method() === "POST" && url.pathname.endsWith("/actions")) { const body = request.postDataJSON(); cancelBodies.push(body); removed.add(url.pathname.split("/").at(-2)!); return route.fulfill({ json: { document: {} } }); }
    if (url.searchParams.get("mode") === "options") return route.fulfill({ json: { customers: [], suppliers: [], products: [], supplierProducts: [] } });
    listUrls.push(request.url());
    const includeCancelled = url.searchParams.get("includeCancelled") === "true";
    return route.fulfill({ json: { items: includeCancelled ? documents.map((item) => removed.has(item.id) ? { ...item, status: "cancelled" } : item) : documents.filter((item) => !removed.has(item.id)) } });
  });
  await page.goto("/operations/documents");
  await expect(page.getByText("P-SYN-1")).toBeVisible();
  expect(listUrls[0]).not.toContain("includeCancelled=true");
  const checks = page.getByLabel("줄 선택");
  await checks.nth(0).check();
  await checks.nth(1).check();
  await page.getByRole("button", { name: "선택 삭제" }).click();
  const dialog = page.getByRole("dialog", { name: "전표 2건 삭제" });
  await dialog.getByLabel("사유 (선택)").fill("합성 삭제");
  await dialog.getByRole("button", { name: "삭제", exact: true }).click();
  await expect(page.getByText("2건을 삭제했습니다.")).toBeVisible();
  expect(removed).toEqual(new Set(["draft-1", "confirmed-1"]));
  expect(cancelBodies).toEqual([expect.objectContaining({ action: "cancel", reason: "합성 삭제" })]);
  if (width === 390) {
    await page.getByRole("button", { name: "조회 조건", exact: true }).click();
    const filters = page.getByRole("dialog", { name: "조회 조건" });
    await filters.getByLabel("삭제한 전표 보기").check();
    await filters.getByRole("button", { name: "결과 보기" }).click();
  } else await page.getByLabel("삭제한 전표 보기").check();
  await expect(page.getByText("P-SYN-1")).toBeVisible();
  const cancelledStatus = width === 390
    ? page.locator("li").filter({ hasText: "P-SYN-1" }).getByText("취소", { exact: true })
    : page.getByRole("cell", { name: "취소", exact: true }).first();
  await expect(cancelledStatus).toBeVisible();
  expect(listUrls.at(-1)).toContain("includeCancelled=true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
});
