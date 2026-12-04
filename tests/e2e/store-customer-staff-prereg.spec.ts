import { expect, test } from "@playwright/test";

const customerId = "20000000-0000-4000-8000-000000000001";

for (const width of [1440, 390]) test(`customer preregisters store staff at ${width}px`, async ({ browser }) => {
  const context = await browser.newContext({ baseURL: `http://127.0.0.1:${process.env.PLAYWRIGHT_PORT || "3100"}`, viewport: { width, height: 900 } });
  expect((await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const page = await context.newPage();
  await page.route("**/api/customer/me", route => route.fulfill({ json: { companyName: "합성 유통사", features: { pricing: false, storeOrdering: false },
    session: { companyId: "10000000-0000-4000-8000-000000000001", companyMemberId: "40000000-0000-4000-8000-000000000001", name: "합성 담당", workspaceRole: "owner" } } }));
  await page.route(/\/api\/customers(\?|$)/, route => route.fulfill({ json: { source: "supabase", customers: [{
    id: customerId, customerName: "합성 매장", address: "서울 합성로 1", businessNumber: "1234567890", businessStatus: "정상",
    deliveryKm: 0, deliveryManager: "", grade: "C", industry: "", lastOrderDays: 0, loadingPosition: "", memoCount: 0,
    monthlyRevenue: 0, phone: "", region: "서울", representativeName: "", visitCount: 0 }] } }));
  let ownerRegistered = false;
  await page.route(`**/api/customers/${customerId}/owner-mobile`, route => {
    if (route.request().method() === "PUT") {
      expect(route.request().postDataJSON()).toEqual({ ownerMobile: "010-1111-2222" });
      ownerRegistered = true;
    }
    return route.fulfill({ json: { registered: ownerRegistered, last4: ownerRegistered ? "2222" : null, notices: [] } });
  });
  let invites: Array<{ id: string; displayName: string; phoneLast4: string; expiresAt: string; status: string }> = [];
  await page.route(`**/api/customers/${customerId}/store-staff-invites`, route => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({ displayName: "합성 직원", phone: "010-1234-5678" });
      invites = [{ id: "30000000-0000-4000-8000-000000000001", displayName: "합성 직원", phoneLast4: "5678", expiresAt: "2099-01-01T00:00:00Z", status: "pending" }];
      return route.fulfill({ json: { inviteUrl: `https://store.example.test/store/member-invite#${"a".repeat(43)}`, expiresAt: "2099-01-01T00:00:00Z" } });
    }
    return route.fulfill({ json: { storeReady: false, invites } });
  });
  await page.goto(`/crm/timeline?section=ledger&customerId=${customerId}`);
  const ownerCard = page.getByRole("region", { name: "점주 휴대폰" });
  await expect(ownerCard).toBeVisible();
  await ownerCard.getByLabel("점주 휴대폰").fill("010-1111-2222");
  await ownerCard.getByRole("button", { name: "저장" }).click();
  await expect(ownerCard).toContainText("등록됨 (010-****-2222)");
  const card = page.getByRole("region", { name: "매장 직원 사전 등록" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("점주가 매장을 먼저 개통해야");
  await card.getByLabel("직원 이름").fill("합성 직원");
  await card.getByLabel("직원 휴대폰").fill("010-1234-5678");
  await card.getByRole("button", { name: "직원 등록·초대" }).click();
  await expect(card).toContainText("휴대폰 끝 5678 · 초대 대기");
  await expect(card.getByRole("button", { name: "링크 복사" })).toBeVisible();
  if (width === 390) {
    expect((await card.getByRole("button", { name: "직원 등록·초대" }).boundingBox())?.height).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 3)).toBe(true);
  }
  await context.close();
});
