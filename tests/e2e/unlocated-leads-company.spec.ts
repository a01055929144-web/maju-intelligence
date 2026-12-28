import { expect } from "@playwright/test";
import { test } from "./fixtures/leads-navigation-idle";


const screen = "/admin/operations/unlocated-leads";
const api = "/api/admin/leads/fix-address";
const companyId = "00000000-0000-4000-8000-000000000001";
const otherCompany = "00000000-0000-4000-8000-000000000002";
const leadId = "30000000-0000-4000-8000-000000000001";
const otherId = "30000000-0000-4000-8000-000000000002";

for (const width of [390, 1440]) test(`일반 고객의 주소 수정 거부와 관리자 회사 경계 ${width}px`, async ({ page, idleApp, browser }) => {
  test.setTimeout(360000);
  const origin = idleApp.origin;
  const address = "합성 전용 시험로";
  await page.setViewportSize({ width, height: 900 });
  await page.route(url => url.origin !== origin, route => route.abort());
  await expect.poll(async () => {
    try { return (await page.request.get(origin + "/api/customer/me", { timeout: 5000 })).status(); }
    catch { return 0; }
  }, { timeout: 240000 }).toBe(401);
  expect((await page.request.post(origin + "/api/customer/login", {
    data: { email: "idle-owner@example.test", password: idleApp.password },
  })).status()).toBe(200);
  await page.goto(origin + screen);
  await expect(page.getByRole("button", { name: "주소 고치기" })).toHaveCount(0);
  const denied = await page.request.post(origin + api, { data: { companyId, leadId, address } });
  expect([401, 403]).toContain(denied.status());

  // A dedicated synthetic admin login must be configured on the isolated server.
  const admin = await browser.newContext({ viewport: { width, height: 900 } });
  try {
    const password = process.env.R13_LOCAL_ADMIN_PASSWORD;
    if (!password) throw new Error("Isolated synthetic admin login required");
    expect((await admin.request.post(origin + "/api/admin/login", {
      data: { email: "admin@example.test", password },
    })).ok()).toBeTruthy();
    const ui = await admin.newPage();
    await ui.route(url => url.origin !== origin, route => route.abort());
    const mismatch = await admin.request.post(origin + api, { data: { companyId, leadId: otherId, address } });
    expect([403, 404]).toContain(mismatch.status());
    const rows = [
      { id: leadId, companyId, businessName: "합성 가게 A", address: "합성 이전로" },
      { id: otherId, companyId: otherCompany, businessName: "합성 가게 B", address: "합성 별빛로" },
    ];
    const edits: object[] = [];
    await ui.route("**/api/admin/leads/**", route => {
      const request = route.request(), url = new URL(request.url());
      if (request.method() === "GET") return route.fulfill({ json: {
        companies: [{ id: companyId, name: "합성 A" }, { id: otherCompany, name: "합성 B" }],
        leads: rows.filter(row => row.companyId === url.searchParams.get("companyId")),
      } });
      if (url.pathname !== api || request.method() !== "POST") return route.abort();
      edits.push(request.postDataJSON());
      return route.fulfill({ json: { ok: true } });
    });
    await ui.goto(origin + screen);
    await expect(ui.getByRole("heading", { name: /위치.*리드/ }).first()).toBeVisible();
    await ui.getByRole("combobox", { name: /회사/ }).selectOption(companyId);
    const row = ui.getByRole("row").filter({ hasText: rows[0].businessName });
    await expect(row).toBeVisible();
    await expect(ui.getByText(rows[1].businessName, { exact: true })).toHaveCount(0);
    await row.getByRole("button", { name: "주소 고치기" }).click();
    await ui.getByRole("textbox", { name: /주소/ }).last().fill(address);
    await ui.getByRole("button", { name: "저장", exact: true }).click();
    await expect.poll(() => edits).toEqual([expect.objectContaining({ companyId, leadId, address })]);
  } finally {
    await admin.close();
  }
});
