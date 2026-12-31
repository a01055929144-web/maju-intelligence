import { expect, test } from "@playwright/test";

for (const width of [1440,1024,390]) {
  test(`store owner activation stays hidden while rollout is OFF at ${width}px`, async ({ browser }) => {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport: { width, height: width === 390 ? 844 : 900 } });
    const login = await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } });
    expect(login.ok()).toBeTruthy();
    const page = await context.newPage();
    await page.route("**/api/customer/me", (route) => route.fulfill({ json: {
      companyName: "CI 화면 점검 회사",
      features: { pricing: false, storeOrdering: false },
      session: { companyId: "10000000-0000-4000-8000-000000000001", companyMemberId: "40000000-0000-4000-8000-000000000001", name: "CI 대표", workspaceRole: "owner" }
    } }));
    await page.route("**/api/store/accounts/provision", (route) => route.fulfill({ status: 404, json: { message: "Not found" } }));
    await page.route("**/api/customers*", (route) => route.fulfill({ json: { customers: [], source: "supabase" } }));
    const ledger = "/crm/timeline?section=ledger";
    const listPath = "/crm/timeline?section=list";
    await page.goto(ledger, { waitUntil: "domcontentloaded" });
    await expect(page.locator("#customer-ledger-detail")).toBeVisible();
    const invite = page.getByRole("button", { name: "점주 초대", exact: true });
    await expect(invite).toHaveCount(0);
    const listLink = page.getByRole("link", { name: "목록", exact: true });
    await expect(listLink).toBeVisible();
    await expect(listLink).toHaveAttribute("href", listPath);
  await page.screenshot({path:'r25-proof/2790-'+width+'-before.png',animations:'disabled',fullPage:true});
    await listLink.click();
    await expect(page).toHaveURL(listPath);
    const list = page.locator("#customer-ledger-list");
    await expect(list).toBeVisible();
    const upload = list.getByRole("link", { name: "거래처 엑셀 올리기", exact: true });
    const history = list.getByRole("link", { name: "기존 가져오기 결과 확인", exact: true });
    await expect(upload).toBeVisible();
    await expect(upload).toHaveAttribute("href", "/customers/import");
    await expect(history).toBeVisible();
    await expect(history).toHaveAttribute("href", "/customers/data");
  await page.screenshot({path:'r25-proof/2790-'+width+'-after.png',animations:'disabled',fullPage:true});
    await expect(invite).toHaveCount(0);
    await upload.click();
    await expect(page).toHaveURL("/customers/import");
    await expect(page.getByRole("heading", { name: "거래처 표준 업로드", exact: true })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(listPath);
    await expect(list).toBeVisible();
    await expect(invite).toHaveCount(0);
    await history.click();
    await expect(page).toHaveURL("/customers/data");
    await expect(page.getByRole("heading", { name: "등록 작업", exact: true })).toBeVisible();
    await context.close();
  });
}
