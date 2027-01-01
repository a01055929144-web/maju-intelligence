import { leads as historyLeads } from "./fixtures/leads-navigation-idle";
import { authenticate, createTenantApp, tenantA } from "./fixtures/tenant-isolation";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

type AuthKind = "admin" | "customer";

const viewports = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 }
] as const;

const routes: Array<{ auth: AuthKind; path: string; slug: string }> = [
  { auth: "admin", path: "/admin", slug: "admin" },
  { auth: "admin", path: "/admin/companies", slug: "admin-companies" },
  { auth: "admin", path: "/admin/companies/new", slug: "admin-company-new" },
  { auth: "admin", path: "/admin/companies/00000000-0000-4000-8000-000000000001/setup", slug: "admin-company-setup" },
  { auth: "admin", path: "/admin/billing", slug: "admin-billing" },
  { auth: "admin", path: "/admin/map", slug: "admin-map" },
  { auth: "customer", path: "/leads", slug: "leads" },
  { auth: "customer", path: "/leads/20000000-0000-4000-8000-000000000001", slug: "lead-detail" },
  { auth: "customer", path: "/insights", slug: "insights" },
  { auth: "customer", path: "/map", slug: "map" },
  { auth: "customer", path: "/dashboard", slug: "dashboard" },
  { auth: "customer", path: "/revenue/products", slug: "products" },
  { auth: "customer", path: "/crm/timeline", slug: "customers" },
  { auth: "customer", path: "/purchasing/suppliers", slug: "suppliers" },
  { auth: "customer", path: "/revenue/products?tab=categories", slug: "product-categories" },
  { auth: "customer", path: "/settings/billing", slug: "settings-billing" },
  { auth: "customer", path: "/dashboard/settings/company", slug: "settings-company" },
  { auth: "customer", path: "/dashboard/settings/staff", slug: "settings-staff" },
  { auth: "customer", path: "/dashboard/settings/routes", slug: "settings-routes" },
  { auth: "customer", path: "/dashboard/settings/advanced", slug: "settings-advanced" },
  { auth: "customer", path: "/mobile/sales", slug: "mobile-sales" },
  { auth: "customer", path: "/mobile/today", slug: "mobile-today" }
];

// Add only documented route and viewport debt here with its owning project number.
// The current populated CI layout has no known exceptions.
const knownLayoutDebt: Record<string, { owner: string; prefixes: string[] }> = {};

for (const width of [1440, 390]) {
  test(`admin store directory sends signed-out users to login at ${width}px`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport: { width, height: 844 } });
    try {
      const page = await context.newPage();
      await page.goto("/admin/stores", { waitUntil: "domcontentloaded" });
      await expect(page).toHaveURL(/\/admin\/login/);
      expect(await collectLayoutProblems(page)).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test(`admin store directory fits at ${width}px`, async ({ browser }, testInfo) => {
    const context = await authenticatedContext(browser, "admin", width, 844);
    try {
      const page = await context.newPage();
      let failStatusChange = true;
      await page.route("**/api/admin/stores/status", async (route) => {
        const body = route.request().postDataJSON() as { companyId: string; status: string; storeProfileId: string };
        await route.fulfill(failStatusChange
          ? { status: 500, json: { message: "합성 감사 기록 실패" } }
          : { json: { ...body, alreadyApplied: false, auditLogId: "synthetic-audit" } });
      });
      const response = await page.goto("/admin/stores", { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByRole("heading", { name: "매장 관리" })).toBeVisible();
      await expect(page.getByText("합성 중앙식당", { exact: true }).first()).toBeVisible();
      expect(await collectLayoutProblems(page)).toEqual([]);
      await page.getByRole("link", { name: "합성 중앙식당", exact: true }).first().click();
      await page.getByRole("button", { name: "멈추기" }).click();
      await page.getByRole("dialog", { name: "확인" }).getByRole("button", { name: "멈추기" }).click();
      await expect(page.getByText("현재 상태는 바뀌지 않았습니다.", { exact: false })).toBeVisible();
      await expect(page.getByRole("button", { name: "멈추기" })).toBeVisible();
      failStatusChange = false;
      await page.getByRole("button", { name: "멈추기" }).click();
      await page.getByRole("dialog", { name: "확인" }).getByRole("button", { name: "멈추기" }).click();
      await expect(page.getByRole("button", { name: "풀기" })).toBeVisible();
      expect(await collectLayoutProblems(page)).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`admin-stores-${width}.png`), fullPage: true });
    } finally {
      await context.close();
    }
  });
}

for (const width of [1440, 390]) test(`상품별 주문 마감 입력·일괄 지정 (${width}px)`, async ({ browser }) => {
  const context = await authenticatedContext(browser, "customer", width, 900);
  try {
    const page = await context.newPage();
    const id = "10000000-0000-4000-8000-000000000001";
    const item = { id, name: "합성 양파", unit: "kg", salesUnit: "kg", purchaseUnit: "박스", purchasePrice: 1000, isActive: true, matchStatus: "matched", linkedSupplierCount: 0, hasUnconfirmedConversion: false, barcodes: [], orderCutoffDaysBefore: null, orderCutoffTime: null };
    let available = false;
    const saved: Array<Record<string, unknown>> = [];
    await page.route("**/api/product-catalog?*", (route) => route.fulfill({ json: { items: [item], cutoffAvailable: available } }));
    await page.route("**/api/product-catalog", (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      saved.push(body);
      return route.fulfill({ json: body.action === "update-cutoffs" ? { savedIds: [id] } : { item: { ...item, orderCutoffDaysBefore: body.orderCutoffDaysBefore, orderCutoffTime: body.orderCutoffTime } } });
    });
    await page.goto("/revenue/products", { waitUntil: "domcontentloaded" });
    await expect(page.getByLabel("합성 양파 주문 마감 며칠 전")).toHaveCount(0);
    available = true;
    await page.reload({ waitUntil: "domcontentloaded" });
    const days = page.getByLabel("합성 양파 주문 마감 며칠 전");
    await expect(days).toBeVisible();
    await days.fill("0");
    await page.getByLabel("합성 양파 주문 마감 시각").fill("12:00");
    await days.locator("..").getByRole("button", { name: "저장" }).click();
    await expect(page.getByRole("status").filter({ hasText: "1개 상품의 주문 마감을 저장했습니다" })).toBeVisible();
    expect(saved[0]).toMatchObject({ action: "update-cutoffs", ids: [id], orderCutoffDaysBefore: 0, orderCutoffTime: "12:00" });
    await page.getByRole("checkbox").last().check();
    await page.getByLabel("일괄 주문 마감 며칠 전").fill("2");
    await page.getByLabel("일괄 주문 마감 시각").fill("15:30");
    await page.getByRole("button", { name: "주문 마감 일괄 지정" }).click();
    expect(saved[1]).toMatchObject({ action: "update-cutoffs", ids: [id], orderCutoffDaysBefore: 2, orderCutoffTime: "15:30" });
    await page.getByRole("button", { name: /합성 양파/ }).first().click();
    const editor = page.getByRole("dialog", { name: "상품 편집" });
    await editor.getByLabel("주문 마감 며칠 전").fill("1");
    await editor.getByLabel("주문 마감 시각").fill("10:30");
    await editor.getByRole("button", { name: "저장", exact: true }).click();
    expect(saved[2]).toMatchObject({ orderCutoffDaysBefore: 1, orderCutoffTime: "10:30" });
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 3)).toBe(false);
  } finally { await context.close(); }
});

for (const width of [1440, 1920, 390]) test(`상품관리 목록이 가용 폭을 우선 사용한다 (${width}px)`, async ({ browser }, testInfo) => {
  const baseURL = `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 3100}`;
  const context = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
  try {
    const login = await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } });
    expect(login.ok()).toBeTruthy();
    const page = await context.newPage();
    const items = Array.from({ length: 20 }, (_, index) => ({
      id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
      productCode: `ERP-${String(index + 1).padStart(4, "0")}`,
      name: `합성 긴 상품명 ${index + 1} 냉장 유통 전용`, managementName: `관리명 ${index + 1}`,
      category: "농산 > 채소류 > 조미채소", spec: "10kg", unit: "박스", salesUnit: "박스", purchaseUnit: "박스",
      purchasePrice: 10_000 + index, salesPrice: 12_000 + index, isActive: true, matchStatus: "matched",
      linkedSupplierCount: 1, supplierNames: ["합성 매입처"], hasUnconfirmedConversion: false, barcodes: [], onHand: 30 - index,
      promotion: index === 0 ? { badge: "행사", price: 11_000, startsOn: "2099-01-01", endsOn: "2099-01-31" } : null,
    }));
    await page.route("**/api/product-catalog?*", (route) => route.fulfill({ json: { items, cutoffAvailable: false } }));
    await page.goto("/revenue/products", { waitUntil: "domcontentloaded" });
    const table = page.locator(".common-data-table");
    await expect(table.getByRole("button", { name: /합성 긴 상품명 1 냉장 유통 전용/ })).toBeVisible();
    if (width >= 1440) await expect(table.getByRole("columnheader", { name: /^상태/ })).toBeVisible();
    if (width === 1920) await expect(table.getByRole("columnheader", { name: /^ERP 코드/ })).toBeVisible();
    if (width === 390) expect(await table.evaluate((node) => { const wrap = node.querySelector("table")?.parentElement; return Boolean(wrap && wrap.scrollWidth > wrap.clientWidth); })).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`product-list-width-${width}.png`), fullPage: true });
    expect(await collectLayoutProblems(page)).toEqual([]);
  } finally { await context.close(); }
});

test("상품관리 모바일은 통합 검색 1칸과 접힌 상세 필터를 사용한다", async ({ browser }, testInfo) => {
  const baseURL = `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 3100}`;
  const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    const login = await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } });
    expect(login.ok()).toBeTruthy();
    const page = await context.newPage();
    const products = [
      { id: "10000000-0000-4000-8000-000000000001", productCode: "ERP-001", name: "합성 양파", specValue: "10", specUnit: "kg", unit: "박스", salesUnit: "박스", purchaseUnit: "박스", purchasePrice: 1000, isActive: true, matchStatus: "matched", linkedSupplierCount: 1, hasUnconfirmedConversion: false, barcodes: ["880000000001"] },
      { id: "10000000-0000-4000-8000-000000000002", productCode: "ERP-002", name: "합성 감자", specValue: "20", specUnit: "kg", unit: "망", salesUnit: "망", purchaseUnit: "망", purchasePrice: 2000, isActive: true, matchStatus: "matched", linkedSupplierCount: 1, hasUnconfirmedConversion: false, barcodes: ["880000000002"] },
    ];
    await page.route("**/api/product-catalog?*", (route) => route.fulfill({ json: { items: products, cutoffAvailable: false } }));
    await page.goto("/revenue/products", { waitUntil: "domcontentloaded" });

    await expect(page.getByLabel("상품 통합 검색")).toBeVisible();
    await expect(page.getByLabel("ERP 코드 검색")).toBeHidden();
    await page.getByLabel("상품 통합 검색").fill("감자");
    await expect(page.getByText("합성 감자").first()).toBeVisible();
    await expect(page.getByText("합성 양파")).toHaveCount(0);

    await page.getByRole("button", { name: "상세 필터" }).click();
    const filters = page.getByRole("dialog", { name: "상세 필터" });
    await expect(filters.getByLabel("ERP 코드 검색")).toBeVisible();
    await filters.getByLabel("ERP 코드 검색").fill("ERP-002");
    await filters.getByRole("button", { name: "상품 보기" }).click();
    await expect(page.getByRole("button", { name: /상세 필터 1개 적용 중/ })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("product-mobile-filter-390.png"), fullPage: false });
    expect(await collectLayoutProblems(page)).toEqual([]);
  } finally { await context.close(); }
});

for (const width of [1440, 390]) {
  test(`pricing catalog tabs preserve the selected view at ${width}px`, async ({ browser }, testInfo) => {
    const context = await authenticatedContext(browser, "customer", width, 844);
    try {
      const page = await context.newPage();
      const product = { id: "30000000-0000-4000-8000-000000000001", name: "양파", category: "농산 > 채소", cost: 1000, price: 1200, appliedCost: 1000, appliedMargin: 20, appliedRounding: 10, active: true, groupId: null, itemMargin: null, directPrice: null };
      const priceState = { groups: [], categories: [], items: [product], defaultMargin: 20, defaultRounding: 10, pendingCount: 0, total: 1, page: 1, pageSize: 50, lastBatch: null, restored: false };
      const catalog = { id: "60000000-0000-4000-8000-000000000001", name: "양식", margin: 32, rounding: 10, categories: [], storeCount: 0 };
      await page.route("**/api/price-sheets?*", (route) => route.fulfill({ json: priceState }));
      await page.route("**/api/margin-templates?*", (route) => route.fulfill({ json: { defaultStoreCount: 7, templates: [catalog] } }));
      const response = await page.goto("/revenue/pricing/catalog", { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByRole("tab", { name: "판매가" })).toHaveAttribute("aria-selected", "true");
      await page.getByRole("combobox", { name: "카탈로그로 보기" }).selectOption(catalog.id);
      await expect(page.getByRole("columnheader", { name: "이 카탈로그 판매가" })).toBeVisible();
      await expect(page.getByRole("columnheader", { name: "차이(%)" })).toBeVisible();
      await expect(page.getByText("+10%", { exact: true })).toBeVisible();
      await expect(page.getByText(/카탈로그 비교/)).toHaveCount(0);
      expect(await collectLayoutProblems(page)).toEqual([]);
      await page.screenshot({ path: testInfo.outputPath(`pricing-catalog-tabs-${width}.png`), fullPage: false });
      await page.getByRole("tab", { name: "카탈로그" }).click();
      const catalogCards = page.getByRole("group", { name: "카탈로그 선택" });
      await expect(catalogCards.getByRole("button").first()).toContainText("기본 카탈로그");
      await expect(catalogCards.getByText("매장 7곳", { exact: false })).toBeVisible();
      await expect(catalogCards.getByText("새 매장은 항상 기본 카탈로그로 시작합니다.", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "판매가 보기" }).click();
      await expect(page).toHaveURL(new RegExp(`view=prices.*catalog=${catalog.id}`));
      await expect(page.getByRole("combobox", { name: "카탈로그로 보기" })).toHaveValue(catalog.id);
      await page.getByRole("tab", { name: /마진 그룹/ }).click();
      await expect(page).toHaveURL(/view=groups/);
      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByRole("tab", { name: /마진 그룹/ })).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("heading", { name: "마진 그룹 선택" })).toBeVisible();
      expect(await collectLayoutProblems(page)).toEqual([]);
    } finally { await context.close(); }
  });
}

for (const width of [1440, 390]) {
  test(`pricing sheets can start a document and import a catalog item at ${width}px`, async ({ browser }, testInfo) => {
    const context = await authenticatedContext(browser, "customer", width, 844);
    try {
      const page = await context.newPage();
      await page.route("**/api/pricing-documents?*", async (route) => {
        const action = new URL(route.request().url()).searchParams.get("action");
        const product = { id: "30000000-0000-4000-8000-000000000001", productCode: "P-1", name: "양파", displayName: "양파", brand: "", spec: "10kg", unit: "박스", price: 12000, taxType: "exempt" };
        const result = action === "list" ? { items: [], total: 0 } : action === "sets" || action === "promotions" ? [] : action === "profile" ? { revision: 0, content: { companyName: "테스트 회사", contact: "", footer: "" } } : action === "catalog" ? { items: [product], total: 1 } : [];
        await route.fulfill({ json: { result, manager: true } });
      });
      const response = await page.goto("/revenue/pricing/documents", { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByText("아직 문서가 없습니다.")).toBeVisible();
      await expect(page.locator('[aria-label="이름·매장 검색"]:visible')).toHaveCount(1);
      if (width === 390) {
        await expect(page.getByRole("button", { name: "상세 필터" })).toBeVisible();
        await page.getByRole("button", { name: "상세 필터" }).click();
        const filters = page.getByRole("dialog", { name: "상세 필터" });
        await expect(filters).toBeVisible();
        await filters.getByRole("combobox", { name: "문서 상태" }).selectOption("작성중");
        await page.screenshot({ path: testInfo.outputPath("pricing-sheets-filters-390.png"), fullPage: false });
        await filters.getByRole("button", { name: "결과 보기" }).click();
        await expect(page.getByRole("button", { name: "상세 필터 1개 적용 중" })).toBeVisible();
      } else {
        await expect(page.getByRole("combobox", { name: "문서 상태" })).toBeVisible();
        await expect(page.getByRole("button", { name: "상세 필터" })).toBeHidden();
      }
      await page.screenshot({ path: testInfo.outputPath(`pricing-sheets-${width}.png`), fullPage: false });
      await page.getByRole("button", { name: "+ 단가표" }).first().click();
      await page.getByRole("button", { name: /빈 단가표로 시작/ }).click();
      await page.locator('input[type="file"]').setInputFiles({ name: "품목.csv", mimeType: "text/csv", buffer: Buffer.from("ERP 코드,품목명,판매가\nP-1,양파,13000\n") });
      await expect(page.getByLabel("품목 1 노출 상품명")).toHaveValue("양파");
      expect((await collectLayoutProblems(page)).filter((problem) => problem.startsWith("horizontal-overflow"))).toEqual([]);
    } finally { await context.close(); }
  });
}

for (const width of [1440, 390]) {
  test(`purchase cost upload stays a candidate until save at ${width}px`, async ({ browser }, testInfo) => {
    const context = await authenticatedContext(browser, "customer", width, 844);
    const saved: Array<Record<string, unknown>> = [];
    try {
      const page = await context.newPage();
      const product = { id: "30000000-0000-4000-8000-000000000001", code: "P-000001", name: "양파", spec: "10kg", unit: "박스", cost: 10000, supplierName: "한빛유통", supplierCode: "ERP-1", supplierProductId: "40000000-0000-4000-8000-000000000001" };
      const variants = [
        { id: "30000000-0000-4000-8000-000000000002", code: "P-000002", name: "미림", spec: "1.8L", unit: "병", cost: 3000 },
        { id: "30000000-0000-4000-8000-000000000003", code: "P-000003", name: "미림", spec: "18L", unit: "통", cost: 20000 },
        { id: "30000000-0000-4000-8000-000000000004", code: "P-000004", name: "미림", spec: "500ml", unit: "병", cost: 1200 }
      ];
      let currentCost = product.cost;
      await page.route("**/api/price-sheets/costs?*", async (route) => {
        await route.fulfill({ json: { products: [{ ...product, cost: currentCost }, ...variants], suppliers: ["한빛유통"] } });
      });
      await page.route("**/api/price-sheets/costs", async (route) => {
        const body = route.request().postDataJSON() as { changes: Array<Record<string, unknown>> };
        saved.push(...body.changes);
        currentCost = Number(body.changes[0].cost);
        await route.fulfill({ json: { saved: body.changes.length } });
      });
      const priceState = { groups: [], categories: [], items: [], defaultMargin: 0, defaultRounding: 10, pendingCount: 0, total: 0, page: 1, pageSize: 30, lastBatch: null, restored: false };
      await page.route("**/api/price-sheets?*", async (route) => {
        await route.fulfill({ json: route.request().method() === "POST" ? { ...priceState, lastBatch: "50000000-0000-4000-8000-000000000001" } : priceState });
      });
      await page.route("**/api/pricing-documents?*", async (route) => {
        await route.fulfill({ json: { result: { items: [], total: 0 }, manager: true } });
      });
      await page.route("**/api/price-sheets/receipts*", route => route.fulfill({ json: { summary: [], saved: 1 } }));
      const catalogReady = page.waitForResponse(response => response.url().includes("/api/price-sheets/costs?") && response.ok());
      const response = await page.goto("/revenue/pricing", { waitUntil: "domcontentloaded" });
      await catalogReady;
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByRole("heading", { name: "매입가 업로드" }).last()).toBeVisible();
      await page.getByRole("button", { name: "엑셀 올리기" }).click();
      await page.locator('input[type="file"]').setInputFiles({ name: "매입가.csv", mimeType: "text/csv", buffer: Buffer.from("ERP 코드,품목,규격,단위,매입처,매입가\nERP-1,양파,10kg,박스,한빛유통,12000\n") });
      await page.getByRole("button", { name: "② 열 확인하고 상품 연결" }).click();
      await expect.poll(async () => (await page.locator('[role="status"],[role="alert"]').allTextContents()).join(" | ")).toContain("변경 후보 1개");
      expect(saved).toHaveLength(0);
      await expect(page.locator("#purchase-save-counts")).toContainText("저장 1건");
      await page.getByRole("button", { name: "③ 저장 전 확인" }).click();
      const review = page.getByRole("region", { name: "저장 전 적용일 확인" });
      await expect(review.getByRole("region", { name: "저장 요약", exact: true })).toContainText("현재 매입가 바뀜 1품목");
      await expect(review.getByRole("checkbox", { name: /확인했습니다/ })).toHaveCount(0);
      await expect(review.getByRole("button", { name: "확인한 날짜로 저장", exact: true })).toBeEnabled();
      expect(saved).toHaveLength(0);
      await review.getByRole("button", { name: "확인한 날짜로 저장", exact: true }).click();
      await expect(page.getByText(/매입가 1건 저장/)).toBeVisible();
      expect(saved).toHaveLength(1);
      expect(saved[0].cost).toBe(12000);
      await page.getByRole("button", { name: "엑셀 올리기" }).click();
      await page.locator('input[type="file"]').setInputFiles({ name: "규격확인.csv", mimeType: "text/csv", buffer: Buffer.from("품목,단위,매입가\n미림 5L,병,5000\n") });
      await page.getByRole("button", { name: "② 열 확인하고 상품 연결" }).click();
      await expect(page.getByText("규격이 다른 상품", { exact: false }).first()).toBeVisible();
      await expect(page.getByText(/중복 의심 1개/).first()).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`purchase-cost-${width}.png`), fullPage: false });
      expect((await collectLayoutProblems(page)).filter((problem) => problem.startsWith("horizontal-overflow"))).toEqual([]);
    } finally { await context.close(); }
  });
}

test("category selection stays compact and hides the internal code at 390px", async ({ browser }, testInfo) => {
  const context = await authenticatedContext(browser, "customer", 390, 844);
  try {
    const page = await context.newPage();
    const categories: Record<string, string> = { onion: "", sauce: "" };
    await page.route("**/api/product-catalog?*", (route) => route.fulfill({ json: { items: [
      { id: "onion", name: "양파", code: "P-00005", category: categories.onion, unit: "개", isActive: true },
      { id: "sauce", name: "간장", code: "P-00006", category: categories.sauce, unit: "병", isActive: true },
    ] } }));
    await page.route("**/api/price-sheets/categories?*", (route) => route.fulfill({ json: { items: [
      { id: "onion", name: "양파", code: "P-00005", spec: "1kg", unit: "개", category: categories.onion, suggestion: "농산 > 채소류 > 조미채소" },
      { id: "sauce", name: "간장", code: "P-00006", spec: "1L", unit: "병", category: categories.sauce, suggestion: "공산품 > 조미·장류 > 소스·드레싱" },
    ], options: ["농산", "농산 > 채소류", "농산 > 채소류 > 조미채소", "공산품", "공산품 > 조미·장류", "공산품 > 조미·장류 > 소스·드레싱"] } }));
    await page.route("**/api/price-sheets/products", (route) => { const items = route.request().postDataJSON().items as Array<{ id: string; category: string }>; for (const item of items) categories[item.id] = item.category; return route.fulfill({ json: { updated: items.length } }); });
    await page.route("**/api/price-sheets?*", (route) => route.fulfill({ json: { groups: [], categories: [], items: [], defaultMargin: 10, defaultRounding: 10, pendingCount: 0, total: 0 } }));
    await page.goto("/revenue/products?tab=categories#product-category-management", { waitUntil: "domcontentloaded" });
    const manager = page.locator("#product-category-management");
    await expect(page.locator(".common-data-table-group")).toHaveCount(0);
    await expect(manager.getByLabel("양파 분류 검색 선택")).toBeVisible();
    await expect(manager.locator("tbody tr").first()).not.toContainText("P-00005");
    await manager.getByLabel("양파 분류 검색 선택").click();
    await expect(manager.getByRole("button", { name: "농산", exact: true })).toBeVisible();
    await manager.getByRole("button", { name: "농산", exact: true }).click();
    await manager.getByRole("button", { name: "채소류", exact: true }).click();
    await manager.getByRole("button", { name: "조미채소", exact: true }).click();
    await manager.getByRole("button", { name: "확인하고 저장 (1)" }).click();
    await expect(manager.getByLabel("양파 분류 검색 선택")).toContainText("농산 › 채소류 › 조미채소");
    expect(categories.onion).toBe("농산 > 채소류 > 조미채소");
    await manager.getByLabel("양파 분류 검색 선택").click();
    await manager.getByRole("button", { name: "공산품", exact: true }).click();
    await manager.getByRole("button", { name: "조미·장류", exact: true }).click();
    await manager.getByRole("button", { name: "소스·드레싱", exact: true }).click();
    await manager.getByRole("button", { name: "확인하고 저장 (1)" }).click();
    expect(categories.onion).toBe("공산품 > 조미·장류 > 소스·드레싱");
    await manager.getByLabel("양파 선택").check();
    await manager.getByLabel("간장 선택").check();
    await manager.getByLabel("옮길 분류 검색 선택").click();
    await manager.getByRole("button", { name: "농산", exact: true }).click();
    await manager.getByRole("button", { name: "채소류", exact: true }).click();
    await manager.getByRole("button", { name: "조미채소", exact: true }).click();
    await manager.getByRole("button", { name: "옮기기" }).click();
    await manager.getByRole("button", { name: "확인하고 저장 (2)" }).click();
    expect(categories).toEqual({ onion: "농산 > 채소류 > 조미채소", sauce: "농산 > 채소류 > 조미채소" });
    await manager.getByText("분류 경로 이름·상위 위치 바꾸기").click();
    await manager.getByLabel("바꿀 분류 경로 검색 선택").click();
    await manager.getByRole("button", { name: "농산", exact: true }).click();
    await manager.getByRole("button", { name: "채소류", exact: true }).click();
    await manager.getByRole("button", { name: "채소류까지 적용" }).click();
    await manager.getByLabel("새 분류 경로 검색 선택").click();
    await manager.getByLabel("새 분류 경로 검색 선택 검색어").fill("공산품 > 신선채소");
    await manager.getByRole("button", { name: /신선채소.*새 분류로 선택/ }).click();
    await manager.getByRole("button", { name: "영향 2개 확인" }).click();
    await manager.getByRole("button", { name: "2개 상품에 적용" }).click();
    await manager.getByRole("button", { name: "확인하고 저장 (2)" }).click();
    expect(categories).toEqual({ onion: "공산품 > 신선채소 > 조미채소", sauce: "공산품 > 신선채소 > 조미채소" });
    await manager.getByLabel("바꿀 분류 경로 검색 선택").click();
    await manager.getByLabel("바꿀 분류 경로 검색 선택 검색어").fill("공산품 > 신선채소");
    await expect(manager.getByRole("button", { name: /공산품 › 신선채소/ }).first()).toBeVisible();
    await manager.getByRole("button", { name: /공산품 › 신선채소/ }).first().click();
    await manager.getByRole("button", { name: "신선채소까지 적용" }).click();
    await manager.getByLabel("새 분류 경로 검색 선택").click();
    await manager.getByLabel("새 분류 경로 검색 선택 검색어").fill("공산품 > 신선식품");
    await manager.getByRole("button", { name: /신선식품.*새 분류로 선택/ }).click();
    await manager.getByRole("button", { name: "영향 2개 확인" }).click();
    await manager.getByRole("button", { name: "2개 상품에 적용" }).click();
    await manager.getByRole("button", { name: "확인하고 저장 (2)" }).click();
    await expect(page.getByRole("status")).toContainText("2개 상품의 분류를 저장했습니다.");
    expect(categories).toEqual({ onion: "공산품 > 신선식품 > 조미채소", sauce: "공산품 > 신선식품 > 조미채소" });
    await manager.getByLabel("바꿀 분류 경로 검색 선택").click();
    await manager.getByLabel("바꿀 분류 경로 검색 선택 검색어").fill("공산품 > 신선채소");
    await expect(manager.getByText("맞는 분류가 없습니다.")).toBeVisible();
    await manager.screenshot({ path: testInfo.outputPath("category-picker-390.png") });
  } finally { await context.close(); }
});

for (const width of [1440, 390]) {
  test(`sidebar groups open by default and remember a closed group at ${width}px`, async ({ browser }) => {
    const context = await authenticatedContext(browser, "customer", width, 844);
    try {
      const page = await context.newPage();
      await page.goto("/map", { waitUntil: "domcontentloaded" });
      if (width === 390) await page.getByRole("button", { name: "메뉴 열기" }).click();
      const groups = page.locator('nav[aria-label="주요 작업공간"] > details');
      await expect(groups.first()).toBeVisible();
      expect(await groups.count()).toBeGreaterThan(1);
      for (const group of await groups.all()) await expect(group).toHaveAttribute("open", "");
      const otherGroup = groups.last();
      await otherGroup.locator("summary").click();
      await expect(otherGroup).not.toHaveAttribute("open", "");
      await page.reload({ waitUntil: "domcontentloaded" });
      if (width === 390) await page.getByRole("button", { name: "메뉴 열기" }).click();
      await expect(groups.last()).not.toHaveAttribute("open", "");
      await expect(groups.first()).toHaveAttribute("open", "");
    } finally { await context.close(); }
  });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 }
]) {
  test(`WO-21 login stays responsive at ${viewport.width}px`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({
      baseURL: "http://127.0.0.1:3100",
      viewport
    });
    try {
      const page = await context.newPage();
      const response = await page.goto("/login/preview", { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByPlaceholder("아이디 또는 이메일")).toBeVisible();
      await expect(page.getByRole("link", { name: /카카오로 계속/ })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`wo-21-login-${viewport.width}.png`), fullPage: true });
      expect(await collectLayoutProblems(page)).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 }
]) {
  test(`WO-25 base price import mapping stays responsive at ${viewport.width}px`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport });
    try {
      const page = await context.newPage();
      const response = await page.goto("/base-price-import/preview", { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByText("기준 단가 열 맞추기")).toBeVisible();
      await expect(page.getByText("깐양파 10kg").filter({ visible: true }).first()).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`wo-25-base-price-import-${viewport.width}.png`), fullPage: true });
      expect(await collectLayoutProblems(page)).toEqual([]);
    } finally { await context.close(); }
  });

  test(`WO-25 import row editor stays responsive at ${viewport.width}px`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport });
    try {
      const page = await context.newPage();
      const response = await page.goto("/import-row-editor/preview", { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByText("가져오기 값 확인")).toBeVisible();
      await expect(page.getByText("원본: 1kg").filter({ visible: true }).first()).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`wo-25-import-row-editor-${viewport.width}.png`), fullPage: true });
      expect(await collectLayoutProblems(page)).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test(`WO-21 role settings stays responsive at ${viewport.width}px`, async ({ browser }, testInfo) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport });
    try {
      const page = await context.newPage();
      const response = await page.goto("/role-settings/preview", { waitUntil: "domcontentloaded" });
      expect(response?.ok()).toBeTruthy();
      await expect(page.getByText("직원 · 권한 일괄 설정")).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`wo-21-role-settings-${viewport.width}.png`), fullPage: true });
      expect(await collectLayoutProblems(page)).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

function splitKnownLayoutDebt(path: string, width: number, problems: string[]) {
  const entry = knownLayoutDebt[`${path}@${width}`];
  const allowedPrefixes = entry?.prefixes ?? [];
  return {
    owner: entry?.owner,
    known: problems.filter((problem) => allowedPrefixes.some((prefix) => problem.startsWith(prefix))),
    unexpected: problems.filter((problem) => !allowedPrefixes.some((prefix) => problem.startsWith(prefix)))
  };
}

async function authenticatedContext(browser: Browser, auth: AuthKind, width: number, height: number) {
  const context = await browser.newContext({
    baseURL: `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || 3100}`,
    viewport: { width, height }
  });
  await loginInContext(context, auth);
  return context;
}

async function loginInContext(context: BrowserContext, auth: AuthKind) {
  const response = await context.request.post(auth === "admin" ? "/api/admin/login" : "/api/customer/login", {
    data:
      auth === "admin"
        ? { email: "ci-admin@example.test", password: "ci-admin-layout-password-2026" }
        : { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" }
  });
  expect(response.ok(), `${auth} test login failed: ${response.status()}`).toBeTruthy();

}

async function mockCustomerMobileShell(page: Page, enabled: boolean) {
  await page.route("**/api/customer/me", (route) => route.fulfill({ json: {
    companyName: "합성 유통사",
    features: { companyMobileV1: enabled, pricing: true, storeOrdering: true },
    session: { companyId: "00000000-0000-4000-8000-000000000001", name: "합성 대표", userId: "synthetic-owner", workspaceRole: "owner" }
  } }));
}

test("D-M1 keeps one compact customer header and bottom menu across mobile workspaces", async ({ browser }, testInfo) => {
  const context = await authenticatedContext(browser, "customer", 390, 844);
  try {
    const page = await context.newPage();
    await mockCustomerMobileShell(page, true);
    for (const [path, slug] of [["/dashboard", "dashboard"], ["/crm/timeline", "customers"], ["/revenue/pricing/documents", "pricing-documents"]] as const) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("navigation", { name: "고객사 모바일 메뉴" })).toBeVisible();
      await expect(page.locator("main > div > section > header")).toBeHidden();
      // 12/15 휴대폰 고정값: 화면 제목은 검은 머리줄 안에(높이 그대로). 홈은 화면이 직접 제목·탭을 그린다.
      if (slug === "customers") {
        const title = page.getByRole("heading", { level: 1, name: "매출처" });
        await expect(title).toBeVisible();
        expect((await title.boundingBox())!.y).toBeLessThan(56);
      }
      const firstContent = page.locator("main > div > section > div").last().locator(":scope > *").first();
      await expect(firstContent).toBeVisible();
      if (slug === "pricing-documents") {
        const subnav = page.getByRole("navigation", { name: "가격 관리" });
        await expect(subnav).toBeVisible();
        expect((await subnav.boundingBox())!.y).toBeLessThanOrEqual(72);
        expect(await subnav.evaluate((element) => getComputedStyle(element.parentElement!).overflowX)).toBe("auto");
        await expect(page.getByTestId("customer-mobile-nav-fade")).toBeVisible();
      } else expect((await firstContent.boundingBox())!.y).toBeLessThanOrEqual(72);
      await page.screenshot({ path: testInfo.outputPath(`d-m1-${slug}-390.png`), fullPage: false });
    }
    await page.getByRole("button", { name: "메뉴 열기" }).click();
    await expect(page.getByRole("link", { name: "기사 화면", exact: true })).toBeVisible();
  } finally { await context.close(); }
});

test("D-M1 preserves the old shell when the company mobile flag is off", async ({ browser }) => {
  const context = await authenticatedContext(browser, "customer", 390, 844);
  try {
    const page = await context.newPage();
    await mockCustomerMobileShell(page, false);
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("navigation", { name: "고객사 모바일 메뉴" })).toHaveCount(0);
    await expect(page.locator("main > div > section > header")).toBeVisible();
    await expect(page.getByTitle("기사 화면 열기")).toBeVisible();
  } finally { await context.close(); }
});

test("D-M1 preserves the desktop customer header and hides the mobile bottom menu", async ({ browser }, testInfo) => {
  const context = await authenticatedContext(browser, "customer", 1440, 900);
  try {
    const page = await context.newPage();
    await mockCustomerMobileShell(page, true);
    await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
    await expect(page.locator("main > div > section > header")).toBeVisible();
    await expect(page.getByTitle("기사 화면 열기")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "고객사 모바일 메뉴" })).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath("d-m1-dashboard-1440.png"), fullPage: false });
  } finally { await context.close(); }
});

async function collectLayoutProblems(page: Page) {
  return page.evaluate(() => {
    const tolerance = 3;
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth + tolerance) {
      problems.push(`horizontal-overflow:${root.scrollWidth}>${root.clientWidth}`);
      const offenders = Array.from(document.querySelectorAll<HTMLElement>("body *"))
        .map((element) => ({ element, rect: element.getBoundingClientRect() }))
        .filter(({ rect }) => rect.width > 1 && rect.height > 1 && rect.right > innerWidth + tolerance)
        .sort((a, b) => b.rect.right - a.rect.right)
        .slice(0, 8)
        .map(({ element, rect }) => {
          const parent = element.parentElement;
          const ancestor = parent ? `${parent.tagName.toLowerCase()}.${String(parent.className).slice(0, 25)}:${getComputedStyle(parent).overflowX}:${parent.clientWidth}/${parent.scrollWidth}` : "none";
          return `${element.tagName.toLowerCase()}.${String(element.className).slice(0, 35)}:${Math.round(rect.left)}..${Math.round(rect.right)}[${ancestor}]`;
        });
      problems.push(`overflow-elements:${offenders.join(" | ")}`);
    }

    const interactive = Array.from(
      document.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[role="button"]')
    ).filter((element) => {
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      return style.display !== "none" && style.visibility !== "hidden" && rect.width > 4 && rect.height > 4;
    });

    for (const element of interactive) {
      const rect = element.getBoundingClientRect();
      if (rect.left < -tolerance || rect.right > innerWidth + tolerance) {
        // Tabs outside the visible part of an intentionally scrollable row are
        // reachable by scrolling that row; the row itself must still fit.
        let ancestor = element.parentElement;
        let insideScrollableRow = false;
        while (ancestor && ancestor !== root) {
          const style = getComputedStyle(ancestor);
          const ancestorRect = ancestor.getBoundingClientRect();
          if (
            (style.overflowX === "auto" || style.overflowX === "scroll") &&
            ancestor.scrollWidth > ancestor.clientWidth + tolerance &&
            ancestorRect.left >= -tolerance &&
            ancestorRect.right <= innerWidth + tolerance
          ) {
            insideScrollableRow = true;
            break;
          }
          ancestor = ancestor.parentElement;
        }
        if (insideScrollableRow) continue;
        const label = (element.getAttribute("aria-label") || element.textContent || element.tagName).trim().slice(0, 40);
        problems.push(`clipped-control:${label}:${Math.round(rect.left)}..${Math.round(rect.right)}`);
      }
    }

    const suspiciousText = Array.from(document.querySelectorAll<HTMLElement>("button,a,label,th,[role=tab]"))
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        const hit = document.elementFromPoint(
          Math.max(0, Math.min(innerWidth - 1, rect.left + rect.width / 2)),
          Math.max(0, Math.min(innerHeight - 1, rect.top + rect.height / 2))
        );
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          style.opacity !== "0" &&
          !element.closest('[aria-hidden="true"],[hidden]') &&
          rect.right > 0 &&
          rect.left < innerWidth &&
          rect.bottom > 0 &&
          rect.top < innerHeight &&
          Boolean(hit && (element.contains(hit) || hit.contains(element)))
        );
      })
      .filter((element) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const characters = (node.textContent || "").trim().replace(/\s/g, "").length;
          if (characters >= 4) {
            const range = document.createRange();
            range.selectNodeContents(node);
            const lineTops = new Set(
              Array.from(range.getClientRects())
                .filter((rect) => rect.width > 1 && rect.height > 1)
                .map((rect) => Math.round(rect.top))
            );
            if (lineTops.size >= 3 && characters / lineTops.size <= 2) return true;
          }
          node = walker.nextNode();
        }
        return false;
      });
    for (const element of suspiciousText.slice(0, 10)) {
      problems.push(`narrow-text:${(element.textContent || "").trim().slice(0, 30)}`);
    }

    return Array.from(new Set(problems));
  });
}

for (const viewport of viewports) {
  test(`major routes stay responsive at ${viewport.width}px`, async ({ browser }, testInfo) => {
    const failures: string[] = [];
    for (const route of routes) {
      const context: BrowserContext = await authenticatedContext(browser, route.auth, viewport.width, viewport.height);
      try {
        const page = await context.newPage();
        const response = await page.goto(route.path, { waitUntil: "domcontentloaded" });
        if (!response || response.status() >= 400) {
          failures.push(`${route.path} @ ${viewport.width}px: HTTP ${response?.status() ?? "no response"}`);
          continue;
        }
        const expectedPathname = new URL(route.path, "http://127.0.0.1:3100").pathname;
        if (new URL(page.url()).pathname !== expectedPathname) {
          failures.push(`${route.path} @ ${viewport.width}px: redirected to ${new URL(page.url()).pathname}`);
          continue;
        }
        if (route.path === "/leads") {
          await expect(page.getByText("테스트 매장 01").first()).toBeVisible();
        }
        if (route.path === "/map") {
          await expect(page.getByText(/거래처 20곳/).filter({ visible: true }).first()).toBeVisible();
        }
        if (route.path === "/revenue/products") {
          await expect(page.getByText("깐양파").first()).toBeVisible();
        }
        if (route.slug === "lead-detail") {
          await expect(page.getByText("테스트 매장 01").first()).toBeVisible();
        }
        if (route.slug === "admin-company-setup") {
          await expect(page.getByText("CI 화면 점검 회사 초기 설정")).toBeVisible();
        }
        await page.waitForTimeout(500);
        if (route.slug === "mobile-today") {
          const sheet = page.getByRole("dialog", { name: "지금 할 일" });
          const box = await sheet.boundingBox();
          expect(box).not.toBeNull();
          expect(box!.width).toBeLessThanOrEqual(Math.min(480, viewport.width) + 1);
          expect(Math.abs(box!.x - (viewport.width - box!.width) / 2)).toBeLessThanOrEqual(1);
        }

        const screenshotPath = testInfo.outputPath(`${route.slug}-${viewport.width}.png`);
        await page.screenshot({ path: screenshotPath, fullPage: false });
        if (route.slug === "admin-companies" && (viewport.width === 1440 || viewport.width === 390)) {
          const history = page.locator("#company-import-history");
          await expect(history).toBeVisible();
          await history.scrollIntoViewIfNeeded();
          await page.screenshot({ path: testInfo.outputPath(`admin-company-import-history-${viewport.width}.png`), fullPage: false });
        }
        const problems = await collectLayoutProblems(page);
        const { owner, known, unexpected } = splitKnownLayoutDebt(route.path, viewport.width, problems);
        if (known.length > 0) {
          console.warn(`[known-layout-debt:${owner}] ${route.path} @ ${viewport.width}px: ${known.join(", ")}`);
        }
        if (unexpected.length > 0) {
          failures.push(`${route.path} @ ${viewport.width}px: ${unexpected.join(", ")}`);
        }
      } finally {
        await context.close();
      }
    }
    expect(failures, failures.join("\n")).toEqual([]);
  });
}



for (const width of [390, 1440]) test(`기록에서 필터 밖 방문처 안내 후 같은 대상 다시 열기 ${width}px`, async ({ page }) => {
    page.setDefaultTimeout(12_000);
    await page.setViewportSize({ width, height: 900 });
    await test.step("합성 로그인", () => loginInContext(page.context(), "customer"));
    const lead = { ...historyLeads[0], id: "synthetic-history", businessName: "합성 방문처", address: "합성시 시험구", status: "신규 수집", isActive: true, isTargetIndustry: true };
    const entry = { id: "event-a", leadId: lead.id, businessName: lead.businessName, actionType: "call", createdAt: new Date().toISOString(), followUpAt: new Date().toISOString() };
    let excluded = false;
    const opened: string[] = [];
    await page.route("**/api/leads/permits**", route => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith("/actions")) opened.push(url.pathname);
      if (url.pathname !== "/api/leads/permits") return route.fulfill({ json: { actions: [] } });
      if (!url.searchParams.has("workflow")) excluded = Boolean(url.searchParams.get("industry"));
      return route.fulfill({ json: { leads: url.searchParams.has("industry") || url.searchParams.has("workflow") ? [] : [lead] } });
    });
    await page.route("**/api/mobile/my-sales-records", route => route.fulfill({ json: {
      recent: [entry], upcoming: [entry, { ...entry, id: "event-b", leadId: "other-scope", businessName: "합성 범위 밖" }], todayCount: 1, weekCount: 1,
    } }));
    const filter = async (index: number) => {
      await test.step("리드 탭 진입", () => page.goto("/mobile/leads", { waitUntil: "domcontentloaded" }));
      await expect(page).toHaveURL(/\/mobile\/leads$/);
      const list = page.locator("#lead-list");
      const toggle = list.getByRole("button", { name: "정렬·지역·업종 필터", exact: true });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const industry = list.locator('[aria-label="지역·업종"]:visible select[aria-label="업종"]');
      await expect(industry).toHaveCount(1);
      await industry.selectOption({ index });
      await expect.poll(() => excluded).toBe(index !== 0);
      await expect.poll(() => page.evaluate(() => Boolean(JSON.parse(localStorage.getItem("maju:mobile-lead-scope:v1") || "{}").industry))).toBe(index !== 0);
      await test.step("기록 탭 재진입", () => page.goto("/mobile/history", { waitUntil: "domcontentloaded" }));
      await expect(page).toHaveURL(/\/mobile\/history$/);
      await expect(row).toBeVisible();
    };
    const history = page.getByRole("region", { name: "내 영업 기록" });
    const row = history.getByRole("button", { name: /합성 방문처/ }).first();
    await test.step("업종 제외 및 저장", () => filter(1));
    await test.step("목록 밖 기록 클릭", () => row.click());
    await expect(history.getByRole("alert")).toContainText("현재 목록에서");
    await history.getByRole("button", { name: /합성 범위 밖/ }).click();
    await expect(history.getByRole("alert")).toBeVisible();
    expect(opened).toHaveLength(0);
    await test.step("업종 해제 및 저장", () => filter(0));
    await expect(history.locator("button:enabled").filter({ hasText: lead.businessName })).toHaveCount(2);
    await test.step("복원한 기록 클릭", () => row.click());
    await expect(page.getByRole("dialog", { name: "합성 방문처 컨택 기록", exact: true })).toBeVisible();
    await expect.poll(() => opened).toEqual(["/api/leads/permits/synthetic-history/actions"]);
});

for (const multiCompanyAccount of [true, false]) {
  test(`P-5 주문함 회사명에서 한 번에 회사 선택 · 390 · ${multiCompanyAccount ? "다회사" : "단일 회사"}`, async ({ browser }) => {
    test.setTimeout(600000);
    const app = await createTenantApp({ multiCompanyAccount });
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      await expect.poll(async () => {
        if (app.processHandle.exitCode !== null) throw new Error("격리 앱 기동 실패");
        return fetch(app.origin + "/store", { signal: AbortSignal.timeout(10000) }).then(async response => {
          await response.arrayBuffer();
          return response.status;
        }).catch(() => 0);
      }, { timeout: 180000, intervals: [1000, 2000] }).toBe(200);
      await authenticate(context, app.origin, tenantA);
      const page = await context.newPage();
      // 격리 개발 서버의 최초 컴파일을 클릭 응답 시간과 분리한다.
      for (const path of ["/api/customer/me", "/workspaces", "/orders"]) {
        const response = await context.request.get(app.origin + path, { timeout: 180000, maxRedirects: 0 });
        // Next는 스트리밍이 시작되면 200 문서에서 이동한다. 최종 목적지는 아래 실제 클릭으로 확인한다.
        expect(response.ok() || (response.status() === 307 && path === "/workspaces" &&
          !multiCompanyAccount && response.headers().location === "/dashboard")).toBe(true);
        await response.dispose();
      }
      const sessionReady = page.waitForResponse(response => response.url() === app.origin + "/api/customer/me" && response.ok(), { timeout: 150000 });
      await Promise.all([
        page.goto(app.origin + "/orders", { waitUntil: "domcontentloaded", timeout: 150000 }),
        sessionReady,
      ]);
      await expect(page.getByRole("heading", { name: "주문 관리", exact: true })).toBeVisible({ timeout: 60000 });
      // 주문함 초기 필터가 URL에 반영된 뒤 사용자 클릭을 시작한다.
      await expect(page).toHaveURL(url => url.pathname === "/orders" && url.searchParams.has("period"), { timeout: 60000 });
      const company = page.locator('aside a[href="/workspaces"]:visible');
      await expect(company).toHaveCount(1);
      await expect(company).toContainText("TENANT_A_company");
      await expect(company).toBeVisible();
      if (!multiCompanyAccount) {
        const dashboard = await context.request.get(app.origin + "/dashboard", { timeout: 180000, maxRedirects: 0 });
        expect(dashboard.ok()).toBe(true);
        await dashboard.dispose();
      }
      await company.click({ noWaitAfter: true });
      await page.waitForURL(app.origin + (multiCompanyAccount ? "/workspaces" : "/dashboard"), { waitUntil: "commit", timeout: 180000 });
      if (multiCompanyAccount) {
        await expect(page).toHaveURL(app.origin + "/workspaces", { timeout: 90000 });
        await expect(page.getByRole("heading", { name: "회사 선택", exact: true })).toBeVisible();
        await expect(page.getByRole("button", { name: / 나가기$/ })).toHaveCount(2);
        await expect(page.getByText("TENANT_B_company", { exact: true }).first()).toBeVisible();
      } else {
        await expect(page).toHaveURL(app.origin + "/dashboard", { timeout: 90000 });
        await expect(page.getByRole("heading", { name: "회사 선택", exact: true })).toHaveCount(0);
        await expect(page.getByText("TENANT_B_company", { exact: true })).toHaveCount(0);
        await expect(page.locator('aside a[href="/workspaces"]:visible')).toContainText("TENANT_A_company", { timeout: 60000 });
      }
    } finally {
      await context.close();
      await app.close();
    }
  });
}
