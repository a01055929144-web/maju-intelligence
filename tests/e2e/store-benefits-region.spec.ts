import { expect } from "@playwright/test";
import { test } from "./fixtures/leads-navigation-idle";

const api = "/api/store/benefits";
const scope = { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" };
const item = { id: "30000000-0000-4000-8000-000000000001", title: "합성 혜택", partnerLabel: "합성 제휴" };

test("기본 OFF 매장 조회와 상담 기록 거절", async ({ idleApp, request }) => {
  test.setTimeout(540000);
  await expect.poll(async () => {
    try { return (await request.get(idleApp.origin + api, { params: scope, timeout: 90000 })).status(); }
    catch { return 0; }
  }, { timeout: 300000 }).toBe(200);
  expect(await (await request.get(idleApp.origin + api, { params: scope })).json()).toEqual({ benefits: [] });
  const result = await request.post(idleApp.origin + api, { data: {
    ...scope, benefitId: item.id, eventKey: "40000000-0000-4000-8000-000000000001", kind: "consultation",
  } });
  expect(result.status()).toBe(404);
  expect(await result.json()).toEqual({ ok: false });
});

for (const width of [390, 1440]) test(`매장 혜택 표시 후 상담 재시도 ${width}`, async ({ page, idleApp }) => {
  test.setTimeout(540000);
  await page.setViewportSize({ width, height: 900 });
  await page.route(url => url.origin !== idleApp.origin, route => route.abort());
  const strip = page.getByRole("complementary", { name: "제휴 혜택" });
  const home = async (fixture: string) => {
    await page.goto(idleApp.origin + "/store?view=home&fixture=" + fixture, { timeout: 150000 });
    await expect(page.getByRole("heading", { name: "홈", exact: true }).first()).toBeVisible({ timeout: 30000 });
  };
  // Positive control is required before any absence assertion.
  await home("store-ads-on");
  await expect(strip.getByRole("link", { name: /제휴 혜택 / })).toBeVisible();
  for (const fixture of ["store-ads-off", "store-ads-empty", "store-ads-out", "store-ads-pending", "store-ads-other-company"]) {
    const calls: string[] = [];
    page.on("request", track);
    function track(req: import("@playwright/test").Request) {
      if (new URL(req.url()).pathname === api) calls.push(req.method());
    }
    await home(fixture);
    await expect(strip).toHaveCount(0);
    expect(calls).toEqual([]);
    page.off("request", track);
  }
  await home("store-ads-on");
  for (const already of [false, true]) {
    await strip.getByRole("link", { name: /제휴 혜택 / }).click();
    await expect(page).toHaveURL(/\/store\/benefits\?/);
    const posted = page.waitForResponse(r => new URL(r.url()).pathname === api && r.request().method() === "POST" && r.request().postDataJSON().kind === "consultation");
    await page.getByRole("button", { name: "상담 신청", exact: true }).click();
    await page.getByRole("button", { name: "신청 확인", exact: true }).click();
    const result = await posted;
    expect(result.status()).toBe(200);
    expect((await result.json()).already).toBe(already);
    await expect(page.getByText(already ? /이미 신청함/ : /신청 완료/).first()).toBeVisible();
    if (!already) await home("store-ads-on");
  }
});
