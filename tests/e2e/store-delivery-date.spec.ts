import { expect, test, type Page } from "@playwright/test";
import { openDeliveryCalendar } from "./delivery-day";
import { deliveryDayState, deliveryGuide, kstDateTime, nextDeliveryDate, ORDER_HORIZON_DAYS, type DeliveryPolicy } from "../../domains/order/order-rules";

// CX-145 P1-1: 장바구니 배송일 — 홍곱창 규칙(월~토 배송, D일 23:59까지 주문하면 D+1 배송)을 모바일 390에서 시계를 고정해 확인한다.
const policyBase: DeliveryPolicy = { weekdays: [1, 2, 3, 4, 5, 6], cutoffDaysBefore: 1, cutoffTime: "23:59", minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0, holidays: [] };
const productId = "50000000-0000-4000-8000-000000000150";

type DeliveryScenario = { missingDefault?: boolean; selectedDate?: string; noDays?: boolean; failDate?: string; pricedDate?: string };

async function setup(page: Page, at: string, holidays: DeliveryPolicy["holidays"] = [], withOpenOrder = false, mobileOrderPages = false, failFirst = false, scenario: DeliveryScenario = {}) {
  const now = new Date(`${at}+09:00`);
  const policy = { ...policyBase, holidays };
  const placed: Array<Record<string, unknown>> = [];
  let failedOnce = false;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(now);
  const order = { id: "synthetic-order", deliveryDate: "", status: "submitted", knownTotal: 2200, requestMemo: "", marketPricePending: false, submittedAt: now.toISOString(), revision: 1, authorLabel: "합성 점주 · 점주",
    lines: [{ product_id: productId, promotion_id: null, product_name: "합성 양파", quantity: 1, sales_unit: "봉", specification: "", tax_type: "exempt", unit_price: 2200, total_amount: 2200 }] };
  await page.route("**/api/storefront", route => {
    const input = route.request().postDataJSON();
    if (route.request().method() === "PUT") {
      if (failFirst && !failedOnce) { failedOnce = true; return route.fulfill({ status: 500, json: { message: "합성 접수 실패" } }); }
      placed.push(input);
      expect(deliveryDayState(String(input.deliveryDate), policy, now).ok).toBe(true);
      order.deliveryDate = String(input.deliveryDate);
      return route.fulfill({ json: { id: order.id } });
    }
    if (input.deliveryDate && input.deliveryDate === scenario.failDate) return route.fulfill({ status: 500, json: { message: "합성 배송일 가격 조회 실패" } });
    const next = scenario.noDays ? null : nextDeliveryDate(policy, now);
    const selected = typeof input.deliveryDate === "string" ? input.deliveryDate : scenario.missingDefault ? "" : scenario.selectedDate ?? next ?? kstDateTime(now).date;
    const unitPrice = selected === scenario.pricedDate ? 3300 : 2200;
    return route.fulfill({ json: { store: { title: "합성 주문", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: "합성 주소", version: 1, validUntil: "2099-12-31", priceAvailable: true,
      canOrder: !scenario.noDays && Boolean(selected) && deliveryDayState(selected, policy, now).ok, nextDeliveryDate: next, selectedDeliveryDate: selected,
      // 서버가 계산해 내려주는 날짜 상태·안내(화면은 계산하지 않는다)
      deliveryGuide: deliveryGuide(policy, now).text,
      deliveryDays: Array.from({ length: ORDER_HORIZON_DAYS + 1 }, (_, offset) => {
        const date = new Date(Date.parse(`${kstDateTime(now).date}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
        const state = scenario.noDays ? { ok: false as const, reason: "holiday" as const } : deliveryDayState(date, policy, now);
        return state.ok ? { date, ok: true } : { date, ok: false, reason: state.reason };
      }), notice: "", marketPriceNotice: "", policy,
      lines: [{ key: `${productId}:`, productId, promotionId: null, name: "합성 양파", category: "농산", brand: "", spec: "", unit: "봉", badge: "", taxType: "exempt", unitPrice, priceIncludesTax: false, isMarketPrice: false, remaining: null, maximumQuantity: null, recentDispatchPrice: null, recentDispatchDate: null }] },
      orders: withOpenOrder ? [{ ...order, id: "open-order", deliveryDate: selected, authorLabel: "합성 직원 · 직원", lines: ["합성 양파", "합성 대파"].map((name, index) => ({ product_id: `open-${index}`, promotion_id: null, product_name: name, quantity: index + 2, sales_unit: "봉", unit_price: 1000, total_amount: (index + 2) * 1000 })) }] : placed.length ? [order] : [], ...(withOpenOrder ? { oneOrderPerDay: true } : {}), mobileOrderPages, preferences: [], historyPage: 1, historyHasMore: false } });
  });
  await page.goto("/store?view=order#synthetic-delivery");
  return { placed };
}

test("CX-145 P1-1 22시대 주문 → 내일(11/26 목) 배송이 기본, 금액이 보이고 주문 성공", async ({ page }) => {
  const { placed } = await setup(page, "2026-11-25T22:29:00");
  await expect(page.getByTestId("delivery-guide")).toHaveText("오늘 주문하면 내일 배송 (밤 11:59 마감)");
  await expect(page.getByTestId("delivery-date")).toHaveText("11/26(목)");
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await expect(page.getByTestId("cart-line-amount")).toHaveText("2,200원 × 1 = 2,200원");
  await expect(page.getByTestId("cart-summary")).toContainText("2,200원");
  await expect(page.getByRole("button", { name: "후결제로 주문 신청", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("heading", { name: "주문 내역", exact: true })).toBeVisible();
  expect(placed).toHaveLength(1);
  expect(placed[0].deliveryDate).toBe("2026-11-26");
});

test("CX-145 P1-1 자정 이후(11/26 00:10)는 마감이 다시 열려 11/27 배송", async ({ page }) => {
  await setup(page, "2026-11-26T00:10:00");
  await expect(page.getByTestId("delivery-guide")).toHaveText("오늘 주문하면 내일 배송 (밤 11:59 마감)");
  await expect(page.getByTestId("delivery-date")).toHaveText("11/27(금)");
});

test("CX-145 P1-1 토요일 밤은 일요일 배송 없음 → 월요일, 마감 후 문구", async ({ page }) => {
  await setup(page, "2026-11-28T22:00:00");
  await expect(page.getByTestId("delivery-guide")).toHaveText("오늘 주문하면 모레 배송 (11/29(일) 밤 11:59 마감)");
  await expect(page.getByTestId("delivery-date")).toHaveText("11/30(월)");
  await openDeliveryCalendar(page);
  await expect(page.locator('[data-day="2026-11-29"]')).toBeDisabled();
});

test("CX-145 P1-1 휴무일·마감 지난 날·배송 없는 날은 고를 수 없고 이유가 보이며, 달력으로 다른 날짜를 골라 주문", async ({ page }) => {
  const { placed } = await setup(page, "2026-11-25T22:29:00", [{ kind: "date", date: "2026-11-27" }]);
  await expect(page.getByTestId("delivery-date")).toHaveText("11/26(목)");
  const cell = (day: string) => page.locator(`[data-day="${day}"]`);
  await openDeliveryCalendar(page);
  await expect(cell("2026-11-25")).toBeDisabled(); await expect(cell("2026-11-25")).toContainText("마감");
  await expect(cell("2026-11-27")).toBeDisabled(); await expect(cell("2026-11-27")).toContainText("휴무");
  await expect(cell("2026-11-29")).toBeDisabled(); await expect(cell("2026-11-29")).toContainText("배송 없음");
  expect((await cell("2026-11-28").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await cell("2026-11-28").click();
  await expect(page.getByTestId("delivery-date")).toHaveText("11/28(토)");
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await page.getByRole("button", { name: "후결제로 주문 신청", exact: true }).click();
  await expect(page.getByRole("heading", { name: "주문 내역", exact: true })).toBeVisible();
  expect(placed).toHaveLength(1);
  expect(placed[0].deliveryDate).toBe("2026-11-28");
});

test("CX-145 P1-1 버튼이 꺼질 때는 이유를 한 줄로 보여 준다", async ({ page }) => {
  await setup(page, "2026-11-25T22:29:00");
  await expect(page.getByTestId("submit-disabled-reason")).toHaveText("품목을 담아 주세요.");
  await expect(page.getByRole("button", { name: "후결제로 주문 신청", exact: true })).toBeDisabled();
});

test("PC 3단계 주문은 실패 때 확인을 유지하고 성공 뒤 내역만 보인다", async ({ page }) => {
  const { placed } = await setup(page, "2026-11-25T22:29:00", [], false, true, true);
  await page.setViewportSize({ width: 1440, height: 900 });
  const cart = page.getByRole("complementary", { name: "장바구니" });
  await expect(cart).toBeVisible();
  await expect(page.getByRole("region", { name: "주문 요약" })).toBeHidden();
  const primary = cart.getByRole("button", { name: "주문 확인으로" });
  await expect(primary).toHaveCount(1);
  await expect(primary).toBeDisabled();
  await expect(page.getByTestId("submit-disabled-reason")).toHaveText("품목을 담아 주세요.");
  await page.getByRole("button", { name: "격자형", exact: true }).click();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await expect(primary).toBeEnabled();
  await primary.click();
  const confirm = page.getByRole("region", { name: "주문 확인" });
  await expect(confirm).toContainText("합성 양파 · 1봉");
  await confirm.getByRole("button", { name: "주문 접수" }).click();
  await expect(page.getByText("합성 접수 실패", { exact: true })).toBeVisible();
  await expect(confirm).toContainText("합성 양파 · 1봉");
  await confirm.getByRole("button", { name: "주문 접수" }).click();
  await expect(page.getByRole("heading", { name: "주문 내역", exact: true })).toBeVisible();
  await expect(confirm).toHaveCount(0);
  expect(placed).toHaveLength(1);
});

// F3·U4·U5 (관제탑 11/30): 하단 고정 바, 접힌 배송일 달력, 이미 주문된 품목 구분 — PC 1440·390
for (const width of [1440, 390]) test(`F3·U4·U5 하단 고정 바·배송일 한 줄·이미 주문된 품목 (${width}px)`, async ({ page }) => {
  const { placed } = await setup(page, "2026-11-25T22:29:00", [], true);
  await page.setViewportSize({ width, height: 800 });
  // U4: 달력은 접혀 있고 한 줄 "11/26(목) [변경]"
  await expect(page.getByTestId("delivery-date")).toHaveText("11/26(목)");
  await expect(page.locator("[data-day]")).toHaveCount(0);
  await page.getByRole("button", { name: "배송일 변경" }).click();
  await expect(page.locator('[data-day="2026-11-28"]')).toBeVisible();
  await page.getByRole("button", { name: "배송일 변경" }).click();
  await expect(page.locator("[data-day]")).toHaveCount(0);
  // U5: 이미 주문된 2품목이 위에, 새로 담는 품목은 따로
  const existing = page.getByTestId("open-order-lines");
  await expect(existing).toContainText("이미 주문된 2품목");
  await expect(existing).toContainText("합성 대파 · 3봉");
  if (width === 1440) await page.getByRole("button", { name: "격자형", exact: true }).click();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await expect(page.getByText("새로 담는 품목", { exact: true })).toBeVisible();
  // F3: 하단 고정 바의 합계·장바구니와 화면 크기별 단일 주문 행동
  const cartSummary = width === 1440
    ? page.getByRole("complementary", { name: "장바구니" })
    : page.getByRole("region", { name: "주문 요약" });
  await expect(cartSummary).toContainText(width === 1440 ? "확정된 품목 합계" : "1품목 · 합계");
  await expect(cartSummary).toBeInViewport();
  if (width === 1440) expect((await cartSummary.boundingBox())!.width).toBeGreaterThanOrEqual(320);
  await expect(page.getByLabel("합성 양파 장바구니 수량", { exact: true })).toHaveText("1");
  const remove = page.getByRole("button", { name: "합성 양파 장바구니에서 빼기", exact: true });
  expect((await remove.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByRole("button", { name: "합성 양파 장바구니 수량 더하기" }).click();
  await expect(page.getByTestId("cart-line-amount")).toHaveText("2,200원 × 2 = 4,400원");
  await page.getByRole("button", { name: "합성 양파 장바구니 수량 덜기" }).click();
  await remove.click();
  await expect(cartSummary).toContainText(width === 1440 ? "품목을 담아 주세요." : "0품목");
  const orderAction = width === 1440
    ? page.getByRole("button", { name: "후결제로 주문 신청", exact: true })
    : cartSummary.getByRole("button", { name: "주문하기" });
  await expect(orderAction).toBeDisabled();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  await orderAction.click();
  await expect(page.getByRole("heading", { name: "주문 내역", exact: true })).toBeVisible();
  expect(placed).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});


async function enterDateConfirmation(page: Page, width: number) {
  if (width === 1440) await page.getByRole("button", { name: "격자형", exact: true }).click();
  await page.getByRole("button", { name: "합성 양파 수량 늘리기" }).click();
  if (width === 390) await page.getByRole("button", { name: "장바구니", exact: true }).click();
  await page.getByRole("button", { name: "주문 확인으로", exact: true }).click();
  return page.getByRole("region", { name: "주문 확인", exact: true });
}

for (const width of [1440, 390]) test(`CX-150 B 확인 단계 가능일·가격 재조회·카트 유지 (${width}px)`, async ({ page }, info) => {
  const scenario: DeliveryScenario = { missingDefault: width === 390, selectedDate: width === 1440 ? "2026-11-30" : undefined, pricedDate: "2026-11-28" };
  const { placed } = await setup(page, "2026-11-25T22:29:00", [{ kind: "date", date: "2026-11-27" }], true, true, false, scenario);
  await page.setViewportSize({ width, height: 900 });
  await expect(page.getByRole("button", { name: "배송일 변경", exact: true })).toHaveCount(0);
  const confirm = await enterDateConfirmation(page, width);
  await expect(confirm.getByTestId("delivery-guide")).toContainText("내일");
  const choices = confirm.getByRole("group", { name: "가까운 배송 가능일" });
  await expect(choices.getByRole("button")).toHaveCount(4);
  await expect(choices.getByRole("button", { name: width === 390 ? "11/26(목)" : "11/30(월)", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(choices.getByRole("button", { name: "11/27(금)", exact: true })).toHaveCount(0);
  await expect(confirm.locator("[data-day]")).toHaveCount(0);
  await expect(confirm).toContainText("주문에 합쳐집니다");
  await expect(confirm).toContainText("합계 2,200원");
  await page.screenshot({ path: info.outputPath(`cx150-confirm-before-${width}.png`), fullPage: true });
  await choices.getByRole("button", { name: "11/28(토)", exact: true }).click();
  await expect(choices.getByRole("button", { name: "11/28(토)", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(confirm).toContainText("합계 3,300원");
  await expect(confirm.getByRole("button", { name: "주문 접수", exact: true })).toBeEnabled();
  await expect(confirm.getByRole("button", { name: "배송일 변경", exact: true })).toHaveText("달력에서 찾기");
  await confirm.getByRole("button", { name: "배송일 변경", exact: true }).click();
  await expect(confirm.locator('[data-day="2026-11-27"]')).toBeDisabled();
  await expect(confirm.locator('[data-day="2026-11-27"]')).toContainText("휴무");
  await confirm.locator('[data-day="2026-11-30"]').click();
  await expect(confirm).toContainText("합계 2,200원");
  await expect(confirm.getByText("11/30(월)", { exact: true })).toHaveCount(2);
  await expect(confirm.locator("[data-day]")).toHaveCount(0);
  await page.screenshot({ path: info.outputPath(`cx150-confirm-after-${width}.png`), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  expect(placed).toHaveLength(0);
});

for (const noDays of [false, true]) test(`CX-150 B 390 조회실패/유효일 없음 차단 (${noDays ? "no-days" : "price-failure"})`, async ({ page }) => {
  const scenario: DeliveryScenario = {};
  const { placed } = await setup(page, "2026-11-25T22:29:00", [], false, true, false, scenario);
  const confirm = await enterDateConfirmation(page, 390);
  scenario.noDays = noDays;
  scenario.failDate = noDays ? undefined : "2026-11-27";
  await confirm.getByRole("button", { name: "11/27(금)", exact: true }).click();
  await expect(confirm.getByRole("button", { name: "주문 접수", exact: true })).toBeDisabled();
  if (noDays) {
    await expect(confirm.getByRole("group", { name: "가까운 배송 가능일" }).getByRole("button")).toHaveCount(0);
    await expect(confirm).toContainText("지금은 주문할 수 있는 배송일이 없습니다");
  } else await expect(page.getByText("합성 배송일 가격 조회 실패", { exact: true })).toBeVisible();
  expect(placed).toHaveLength(0);
});
