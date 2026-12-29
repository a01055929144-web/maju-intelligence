import { expect } from "@playwright/test";
import { test } from "./fixtures/leads-navigation-idle";

const storefront = {
  store: { title: "합성 공개 단가표", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 2, validUntil: "2099-12-31", priceAvailable: true, canOrder: false, deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0, 1, 2, 3, 4, 5, 6] }, nextDeliveryDate: null, selectedDeliveryDate: "2099-01-01", notice: "", marketPriceNotice: "", policy: { weekdays: [], holidays: [], cutoffDaysBefore: 1, cutoffTime: "22:00", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 }, lines: [{ key: "product", productId: "product", promotionId: null, name: "합성 미림", brand: "", spec: "18L", unit: "통", badge: "", taxType: "exempt", unitPrice: 1000, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
  orders: [], preferences: [], historyPage: 1, historyHasMore: false,
};


const api = "/api/store/benefits";
const scope = { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" };
const item = { id: "30000000-0000-4000-8000-000000000001", title: "합성 혜택", partnerLabel: "합성 제휴" };

for (const width of [390, 1440]) test(`매장 혜택 표시 후 상담 재시도 ${width}`, async ({ page, idleApp }) => {
  test.setTimeout(540000);
  await page.setViewportSize({ width, height: 900 });
  await expect.poll(async () => {
    try { return (await page.request.get(idleApp.origin + "/api/customer/me", { timeout: 8000 })).status(); }
    catch { return 0; }
  }, { timeout: 240000 }).toBe(401);
  const denied = await page.request.get(idleApp.origin + api, { params: scope, timeout: 120000 });
  expect(denied.status()).toBe(200);
  expect(await denied.json()).toEqual({ benefits: [] });
  const blocked = await page.request.post(idleApp.origin + api, { data: {
    ...scope, benefitId: item.id, eventKey: "40000000-0000-4000-8000-000000000001", kind: "consultation",
  } });
  expect(blocked.status()).toBe(404);
  const records = new Set<string>();
  const consultations: string[] = [];
  const calls: string[] = [];
  let enabled = true;
  await page.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== idleApp.origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    if (url.pathname === "/api/storefront") return route.fulfill({ json: {
      ...storefront, homeV2: true, ...scope, benefits: enabled ? [item] : [],
    } });
    if (url.pathname !== api) return route.fulfill({ json: {} });
    calls.push(req.method());
    if (req.method() === "GET") return route.fulfill({ json: { benefits: enabled ? [item] : [] } });
    const data = req.postDataJSON();
    expect(data.companyId).toBe(scope.companyId);
    expect(data.storeAccountId).toBe(scope.storeAccountId);
    expect(data.benefitId).toBe(item.id);
    expect(data.eventKey).toMatch(/^[a-f0-9-]{36}$/i);
    expect(["impression", "click", "consultation"]).toContain(data.kind);
    if (data.kind === "consultation") consultations.push(data.eventKey);
    const already = records.has(data.kind);
    records.add(data.kind);
    return route.fulfill({ json: { ok: true, already } });
  });
  const strip = page.getByRole("complementary", { name: "제휴 혜택" });
  async function home() {
    await page.goto(idleApp.origin + "/store?view=home#store-ads-on");
    await page.reload();
    await expect(page.getByText("다음 배송일:").first()).toBeVisible({ timeout: 60000 });
  }
  await home();
  await expect(strip.getByRole("link", { name: /합성 혜택/ })).toBeVisible();
  for (const fixture of ["store-ads-off", "store-ads-empty", "store-ads-out", "store-ads-pending", "store-ads-other-company"]) {
    enabled = false;
    calls.length = 0;
    await page.goto(idleApp.origin + "/store?view=home#" + fixture);
    await page.reload();
    await expect(page.getByText("다음 배송일:").first()).toBeVisible();
    await expect(strip).toHaveCount(0);
    expect(calls).toEqual([]);
  }
  enabled = true;
  await home();
  for (const already of [false, true]) {
    await strip.getByRole("link", { name: /합성 혜택/ }).click();
    await expect(page).toHaveURL(/\/store\/benefits\?/);
    const posted = page.waitForResponse(r => new URL(r.url()).pathname === api && r.request().method() === "POST" && r.request().postDataJSON().kind === "consultation");
    await page.getByRole("button", { name: "상담 신청", exact: true }).click();
    await page.getByRole("button", { name: "신청 확인", exact: true }).click();
    const result = await posted;
    expect(result.status()).toBe(200);
    expect((await result.json()).already).toBe(already);
    await expect(page.getByText(already ? /이미 신청함/ : /신청 완료/).first()).toBeVisible();
    if (!already) await home();
  }
  expect(consultations).toHaveLength(2);
  expect(records.has("consultation")).toBe(true);
});
