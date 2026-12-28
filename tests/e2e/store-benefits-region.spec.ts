import { expect, test } from "@playwright/test";

// Requires a disposable, loopback-only Next instance backed by synthetic data.
// The harness supplies isolated browser contexts through its normal login flow.
test.beforeEach(async ({ page, baseURL }) => {
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw new Error("Synthetic loopback required");
  await page.route(url => url.origin !== new URL(baseURL).origin, route => route.abort());
});

const api = "/api/store/benefits";
for (const scenario of ["on", "off", "out", "pending", "other-company"]) {
  test(`합성 매장 혜택 ${scenario}`, async ({ page }) => {
    // Each scenario must expose its server-side seed and persisted counts on loopback.
    const fixture = "store-ads-" + scenario;
    const state = async () => {
      const response = await page.request.get("/__synthetic/" + fixture);
      expect(response.status()).toBe(200);
      return response.json();
    };
    const seed = await state();
    expect(seed.scenario).toBe(scenario);
    expect(seed.consultations).toBe(0);
    let reads = 0;
    page.on("request", req => {
      if (new URL(req.url()).pathname === api && req.method() === "GET") reads++;
    });
    await page.goto("/store?view=home&fixture=" + fixture);
    await expect(page.getByTestId("store-screen-name")).toHaveText("홈");
    const strip = page.getByRole("complementary", { name: "제휴 혜택" });
    if (scenario !== "on") {
      await expect(strip).toHaveCount(0);
      await expect(page.getByText(seed.title, { exact: true })).toHaveCount(0);
      if (scenario === "off" || scenario === "out") expect(reads).toBe(0);
      const response = await page.request.get(api, { params: seed.scope });
      if (scenario === "other-company") expect([401, 403, 404]).toContain(response.status());
      else expect((await response.json()).benefits).toEqual([]);
      expect((await state()).consultations).toBe(0);
      return;
    }
    await strip.getByRole("link", { name: "제휴 혜택 " + seed.partnerLabel + " " + seed.title }).click();
    await expect(page).toHaveURL(/\/store\/benefits\?/);
    const posted = page.waitForResponse(r => new URL(r.url()).pathname === api &&
      r.request().method() === "POST" && r.request().postDataJSON().kind === "consultation");
    await page.getByRole("button", { name: "상담 신청", exact: true }).click();
    await page.getByRole("button", { name: /확인|신청하기/ }).last().click();
    const first = await posted;
    expect(first.status()).toBe(200);
    expect((await first.json()).already).toBeFalsy();
    const retry = await page.request.post(api, { data: first.request().postDataJSON() });
    expect(retry.status()).toBe(200);
    expect((await retry.json()).already).toBe(true);
    expect((await state()).consultations).toBe(1);
  });
}
