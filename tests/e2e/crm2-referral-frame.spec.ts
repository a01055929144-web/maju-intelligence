import { expect } from "@playwright/test";
import { expectCrmInbox, expectCrmTimeline } from "./fixtures/crm-frame-parity";
import { company, test } from "./fixtures/leads-navigation-idle";

for (const width of [390, 1440]) test(`CRM2 받은 상담 선택과 요청 이력 ${width}`, async ({ page, idleApp }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width, height: 900 });
  const { origin, password } = idleApp;
  await expect.poll(async () => {
    try { return (await page.request.get(origin + "/api/customer/me", { timeout: 5000 })).status(); }
    catch { return 0; }
  }, { timeout: 120_000 }).toBe(401);
  const login = await page.request.post(origin + "/api/customer/login", {
    data: { email: "idle-owner@example.test", password },
  });
  expect(login.ok()).toBeTruthy();

  const store = "합성 상담점";
  const at = "2027-01-01T00:00:00Z";
  await page.route("**/api/partner-referrals", route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { enabled: true, referrals: [{
      id: "demo", store_name: store, category: "ads", source_company_id: "issuer",
      target_company_id: company, status: "sent", consent_at: at, updated_at: at,
      due_at: "2099-01-02T00:00:00Z", assignee: null, refused_at: null, relationship_ended_at: null,
    }] } });
  });
  await page.route("**/api/crm/subjects/partner-referral/demo", route =>
    route.fulfill({ status: 404, json: { enabled: false } }));
  await page.goto(origin + "/partners/referrals");
  const detail = await expectCrmInbox(page, store);
  await expectCrmTimeline(detail, "매장", "상담 요청");
});
