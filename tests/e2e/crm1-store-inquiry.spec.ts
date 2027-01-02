import { expect, test } from "@playwright/test";
import { expectCrmInbox, expectCrmTimeline } from "./fixtures/crm-frame-parity";

for (const width of [390, 1440]) test(`CRM1 문의 후보를 다시 확인하고 명시적으로만 연결 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const item = { id: "demo", store_name: "합성 매장", status: "new", created_at: "2027-01-01T00:00:00Z", phoneMasked: "" };
  const writes: string[] = [];
  let candidate = false, linked = false, note = "";
  await page.route("**/api/public/store-inquiries**", route => route.fulfill({ json: { inquiries: [item], count: 1,
    history: [{ at: item.created_at, actor: "합성 담당", status: "new" }] } }));
  const registrations: string[] = [];
  await page.route("**/api/leads/permits**", route => { registrations.push(route.request().method()); return route.abort(); });
  await page.route("**/api/crm/subjects/store-inquiry/demo", route => {
    const method = route.request().method();
    if (method !== "GET") writes.push(method);
    if (method === "PUT") {
      expect(route.request().postDataJSON()).toEqual({ leadId: "mock", consent: true, method: "suggested_confirmed" });
      linked = true;
    }
    if (method === "POST") note = route.request().postDataJSON().body;
    if (method === "DELETE") linked = false;
    return route.fulfill({ json: { enabled: true, ok: true, link: linked ? { id: "demo-link", leadId: "mock" } : null,
      candidates: candidate ? [{ id: "mock", kind: "lead", reason: "owner", name: "합성 후보" }] : [],
      notes: note ? [{ id: "memo", body: note, createdAt: item.created_at }] : [] } });
  });
  await page.goto("/partners/inquiries");
  const detail = await expectCrmInbox(page, item.store_name);
  await page.getByRole("button", { name: "처리 이력" }).click();
  await expectCrmTimeline(detail, "합성 담당", "새 문의");
  await page.getByRole("button", { name: "리드로 만들기" }).click();
  const confirm = page.getByRole("button", { name: "등록 확인" });
  await expect(confirm).toBeDisabled();
  await page.getByLabel("업종", { exact: true }).fill("합성 업종");
  await expect(confirm).toBeDisabled();
  await page.getByLabel("매장 주소", { exact: true }).fill("합성 지역");
  candidate = true;
  await confirm.click();
  await page.getByRole("radio").check();
  expect(writes).toEqual([]);
  expect(registrations).toEqual([]);
  await page.getByRole("button", { name: "선택한 대상에 연결" }).click();
  await page.getByRole("button", { name: "연결 해제" }).click();
  await page.getByRole("radio").waitFor();
  await page.locator("textarea").fill("합성 메모");
  await page.getByRole("button", { name: "메모 저장" }).click();
  await expect(page.getByText("합성 메모", { exact: true })).toBeVisible();
  expect(writes).toEqual(["PUT", "DELETE", "POST"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
