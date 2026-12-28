import { expect, test } from "@playwright/test";

// Requires a disposable, loopback-only Next instance backed by synthetic data.
// The harness supplies isolated browser contexts through its normal login flow.
test.beforeEach(async ({ page, baseURL }) => {
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw new Error("Synthetic loopback required");
  await page.route(url => url.origin !== new URL(baseURL).origin, route => route.abort());
});

const screen = "/admin/operations/unlocated-leads";
const api = "/api/admin/leads/fix-address";

for (const width of [390, 1440]) test(`합성 위치 정리 회사 선택과 저장 ${width}px`, async ({ page, browser, baseURL }) => {
  await page.setViewportSize({ width, height: 900 });
  // The synthetic server issues ordinary sessions and supplies only generated rows.
  const seedResponse = await page.request.get("/__synthetic/unlocated-leads");
  expect(seedResponse.status()).toBe(200);
  const seed = await seedResponse.json();
  const customer = await browser.newContext({ baseURL, viewport: page.viewportSize()! });
  try {
    const login = await customer.request.post("/api/customer/login", { data: seed.customerLogin });
    expect(login.ok()).toBeTruthy();
    const customerPage = await customer.newPage();
    await customerPage.route(url => url.origin !== new URL(baseURL!).origin, route => route.abort());
    await customerPage.goto(screen);
    await expect(customerPage.getByText(seed.a.name, { exact: true })).toHaveCount(0);
    const denied = await customer.request.post(api, { data: seed.validEdit });
    expect([401, 403]).toContain(denied.status());
  } finally {
    await customer.close();
  }

  expect((await page.request.post("/api/admin/login", { data: seed.adminLogin })).ok()).toBeTruthy();
  await page.goto(screen);
  await expect(page.getByRole("heading", { name: /위치.*리드/ }).first()).toBeVisible();
  await page.getByRole("combobox", { name: /회사/ }).selectOption(seed.a.companyId);
  const row = page.getByRole("row").filter({ hasText: seed.a.name });
  await expect(row).toBeVisible();
  await expect(page.getByText(seed.b.name, { exact: true })).toHaveCount(0);
  const mismatch = await page.request.post(api, { data: { ...seed.validEdit, leadId: seed.b.id } });
  expect([403, 404]).toContain(mismatch.status());
  const state = async () => {
    const response = await page.request.get("/__synthetic/unlocated-leads/state");
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  expect(await state()).toEqual(seed.initial);
  await row.getByRole("button", { name: "주소 고치기" }).click();
  await page.getByRole("textbox", { name: /주소/ }).last().fill(seed.validEdit.address);
  const saved = page.waitForResponse(response => new URL(response.url()).pathname === api && response.request().method() === "POST");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  expect((await saved).ok()).toBeTruthy();
  await expect.poll(state).toEqual({ ...seed.initial, a: { ...seed.initial.a, address: seed.validEdit.address }, auditCount: 1 });
});
