import { expect, test } from "@playwright/test";

const order = (id: string, customerName: string, revision = 1) => ({
  id, customerName, deliveryAddress: "서울 송파구 합성로 1 101호", orderedBy: "합성 점주 · 점주",
  deliveryDate: "2026-11-12", status: "submitted", knownTotal: 1234567, hasMarketPrice: true,
  supplyAmount: 1122334, taxAmount: 112233, loadingPosition: "뒷문 냉장고 옆", recipientPhoneLast4: "5678", deliveryPasswordSet: true,
  requestMemo: "뒷문 냉장고 옆에 놓아 주세요. 오전 10시 전 도착 부탁드립니다.", submittedAt: "2026-11-10T01:00:00Z", updatedAt: "2026-11-10T01:00:00Z", revision,
  lines: [{ name: "합성 대용량 냉동 감자튀김 슈스트링", spec: "2.5kg×4입", unit: "박스", quantity: 3, unitPrice: 30000, supply: 89091, tax: 8909, total: 98000, marketPrice: false, promotion: true },
    { name: "합성 시세 채소", spec: "", unit: "kg", quantity: 5, unitPrice: null, supply: null, tax: null, total: null, marketPrice: true, promotion: false }],
});
const login = async (page: import("@playwright/test").Page) =>
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

for (const width of [1440, 390]) test(`current confirmed document receipt is scoped to the selected order at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const confirmedAt = "2026-12-03T16:05:00Z";
  const receipt = { status: "confirmed", confirmedAt };
  const documents = [
    { status: "confirmed", number: "S-1", receipt },
    { status: "confirmed", number: "S-2", receipt: { ...receipt, status: "disputed" } },
    { status: "confirmed", number: "S-3" },
    { status: "draft", number: "S-4", receipt },
    { status: "unlinked" },
  ];
  const items = documents.map((orderDocument, index) => ({ ...order(`receipt-${index}`, `합성 수령 매장 ${index + 1}`), orderDocument }));
  let writes = 0;
  await page.route("**/api/customer/order-quantity-controls", route => route.fulfill({ json: { enabled: false } }));
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/orders*", route => {
    if (route.request().method() !== "GET") { writes++; return route.abort(); }
    return route.fulfill({ json: { items, statusCounts: { submitted: items.length }, hasMore: false } });
  });
  await page.goto("/orders", { timeout: 60_000 });
  const status = page.getByTestId("store-receipt-status");
  const periods = page.getByRole("group", { name: "조회 기간" });
  await expect(periods).toBeVisible();
  await expect(page.getByText("합성 수령 매장 1", { exact: true }).first()).toBeVisible();
  await info.attach(`orders-${width}`, { body: await page.screenshot(), contentType: "image/png" });
  if (width === 390) {
    const picker = page.getByRole("combobox", { name: "상세를 볼 주문" });
    await expect(picker).toBeInViewport();
    await picker.selectOption({ index: 2 });
    await expect(page.getByRole("button", { name: "상세 보기", exact: true }).first()).toBeEnabled();
    await picker.selectOption({ index: 0 });
    expect(await periods.evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
    for (const button of await periods.getByRole("button").all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(button).toHaveCSS("font-size", "15px");
    }
  }
  for (let index = 0; index < items.length; index++) {
    await page.getByRole("button", { name: items[index].customerName, exact: true }).click();
    await page.getByRole("tab", { name: /^상태 이력/ }).click();
    if (index < 2) {
      await expect(status).toHaveText(`매장 수령 · ${index === 0 ? "수량 맞음 확인됨" : "수량 다름 신고됨"} · ${new Date(confirmedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" })}`);
      await expect(status).toBeVisible();
      expect(await status.evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
      await status.scrollIntoViewIfNeeded();
      await page.screenshot({ path: info.outputPath(`receipt-${index}-${width}.png`), fullPage: true });
    } else await expect(status).toHaveCount(0);
    await page.getByRole("button", { name: "닫기", exact: true }).click();
    await expect(status).toHaveCount(0);
  }
  expect(writes).toBe(0);
});

for (const width of [1440, 390]) test(`F3 quantity hold accelerates, cancels and preserves add-lines retries at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.install();
  await login(page);
  let enabled = false;
  let releasePost: (() => void) | undefined;
  const posts: Array<{ idempotencyKey: string; lines: Array<{ productId: string; quantity: number }> }> = [];
  await page.route("**/api/customer/order-quantity-controls", route => route.fulfill({ json: { enabled } }));
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/orders*", async route => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body).toMatchObject({ action: "add_lines", orderId: "o1", revision: 2, lines: [{ productId: "p1", quantity: 3 }] });
      posts.push(body);
      if (posts.length === 1) {
        await new Promise<void>(resolve => { releasePost = resolve; });
        return route.fulfill({ status: 503, json: { message: "합성 준비 중. 같은 내용으로 다시 시도해 주세요." } });
      }
      return route.fulfill({ json: { result: { reopened: true } } });
    }
    if (new URL(route.request().url()).searchParams.get("action") === "products")
      return route.fulfill({ json: { items: [{ id: "p1", name: "합성 양파", spec: "1kg", unit: "봉" }] } });
    return route.fulfill({ json: { items: [{ ...order("o1", "합성 가속 매장", 2), status: "received", needsReconfirm: false }], statusCounts: { received: 1 }, hasMore: false } });
  });
  const pick = async () => {
    await page.getByRole("button", { name: "품목 추가", exact: true }).click();
    await page.getByLabel("추가할 품목 검색").fill("양파");
    await page.getByRole("button", { name: "찾기", exact: true }).click();
    await page.getByRole("button", { name: "담기", exact: true }).click();
  };
  await page.goto("/orders");
  await page.getByRole("button", { name: "합성 가속 매장", exact: true }).click();
  await pick();
  const quantity = page.getByLabel("합성 양파 수량");
  const plus = page.getByRole("button", { name: "수량 늘리기 · 합성 양파", exact: true });
  await expect(plus).toHaveCount(0); // OFF retains the existing single direct input.
  await quantity.fill("0.7"); await expect(quantity).toHaveValue("0.7");
  enabled = true;
  await page.reload();
  await page.getByRole("button", { name: "합성 가속 매장", exact: true }).click();
  await pick();
  await expect(plus).toBeVisible();
  await expect(quantity).toHaveCount(1);
  // Freeze after loading: no real-time repeat tick may race the release assertion.
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 60_000)));
  await quantity.fill("0.7"); await plus.click(); await expect(quantity).toHaveValue("1.7");
  await quantity.fill("1"); await plus.click(); await page.clock.runFor(700); await expect(quantity).toHaveValue("2");
  const hold = async () => {
    await plus.scrollIntoViewIfNeeded();
    const box = (await plus.boundingBox())!;
    if (width === 390) {
      expect(box.height).toBeGreaterThanOrEqual(44); expect(box.width).toBeGreaterThanOrEqual(44);
    }
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  };
  await quantity.fill("1"); await hold();
  await page.clock.runFor(700); const early = Number(await quantity.inputValue()) - 1;
  await page.clock.runFor(700); const late = Number(await quantity.inputValue()) - 1 - early;
  expect(early).toBeGreaterThan(0); expect(late).toBeGreaterThan(early);
  const held = await quantity.inputValue();
  await page.mouse.up(); await page.clock.runFor(800); await expect(quantity).toHaveValue(held); // No release click increment.
  await hold(); await page.clock.runFor(450);
  await plus.dispatchEvent("pointercancel", { pointerId: 1, pointerType: "mouse", button: 0, isPrimary: true });
  const cancelled = await quantity.inputValue();
  await page.mouse.up(); await page.clock.runFor(800); await expect(quantity).toHaveValue(cancelled);
  await hold(); await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  const blurred = await quantity.inputValue();
  await page.mouse.up(); await page.clock.runFor(800); await expect(quantity).toHaveValue(blurred);
  await plus.focus(); await page.keyboard.press("Enter");
  await expect(quantity).toHaveValue(String(Number(blurred) + 1));
  await quantity.fill("1"); await page.getByRole("button", { name: "수량 줄이기 · 합성 양파", exact: true }).click();
  await expect(quantity).toHaveCount(0);
  await page.getByRole("button", { name: "담기", exact: true }).click();
  await quantity.fill("0"); await quantity.press("Tab"); await expect(quantity).toHaveCount(0);
  await page.getByRole("button", { name: "담기", exact: true }).click();
  await quantity.fill("3");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`f3-add-lines-${width}.png`), fullPage: true });
  await page.getByRole("button", { name: "주문에 추가", exact: true }).click();
  await expect(plus).toBeDisabled(); await expect(quantity).toBeDisabled();
  await expect.poll(() => Boolean(releasePost)).toBe(true);
  releasePost!();
  await expect(page.getByRole("alert").filter({ hasText: "합성 준비 중" })).toBeVisible();
  await page.getByRole("button", { name: "주문에 추가", exact: true }).click();
  await expect(page.getByText("접수 대기로 돌아갔으니 다시 확인해 주세요", { exact: false })).toBeVisible();
  expect(posts).toHaveLength(2); expect(posts[1].idempotencyKey).toBe(posts[0].idempotencyKey);
});

for (const width of [1440, 390]) test(`order inbox filters, expands and confirms orders at ${width}px`, async ({ page }) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const confirmed = new Set<string>();
  const requests: URL[] = [];
  await page.route("**/api/orders/fulfillment", async (route) => {
    const body = route.request().postDataJSON();
    expect(body.orderIds).toEqual(["o1"]);
    expect(body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    return route.fulfill({ json: { items: [{ orderId: "o1", status: "in_delivery", revision: 3 }] } });
  });
  await page.route("**/api/orders*", async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body).toMatchObject({ action: "confirm", revision: 1 });
      if (body.orderId === "o2") return route.fulfill({ status: 409, json: { message: "점주가 방금 수정했거나 이미 처리된 주문입니다. 새로고침 후 다시 확인해 주세요." } });
      confirmed.add(body.orderId);
      return route.fulfill({ json: { order: { id: body.orderId, status: "received", revision: 2 } } });
    }
    const url = new URL(route.request().url());
    requests.push(url);
    const items = [order("o1", "합성 송파 시험 매장"), order("o2", "합성 잠실 매장")]
      .map((item) => confirmed.has(item.id) ? { ...item, status: "received", revision: 2 } : item)
      .filter((item) => !url.searchParams.get("q") || item.customerName.includes(url.searchParams.get("q")!));
    const status = url.searchParams.get("status");
    return route.fulfill({ json: { items: status === "all" ? items : items.filter((item) => item.status === status), statusCounts: { submitted: 2, received: 0 }, hasMore: false } });
  });

  await page.goto("/orders", { timeout: 60_000 });
  // 앱 화면틀(상단 줄·메뉴) 안에서 열린다.
  await expect(page.getByRole("heading", { name: "주문 관리", exact: true })).toBeVisible();
  await expect(page.getByText("MAJU", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("합성 송파 시험 매장", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await expect(page.getByLabel("보기").locator("option")).toHaveText(["50개", "100개", "300개", "500개"]);
  await page.getByLabel("줄 선택").first().check();
  await expect(page.getByRole("button", { name: "선택 주문 엑셀" })).toBeVisible();
  await page.getByRole("button", { name: "선택 해제" }).click();

  await page.getByText("합성 대용량 냉동 감자튀김 슈스트링 외 1개", { exact: false }).first().click();
  await expect(page.getByText("서울 송파구 합성로 1 101호").first()).toBeVisible();
  await expect(page.getByText("합성 점주 · 점주").first()).toBeVisible();
  expect(requests[0].searchParams.get("status")).toBe("all");
  expect(requests[0].searchParams.get("dateField")).toBe("delivery");
  expect(requests[0].searchParams.get("from")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("button", { name: "이번 주", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "지난 7일", exact: true }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("period")).toBe("last7");
  await page.reload();
  await expect(page.getByRole("button", { name: "지난 7일", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "직접 선택", exact: true }).click();
  await page.getByLabel("시작일").fill("2026-12-01");
  await page.getByLabel("종료일").fill("2026-12-21");
  await expect.poll(() => new URL(page.url()).searchParams.get("from")).toBe("2026-12-01");
  await expect.poll(() => new URL(page.url()).searchParams.get("to")).toBe("2026-12-21");

  await page.getByRole("button", { name: "합성 송파 시험 매장" }).click();
  await expect(page.getByRole("dialog", { name: "합성 송파 시험 매장 주문 상세" })).toBeVisible();
  await expect(page.getByText("끝 4자리 5678")).toBeVisible();
  await expect(page.getByRole("dialog").getByText("행사", { exact: true }).filter({ visible: true })).toBeVisible();
  await page.getByRole("button", { name: "닫기" }).click();

  await page.locator('input[aria-label="매장 이름 검색"]:visible').fill("잠실");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  await expect(page.getByRole("button", { name: "합성 송파 시험 매장" })).toHaveCount(0);
  expect(requests.at(-1)!.searchParams.get("q")).toBe("잠실");
  await page.locator('input[aria-label="매장 이름 검색"]:visible').fill("");
  await page.getByRole("button", { name: "검색", exact: true }).click();
  // 검색을 비운 뒤 전체 목록이 다시 올 때까지 기다린다(안 기다리면 필터된 잠실 줄의 "확인"을 눌러 간헐적으로 실패했다).
  await expect(page.getByText("합성 송파 시험 매장", { exact: true }).first()).toBeVisible();

  const confirmButtons = page.getByRole("button", { name: "확인", exact: true });
  // 누르기 쉬운 크기(44px) 기준은 모바일 화면 규칙이다(AGENTS.md 0-0-1).
  if (width === 390) expect((await confirmButtons.first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await confirmButtons.first().click();
  await expect(page.getByText("합성 송파 시험 매장 주문을 확인했습니다.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "합성 송파 시험 매장" })).toBeVisible();
  await expect(page.getByText("확인됨", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "합성 송파 시험 매장" }).click();
  await page.getByRole("button", { name: "배송 출발" }).click();
  await expect(page.getByText("합성 송파 시험 매장 주문이 배송 중으로 바뀌었습니다.", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog")).toContainText("배송 중");
  await expect(page.getByText("배송 완료는 기사 화면에서 코스·증빙과 함께 처리합니다.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "닫기" }).click();
  await page.getByRole("button", { name: "확인", exact: true }).first().click();
  await expect(page.getByText(/점주가 방금 수정했거나/)).toBeVisible();

  await page.getByRole("tab", { name: /^배송 완료/ }).click();
  expect(requests.at(-1)!.searchParams.get("status")).toBe("delivered");
  await expect(page.getByText("이 상태의 주문이 없습니다. 다른 상태를 선택해 주세요.")).toBeVisible();
});

test("order inbox shows an empty state with the next step", async ({ page }) => {
  await login(page);
  await page.route("**/api/orders*", (route) => route.fulfill({ json: { items: [], hasMore: false } }));
  await page.goto("/orders");
  await expect(page.getByText("선택한 기간의 주문이 없습니다. 기간을 바꿔 확인해 주세요.")).toBeVisible();
});

test("order inbox keeps direct order and company context while normalizing date filters", async ({ page }) => {
  await login(page);
  const id = "00000000-0000-4000-8000-000000000042";
  const item = order(id, "합성 직접 진입 매장");
  await page.route("**/api/orders*", route => route.fulfill({ json: { items: [item], statusCounts: { submitted: 1 }, hasMore: false } }));
  await page.goto(`/orders?companyId=company-preview&orderId=${id}`);
  await expect(page.getByRole("dialog", { name: "합성 직접 진입 매장 주문 상세" })).toBeVisible();
  const url = new URL(page.url());
  expect(url.searchParams.get("companyId")).toBe("company-preview");
  expect(url.searchParams.get("orderId")).toBe(id);
  expect(url.searchParams.get("period")).toBe("week");
  expect(url.searchParams.get("basis")).toBe("delivery");
});

for (const width of [1440, 390]) test(`order inbox keeps the comparison hierarchy and readable detail at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 960 });
  await login(page);
  const item = {
    ...order("visual-o1", "합성 아주 긴 거래처 이름 본점 물류센터 송파 제1매장"),
    deliveryAddress: "서울특별시 송파구 합성로 123 아주 긴 건물 이름 지하 2층 냉장 창고 오른쪽 출입문",
    requestMemo: "냉장 상품과 상온 상품을 분리하고 출입문을 막지 않도록 지정 선반에 놓아 주세요.",
    lines: [{ ...order("seed", "seed").lines[0], name: "합성 아주 긴 프리미엄 냉동 감자튀김 슈스트링 대용량 업소용" }],
  };
  await page.route("**/api/customer/order-quantity-controls", route => route.fulfill({ json: { enabled: false } }));
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/orders*", route => route.fulfill({ json: { items: [item], statusCounts: { submitted: 1 }, hasMore: false } }));

  await page.goto("/orders");
  await expect(page.getByRole("heading", { name: "주문 찾기" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "주문 목록" })).toBeVisible();
  const list = page.getByRole("region", { name: "주문 목록" });
  await expect(list.getByText("접수됨", { exact: true })).toBeVisible();
  await expect(list.getByText("2026-11-12", { exact: true })).toBeVisible();
  await expect(list.getByText("1,234,567원 + 시가", { exact: true })).toBeVisible();
  if (width === 390) {
    await expect(list.getByRole("button", { name: "현재 페이지 엑셀" })).toBeVisible();
    await expect(list.getByRole("button", { name: "현재 페이지 인쇄" })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath(`order-inbox-long-${width}.png`), fullPage: true });

  await page.getByRole("button", { name: item.customerName, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: `${item.customerName} 주문 상세` });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(item.deliveryAddress, { exact: true })).toBeVisible();
  const detailTabs = dialog.getByRole("tablist", { name: "주문 상세 영역" });
  await expect(detailTabs.getByRole("tab")).toHaveCount(4);
  const linesTab = detailTabs.getByRole("tab", { name: "품목 1", exact: true });
  await expect(linesTab).toHaveAttribute("aria-selected", "true");
  await expect(linesTab).toHaveAttribute("aria-controls", "order-detail-lines-panel");
  await expect(dialog.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "order-detail-lines-panel-tab");
  if (width === 390) await expect(page.getByRole("list", { name: "주문 품목" })).toBeVisible();
  await linesTab.press("ArrowRight");
  await expect(detailTabs.getByRole("tab", { name: /^변경 이력/ })).toHaveAttribute("aria-selected", "true");
  await detailTabs.getByRole("tab", { name: /^상태 이력/ }).click();
  await expect(dialog.getByTestId("status-timeline")).toBeVisible();
  await linesTab.click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath(`order-inbox-detail-${width}.png`), fullPage: true });
});

for (const width of [1440, 390]) test(`order inbox empty state guides the next filter action at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  await page.route("**/api/orders*", route => route.fulfill({ json: { items: [], statusCounts: {}, hasMore: false } }));
  await page.goto("/orders");
  await expect(page.getByText("선택한 기간의 주문이 없습니다. 기간을 바꿔 확인해 주세요.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath(`order-inbox-empty-${width}.png`), fullPage: true });
});

test("order inbox shows a retry action when loading fails", async ({ page }) => {
  await login(page);
  await page.route("**/api/orders*", (route) => route.fulfill({ status: 500, json: { message: "주문을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요." } }));
  await page.goto("/orders");
  await expect(
    page.getByRole("alert").filter({ hasText: "주문을 불러오지 못했습니다." }).getByRole("button", { name: "다시 시도" }),
  ).toBeVisible();
});

test("order detail retries the selected order after a failed lookup", async ({ page }) => {
  await login(page);
  const item = order("o1", "합성 재조회 매장");
  let attempts = 0;
  await page.route("**/api/orders*", (route) => {
    const orderId = new URL(route.request().url()).searchParams.get("orderId");
    if (orderId === item.id && ++attempts === 1) {
      return route.fulfill({ status: 503, json: { message: "합성 상세 조회 실패" } });
    }
    return route.fulfill({ json: { items: [item], statusCounts: { submitted: 1 }, hasMore: false } });
  });
  await page.goto("/orders");
  await page.getByRole("button", { name: item.customerName, exact: true }).click();
  const error = page.getByRole("alert").filter({ hasText: "합성 상세 조회 실패" });
  await error.getByRole("button", { name: "다시 시도" }).click();
  await expect.poll(() => attempts).toBe(2);
  await expect(error).toHaveCount(0);
});

test("CX-62 retries a failed receipt without treating an unlinked order as received", async ({ page }) => {
  await login(page);
  let attempts = 0;
  await page.route("**/api/orders*", async route => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toMatchObject({ action: "confirm", orderId: "o1", revision: 1 });
      attempts++;
      if (attempts === 1) return route.fulfill({ status: 409, json: {
        code: "order_document_failed", message: "전표 연결에 실패했습니다. 주문을 접수하지 않았습니다.",
      } });
      return route.fulfill({ json: { order: { id: "o1", status: "received", revision: 2 } } });
    }
    return route.fulfill({ json: { hasMore: false, items: attempts > 1 ? [] : [{
      ...order("o1", "합성 전표 매장"), draftReceipt: true, orderDocument: { status: "unlinked" },
    }] } });
  });
  await page.goto("/orders");
  await expect(page.getByText("접수 시 전표 연결", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByText("전표 연결 실패", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "전표 연결 다시 시도" }).click();
  await expect(page.getByText("합성 전표 매장 주문을 확인했습니다.", { exact: true })).toBeVisible();
});

for (const width of [1440, 390]) test(`CX-157b adds lines to a received order from the detail dialog at ${width}px`, async ({ page }) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const posts: Array<Record<string, unknown>> = [];
  await page.route("**/api/orders*", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      posts.push(body);
      expect(body).toMatchObject({ action: "add_lines", orderId: "o1", revision: 2, lines: [{ productId: "p-onion", quantity: 3 }] });
      expect(body.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
      if (posts.length === 1) return route.fulfill({ status: 503, json: { code: "order_add_not_ready", message: "품목 추가 기능을 준비 중입니다. 잠시 뒤 다시 시도해 주세요." } });
      return route.fulfill({ json: { result: { id: "o1", revision: 3, status: "submitted", reopened: true } } });
    }
    if (url.searchParams.get("action") === "products") return route.fulfill({ json: { items: [{ id: "p-onion", name: "합성 양파", spec: "1kg", unit: "봉" }] } });
    return route.fulfill({ json: { items: [{ ...order("o1", "합성 추가 매장", 2), status: "received", needsReconfirm: false }], statusCounts: { received: 1 }, hasMore: false } });
  });
  await page.goto("/orders");
  await page.getByRole("button", { name: "합성 추가 매장" }).click();
  await page.getByRole("button", { name: "품목 추가", exact: true }).click();
  await page.getByLabel("추가할 품목 검색").fill("양파");
  await page.getByRole("button", { name: "찾기" }).click();
  await page.getByRole("button", { name: "담기" }).click();
  await page.getByLabel("합성 양파 수량").fill("3");
  if (width === 390) expect((await page.getByRole("button", { name: "주문에 추가" }).boundingBox())!.height).toBeGreaterThanOrEqual(36);
  await page.getByRole("button", { name: "주문에 추가" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "준비 중" })).toBeVisible();   // 함수가 아직 없으면 500이 아니라 안내
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.getByRole("button", { name: "주문에 추가" }).click();   // 같은 내용 재시도 = 같은 멱등 키
  await expect(page.getByText("접수 대기로 돌아갔으니 다시 확인해 주세요", { exact: false })).toBeVisible();
  expect(posts[1].idempotencyKey).toBe(posts[0].idempotencyKey);
});

for (const width of [1440, 390]) test(`F5 downloads a two-sheet workbook (summary + line detail) at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const mk = (id: string, name: string) => ({ ...order(id, name), hasMarketPrice: false, lines: Array.from({ length: 5 }, (_, index) => ({ id: `${id}-l${index}`, memo: index === 0 ? "상태 확인 부탁" : "", name: `합성 품목${index}`, spec: "1kg", unit: "박스",
    quantity: index + 1, unitPrice: 2000, supply: 2000, tax: 200, total: 2200, marketPrice: false, promotion: false })) });
  await page.route("**/api/orders*", (route) => route.fulfill({ json: { items: [mk("o1", "합성 홍곱창 1호"), mk("o2", "합성 홍곱창 2호")], statusCounts: { submitted: 2 }, hasMore: false } }));
  await page.goto("/orders");
  await expect(page.getByText("합성 홍곱창 1호", { exact: true })).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "엑셀 내려받기", exact: true }).click()]);
  expect(download.suggestedFilename()).toMatch(/^주문목록_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const XLSX = await import("xlsx");
  const book = XLSX.read(await (await import("node:fs/promises")).readFile((await download.path())!));
  expect(book.SheetNames).toEqual(["주문 요약", "품목 상세"]);
  expect(XLSX.utils.sheet_to_json(book.Sheets["주문 요약"])).toHaveLength(2);
  const detail = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets["품목 상세"]);
  expect(detail).toHaveLength(10);
  expect(detail[0]["요청사항"]).toBe("상태 확인 부탁");
  expect(typeof detail[0]["단가"]).toBe("number");   // 금액은 숫자 셀
  expect(detail[0]["단가"]).toBe(2000);
  expect(Object.keys(detail[0]).some((key) => /매입|원가/.test(key))).toBe(false);
  await expect(page.getByText("2건·10품목을 내려받았습니다.")).toBeVisible();
  // 기본 CSV 버튼은 없다(엑셀 하나로 통일)
  await expect(page.getByRole("button", { name: "엑셀 내려받기", exact: true })).toHaveCount(1);
  // 선택한 주문만: 1건·5품목
  await page.getByLabel("줄 선택").first().check();
  const [selected] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "선택 주문 엑셀" }).click()]);
  const selectedBook = XLSX.read(await (await import("node:fs/promises")).readFile((await selected.path())!));
  expect(XLSX.utils.sheet_to_json(selectedBook.Sheets["주문 요약"])).toHaveLength(1);
  expect(XLSX.utils.sheet_to_json(selectedBook.Sheets["품목 상세"])).toHaveLength(5);
});

for (const width of [1440, 390]) test(`주문서 인쇄: 주문당 1장·A4 세로·매입가 없음 at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const mk = (id: string, name: string) => ({ ...order(id, name), hasMarketPrice: false, loadingPosition: "뒷문 냉장고 옆", recipientPhoneLast4: "5678", lines: Array.from({ length: 3 }, (_, index) => ({ id: `${id}-l${index}`, memo: index === 0 ? "상태 확인 <부탁>" : "", name: `합성 품목${index}`, spec: "1kg", unit: "박스",
    quantity: index + 1, unitPrice: 2000, supply: 2000, tax: 200, total: 2200, marketPrice: false, promotion: false })) });
  await page.route("**/api/orders*", (route) => route.fulfill({ json: { companyPhone: "02-123-4567", items: [mk("o1", "합성 홍곱창 1호"), mk("o2", "합성 홍곱창 2호")], statusCounts: { submitted: 2 }, hasMore: false } }));
  await page.goto("/orders");
  await expect(page.getByText("합성 홍곱창 1호", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "주문서 인쇄", exact: true }).click();
  const html = (await page.locator('iframe[title="주문서 인쇄"]').getAttribute("srcdoc"))!;
  expect(html.match(/class="order"/g)).toHaveLength(2);   // 주문 2건 = 2장
  expect(html).toContain("size:A4 portrait");
  for (const word of ["합성 홍곱창 1호", "뒷문 냉장고 옆", "합성 품목2", "공급가", "세액", "합계"]) expect(html).toContain(word);
  expect(html).toContain("상태 확인 &lt;부탁&gt;");   // HTML 이스케이프
  expect(html).not.toContain("02-123-4567"); // 고객사 대표번호 기본값은 꺼짐
  expect(html).not.toMatch(/매입|원가/);
  expect(html).not.toContain("5678");   // 매장 번호는 인쇄하지 않는다
});

for (const width of [1440, 390]) test(`X4·X5 날짜 바로 아래 상태 요약·다음 할 일 버튼 하나·상태 색 통일 at ${width}px`, async ({ page }) => {
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const confirmed = new Set<string>();
  await page.route("**/api/orders", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON();
    confirmed.add(body.orderId);
    return route.fulfill({ json: { order: { id: body.orderId, status: "received", revision: 2 } } });
  });
  await page.route("**/api/orders?*", (route) => route.fulfill({ json: { items: [
    { ...order("o1", "합성 새 주문 매장"), orderDocument: { status: "draft", number: "DRAFT-001" } },
    { ...order("o3", "합성 확인된 매장", 2), status: "received", orderDocument: { status: "confirmed", number: "SALE-003" } },
  ], statusCounts: { submitted: 3, received: 2, in_delivery: 1 }, hasMore: false } }));
  await page.goto("/orders");
  const statusTabs = page.getByRole("tablist", { name: "주문 상태" });
  await expect(statusTabs.getByRole("tab", { name: "새 주문 3", exact: true })).toBeVisible();
  await expect(statusTabs.getByRole("tab", { name: "확인됨 2", exact: true })).toBeVisible();
  await expect(statusTabs.getByRole("tab", { name: "배송 중 1", exact: true })).toBeVisible();
  const firstOrderRow = page.getByRole(width === 390 ? "listitem" : "row").filter({ has: page.getByRole("button", { name: "합성 새 주문 매장", exact: true }) });
  await expect(firstOrderRow).toContainText("상세 보기 · 2개 품목");
  await expect(firstOrderRow).toContainText("뒷문 냉장고 옆에 놓아 주세요. 오전 10시 전 도착 부탁드립니다.");
  // 상태 색: 같은 상태는 같은 색 클래스
  const tones = await page.locator("[data-status]").evaluateAll((nodes) => nodes.map((node) => [node.getAttribute("data-status"), node.className.split(" ").find((name) => name.startsWith("bg-"))]));
  expect(tones).toContainEqual(["submitted", "bg-amber-50"]);
  expect(tones).toContainEqual(["received", "bg-teal-50"]);
  // 새 주문 상세: 핵심 상태와 전표를 먼저 보고, 다음 처리 = 확인 하나
  await page.getByRole("button", { name: "합성 새 주문 매장" }).click();
  const summary = page.getByRole("region", { name: "주문 처리 요약" });
  await expect(summary).toContainText("접수됨");
  await expect(summary).toContainText("2026-11-12");
  await expect(summary).toContainText("1,234,567원 + 시가");
  await expect(summary).toContainText("작성중 · DRAFT-001");
  const next = page.getByTestId("next-action");
  await expect(next).toContainText("다음 처리");
  await next.scrollIntoViewIfNeeded();
  const nextBox = await next.boundingBox();
  expect(nextBox).not.toBeNull();
  expect(nextBox!.y + nextBox!.height).toBeLessThanOrEqual(901);
  await expect(next.getByRole("button")).toHaveCount(1);
  await next.getByRole("button", { name: "확인", exact: true }).click();
  expect(confirmed.has("o1")).toBe(true);
  await page.getByRole("button", { name: "닫기" }).click();
  // 확인된 주문 상세: 다음 할 일 = 출고 준비로 (링크)
  await page.getByRole("button", { name: "합성 확인된 매장" }).click();
  await expect(page.getByRole("region", { name: "주문 처리 요약" })).toContainText("확정 · SALE-003");
  await expect(page.getByTestId("next-action")).toContainText("출고 준비");
  await expect(page.getByTestId("next-action").getByRole("link", { name: "출고 준비로" }))
    .toHaveAttribute("href", /^\/orders\/fulfillment\?companyId=[^&]+&deliveryDate=2026-11-12$/);
});

for (const width of [1440, 390]) test(`U8 상태 이력에 확인·재확인 요청이 보인다 at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const reopened = { ...order("o9", "합성 재확인 매장", 3), status: "received", updatedAt: "2026-11-10T05:00:00Z", needsReconfirm: false,
    history: [{ kind: "reopened", by: "합성 직원 · 직원", at: "2026-11-10T03:00:00Z", detail: {} }] };
  await page.route("**/api/orders?*", (route) => route.fulfill({ json: { items: [reopened], statusCounts: { received: 1 }, hasMore: false } }));
  await page.goto("/orders");
  await page.getByRole("button", { name: "합성 재확인 매장" }).click();
  await page.getByRole("tab", { name: /^상태 이력/ }).click();
  const timeline = page.getByTestId("status-timeline");
  await expect(timeline.getByRole("listitem")).toHaveCount(3);
  await expect(timeline).toContainText("접수됨");
  await expect(timeline).toContainText("재확인 요청");
  await expect(timeline).toContainText("확인됨");
});

for (const width of [1440, 390]) test(`N2 고객사가 확인된 지난 주문을 배송 완료 처리 at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const posts: Array<Record<string, unknown>> = [];
  const old = { ...order("o7", "합성 지난 배송 매장", 2), status: "received", deliveryDate: "2026-11-27", needsReconfirm: false };
  await page.route("**/api/orders", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    posts.push(route.request().postDataJSON());
    return route.fulfill({ json: { result: { id: "o7", status: "delivered", revision: 3 } } });
  });
  await page.route("**/api/orders?*", (route) => route.fulfill({ json: { items: [old], statusCounts: { received: 1 }, hasMore: false } }));
  await page.goto("/orders");
  await expect(page.getByTestId("overdue-complete")).toContainText("완료 처리 필요 1건");
  await page.getByRole("button", { name: "합성 지난 배송 매장" }).click();
  await expect(page.getByTestId("next-action")).toContainText("전표는 출고 확정 때 만들어집니다");
  await page.getByRole("button", { name: "배송 완료 처리", exact: true }).click();
  await page.getByRole("button", { name: "배송 완료로 처리" }).click();
  await expect(page.getByText("사유를 2자 이상 입력해 주세요.")).toBeVisible();
  await page.getByLabel("사유(필수)").fill("전화 주문으로 직접 배송");
  await page.getByRole("button", { name: "배송 완료로 처리" }).click();
  await expect.poll(() => posts.length).toBe(1);
  expect(posts[0]).toMatchObject({ action: "complete_delivery", orderId: "o7", revision: 2, reason: "전화 주문으로 직접 배송" });
  expect(String(posts[0].idempotencyKey)).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByText("배송 완료로 처리했습니다.")).toBeVisible();
});

for (const width of [1440, 1920, 390]) test(`CC29-08 common order detail preserves confirmation at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: {
    count: 0, orders: [], liveUpdates: false, historyV2: true,
  } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  let confirmations = 0;
  await page.route("**/api/orders*", route => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toMatchObject({ action: "confirm", orderId: "common", revision: 1 });
      confirmations += 1;
      return route.fulfill({ json: { order: { id: "common", status: "received", revision: 2 } } });
    }
    return route.fulfill({ json: { items: [order("common", "합성 공용 상세 매장")], statusCounts: { submitted: 1 }, hasMore: false } });
  });
  await page.goto("/orders");
  await page.getByRole("button", { name: "합성 공용 상세 매장", exact: true }).click();
  const detail = width === 390 ? page.getByRole("dialog", { name: "합성 공용 상세 매장 주문 상세" })
    : page.getByRole("region", { name: "합성 공용 상세 매장 주문 상세" });
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("저장된 주문 합계");
  await expect(detail).toContainText("합성 대용량 냉동 감자튀김 슈스트링");
  await detail.getByTestId("next-action").getByRole("button", { name: "확인", exact: true }).click();
  await expect.poll(() => confirmations).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`cc29-08-common-${width}.png`), fullPage: true });
  await detail.getByRole("button", { name: "닫기", exact: true }).click();
  await expect(detail).toHaveCount(0);
  expect(confirmations).toBe(1);
});

for (const width of [1440, 390]) for (const historyV2 of [false, true]) test(`CC29-08 omitted amounts keep order history usable at ${width}px V2=${historyV2}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  let downloads = 0;
  page.on("download", () => { downloads += 1; });
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false, historyV2 } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  const hidden = order("hidden", "합성 금액 제한 매장");
  // Match #1667: keys are absent, not zero/null.
  for (const key of ["knownTotal", "hasMarketPrice", "supplyAmount", "taxAmount"]) Reflect.deleteProperty(hidden, key);
  for (const line of hidden.lines) for (const key of ["unitPrice", "supply", "tax", "total", "marketPrice"]) Reflect.deleteProperty(line, key);
  await page.route("**/api/orders*", route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { items: [hidden], statusCounts: { submitted: 1 }, hasMore: false } });
  });
  await page.goto("/orders");
  if (historyV2) await expect(page.locator('[data-order-audience="company"]')).toBeVisible();
  await page.getByRole("button", { name: "합성 금액 제한 매장", exact: true }).click();
  const detail = historyV2 && width === 1440 ? page.getByRole("region", { name: "합성 금액 제한 매장 주문 상세" })
    : page.getByRole("dialog", { name: "합성 금액 제한 매장 주문 상세" });
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("금액 정보가 제공되지 않았습니다.");
  await expect(detail).toContainText("합성 대용량 냉동 감자튀김 슈스트링");
  await expect(detail).toContainText("3박스");
  for (const name of ["단가", "공급가", "세액", "합계"]) await expect(detail.getByRole("columnheader", { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "금액", exact: true })).toHaveCount(0);
  await expect(detail).not.toContainText("1,234,567원");
  await expect(detail).not.toContainText("시가");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`cc29-08-amount-hidden-${width}-${historyV2}.png`), fullPage: true });
  await detail.getByRole("button", { name: "닫기", exact: true }).click();
  await page.getByRole("button", { name: "엑셀 내려받기", exact: true }).click();
  await expect(page.getByText("금액 정보가 없는 주문은 엑셀로 내려받을 수 없습니다. 금액 보기 권한을 확인해 주세요.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "주문서 인쇄", exact: true }).click();
  await expect(page.getByText("금액 정보가 없는 주문은 주문서로 인쇄할 수 없습니다. 금액 보기 권한을 확인해 주세요.", { exact: true })).toBeVisible();
  await expect(page.locator('iframe[title="주문서 인쇄"]')).toHaveCount(0);
  expect(downloads).toBe(0); expect(errors).toEqual([]);
});

for (const width of [1440, 390]) for (const historyV2 of [false, true]) test(`CC29-08 saved line requests appear in detail at ${width}px V2=${historyV2}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false, historyV2 } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  const saved = order("request-read", "합성 품목 요청 매장");
  const items = [{ ...saved, lines: saved.lines.map((line, index) => ({
    ...line, memo: index === 0 ? "작은 것으로 부탁\n대체하지 말아 주세요." : "합성 직원 메모",
    ...(index === 0 ? { memoKind: "store_request", memoTags: ["대체 불가"] } : {}),
  })) }];
  await page.route("**/api/orders*", route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { items, statusCounts: { submitted: 1 }, hasMore: false } });
  });
  await page.goto("/orders");
  if (historyV2) await expect(page.locator('[data-order-audience="company"]')).toBeVisible();
  await page.getByRole("button", { name: "합성 품목 요청 매장", exact: true }).click();
  const detail = historyV2 && width === 1440 ? page.getByRole("region", { name: "합성 품목 요청 매장 주문 상세" })
    : page.getByRole("dialog", { name: "합성 품목 요청 매장 주문 상세" });
  const lineSurface = width === 390 ? detail.getByRole("list", { name: "주문 품목" }) : detail.getByRole("table");
  const requestLine = (width === 390 ? lineSurface.getByRole("listitem") : lineSurface.getByRole("row"))
    .filter({ hasText: saved.lines[0].name });
  await expect(requestLine).toHaveCount(1);
  await expect(requestLine.getByText("매장 요청", { exact: true })).toHaveCount(1);
  await requestLine.getByText("매장 요청", { exact: true }).scrollIntoViewIfNeeded();
  await expect(requestLine.getByText("매장 요청", { exact: true })).toBeInViewport();
  for (const text of ["[대체 불가]", "작은 것으로 부탁", "대체하지 말아 주세요."])
    await expect(requestLine).toContainText(text);
  await expect(requestLine).toContainText("3박스");
  await expect(requestLine).toContainText("98,000원");
  const staffLine = (width === 390 ? lineSurface.getByRole("listitem") : lineSurface.getByRole("row"))
    .filter({ hasText: saved.lines[1].name });
  await expect(staffLine).toHaveCount(1);
  await expect(staffLine).toContainText("합성 직원 메모");
  await expect(staffLine).toContainText("5kg");
  await expect(detail).toContainText("1,234,567원");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`cc29-08-line-request-${width}-${historyV2}.png`), fullPage: width !== 390 });
});

for (const width of [1440, 390]) test(`CC29-08 selected print excludes the other store and calls print once at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    window.print = () => {
      const html = document.documentElement;
      html.dataset.ciPrintCalls = String(Number(html.dataset.ciPrintCalls || "0") + 1);
    };
  });
  await login(page);
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false, historyV2: true } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  const selected = { ...order("selected-print", "합성 선택 매장"), requestMemo: "선택 주문 요청",
    lines: [{ ...order("selected-print", "").lines[0], name: "합성 선택 품목", memo: "선택 품목 요청" }] };
  const excluded = { ...order("excluded-print", "합성 제외 매장"), requestMemo: "제외 주문 요청",
    lines: [{ ...order("excluded-print", "").lines[0], name: "합성 제외 품목", memo: "제외 품목 요청" }] };
  await page.route("**/api/orders*", route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { items: [selected, excluded], statusCounts: { submitted: 2 }, hasMore: false } });
  });
  await page.goto("/orders");
  const row = page.locator(width === 390 ? "li" : "tr").filter({
    has: page.getByRole("button", { name: "합성 선택 매장", exact: true }),
  });
  await expect(row).toHaveCount(1);
  await expect(page.getByRole("button", { name: "선택 주문서 인쇄", exact: true })).toHaveCount(0);
  await row.getByLabel("줄 선택", { exact: true }).check();
  await expect(page.getByRole("group", { name: "일괄 도구" })).toContainText("선택 1");
  await page.getByRole("button", { name: "선택 주문서 인쇄", exact: true }).click();
  const frame = page.locator('iframe[title="주문서 인쇄"]');
  await expect(frame).toHaveCount(1);
  await expect(page.frameLocator('iframe[title="주문서 인쇄"]').locator("html")).toHaveAttribute("data-ci-print-calls", "1");
  const html = (await frame.getAttribute("srcdoc"))!;
  expect(html.match(/class="order"/g)).toHaveLength(1);
  for (const text of ["합성 선택 매장", "합성 선택 품목", "선택 주문 요청", "선택 품목 요청"]) expect(html).toContain(text);
  expect(html).not.toContain("selected-print");
  for (const text of ["excluded-print", "합성 제외 매장", "합성 제외 품목", "제외 주문 요청", "제외 품목 요청"]) expect(html).not.toContain(text);
  expect(html).not.toMatch(/매입|원가/);
  await expect(page.getByText("주문서 1장(주문당 1장, A4 세로)을 인쇄 창으로 보냈습니다.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.getByRole("group", { name: "일괄 도구" }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`cc29-08-selected-print-${width}.png`), fullPage: width !== 390 });
  await row.getByLabel("줄 선택", { exact: true }).uncheck();
  await expect(page.getByRole("button", { name: "선택 주문서 인쇄", exact: true })).toHaveCount(0);
});

for (const width of [1440, 390]) test(`CC29-08 closing details returns to the same order at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false, historyV2: true } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/orders*", route => {
    expect(route.request().method()).toBe("GET");
    return route.fulfill({ json: { items: [order("focus-first", "합성 첫째 매장"), order("focus-second", "합성 둘째 매장")], statusCounts: { submitted: 2 }, hasMore: false } });
  });
  await page.goto("/orders");
  await expect(page.locator('[data-order-audience="company"]')).toBeVisible();
  for (const [name, escape] of [["합성 둘째 매장", false], ["합성 첫째 매장", true]] as const) {
    const opener = page.getByRole("button", { name, exact: true });
    await opener.click();
    const detail = page.getByRole(width === 390 ? "dialog" : "region", { name: `${name} 주문 상세`, exact: true });
    await expect(detail).toBeVisible();
    const close = detail.getByRole("button", { name: "닫기", exact: true });
    if (escape) { await close.focus(); await close.press("Escape"); }
    else await close.click();
    await expect(detail).toHaveCount(0);
    await expect(opener).toBeFocused();
    await expect(opener).toBeInViewport();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`cc29-08-return-focus-${width}.png`), fullPage: width !== 390 });
});

for (const width of [1440, 390]) test(`CC29-08 detail prints only its order and blocks missing amounts at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    window.print = () => { document.documentElement.dataset.ciPrintCalls = String(Number(document.documentElement.dataset.ciPrintCalls || "0") + 1); };
  });
  await login(page);
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false, historyV2: true } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  let amounts = true;
  const active = { ...order("detail-print-active", "합성 상세 인쇄 매장"), requestMemo: "상세 인쇄 요청", recipientPhone: "010-0000-0000", orderDocument: { status: "confirmed", number: "SYN-1" } };
  const other = { ...order("detail-print-other", "합성 다른 선택 매장"), requestMemo: "제외 인쇄 요청" };
  await page.route("**/api/orders*", route => {
    expect(route.request().method()).toBe("GET");
    const items = [active, other].map(row => amounts ? row : { ...row, knownTotal: undefined, supplyAmount: undefined, taxAmount: undefined,
      lines: row.lines.map(line => ({ ...line, unitPrice: undefined, supply: undefined, tax: undefined, total: undefined })) });
    return route.fulfill({ json: { items, statusCounts: { submitted: 2 }, hasMore: false } });
  });
  await page.goto("/dashboard/settings/maju#order-print-defaults");
  const printDefaults = page.locator("#order-print-defaults");
  await expect(printDefaults.getByRole("heading", { name: "주문서 인쇄 항목", exact: true })).toBeVisible();
  await printDefaults.getByRole("checkbox", { name: "배송지", exact: true }).uncheck();
  await printDefaults.getByRole("checkbox", { name: "요청사항", exact: true }).uncheck();
  await expect(printDefaults.getByRole("status")).toHaveText("주문서 인쇄 기본값을 저장했습니다.");
  await page.reload();
  await expect(page.locator("#order-print-defaults").getByRole("checkbox", { name: "배송지", exact: true })).not.toBeChecked();
  await expect(page.locator("#order-print-defaults").getByRole("checkbox", { name: "요청사항", exact: true })).not.toBeChecked();
  await page.goto("/orders");
  await expect(page.locator('[data-order-audience="company"]')).toBeVisible();
  const otherRow = page.locator(width === 390 ? "li" : "tr").filter({ has: page.getByRole("button", { name: other.customerName, exact: true }) });
  await otherRow.getByLabel("줄 선택", { exact: true }).check();
  const openDetail = async () => {
    await page.getByRole("button", { name: active.customerName, exact: true }).click();
    return page.getByRole(width === 390 ? "dialog" : "region", { name: `${active.customerName} 주문 상세`, exact: true });
  };
  let detail = await openDetail();
  await expect(detail.getByText(active.id, { exact: true })).toHaveCount(0);
  const contact = detail.getByText(active.recipientPhone, { exact: true });
  await expect(contact).toBeVisible();
  await expect(contact.locator("..")).toHaveClass(/print:hidden/);
  await expect(detail.getByRole("link", { name: "연결 매출전표 보기", exact: true })).toHaveAttribute("href", `/operations/documents?orderId=${active.id}`);
  await detail.getByText("내부 상세", { exact: true }).click();
  await expect(detail.getByRole("button", { name: "주문 번호 복사", exact: true })).toBeVisible();
  await detail.getByRole("button", { name: "이 주문서 인쇄", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "인쇄 옵션", exact: true })).toHaveCount(0);
  const frame = page.locator('iframe[title="주문서 인쇄"]');
  await expect(frame).toHaveCount(1);
  await expect(page.frameLocator('iframe[title="주문서 인쇄"]').locator("html")).toHaveAttribute("data-ci-print-calls", "1");
  const html = (await frame.getAttribute("srcdoc"))!;
  expect(html.match(/class="order"/g)).toHaveLength(1);
  expect(html).toContain(active.customerName);
  for (const text of [active.id, active.requestMemo, active.deliveryAddress, active.recipientPhone]) expect(html).not.toContain(text);
  for (const text of [other.id, other.customerName, other.requestMemo]) expect(html).not.toContain(text);
  const sent = detail.getByRole("status").filter({ hasText: "주문서 1장(주문당 1장, A4 세로)을 인쇄 창으로 보냈습니다." });
  await expect(sent).toBeVisible();
  await sent.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`cc29-08-detail-print-allowed-${width}.png`), fullPage: width !== 390 });
  amounts = false;
  await page.reload();
  detail = await openDetail();
  await detail.getByRole("button", { name: "이 주문서 인쇄", exact: true }).click();
  await expect(frame).toHaveCount(0);
  const denied = detail.getByRole("status").filter({ hasText: "금액 정보가 없는 주문은 주문서로 인쇄할 수 없습니다. 금액 보기 권한을 확인해 주세요." });
  await expect(denied).toBeVisible();
  await denied.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`cc29-08-detail-print-denied-${width}.png`), fullPage: width !== 390 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

for (const width of [1440, 390]) test(`CC29-08 detail downloads only its workbook and blocks missing amounts at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false, historyV2: true } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  let amounts = true, downloads = 0;
  page.on("download", () => { downloads++; });
  const active = { ...order("detail-xlsx-active", "합성 상세 엑셀 매장"), requestMemo: "상세 엑셀 요청" };
  const other = { ...order("detail-xlsx-other", "합성 엑셀 제외 매장"), requestMemo: "제외 엑셀 요청" };
  await page.route("**/api/orders*", route => {
    expect(route.request().method()).toBe("GET");
    const items = [active, other].map(row => amounts ? row : { ...row, knownTotal: undefined, supplyAmount: undefined, taxAmount: undefined,
      lines: row.lines.map(line => ({ ...line, unitPrice: undefined, supply: undefined, tax: undefined, total: undefined })) });
    return route.fulfill({ json: { items, statusCounts: { submitted: 2 }, hasMore: false } });
  });
  await page.goto("/orders");
  await expect(page.locator('[data-order-audience="company"]')).toBeVisible();
  const otherRow = page.locator(width === 390 ? "li" : "tr").filter({ has: page.getByRole("button", { name: other.customerName, exact: true }) });
  await otherRow.getByLabel("줄 선택", { exact: true }).check();
  const openDetail = async () => {
    await page.getByRole("button", { name: active.customerName, exact: true }).click();
    return page.getByRole(width === 390 ? "dialog" : "region", { name: `${active.customerName} 주문 상세`, exact: true });
  };
  let detail = await openDetail();
  const [download] = await Promise.all([page.waitForEvent("download"), detail.getByRole("button", { name: "이 주문 엑셀", exact: true }).click()]);
  expect(download.suggestedFilename()).toMatch(/^주문목록_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xlsx$/);
  const XLSX = await import("xlsx");
  const book = XLSX.read(await (await import("node:fs/promises")).readFile((await download.path())!));
  expect(book.SheetNames).toEqual(["주문 요약", "품목 상세"]);
  const summary = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets["주문 요약"]);
  const lines = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets["품목 상세"]);
  expect(summary).toHaveLength(1);
  expect(summary[0]).toMatchObject({ 주문번호: active.id, 매장: active.customerName, 합계: active.knownTotal });
  expect(lines).toHaveLength(active.lines.length);
  expect(lines.every(line => line["주문번호"] === active.id)).toBe(true);
  const exported = JSON.stringify([summary, lines]);
  for (const text of [other.id, other.customerName, other.requestMemo, "매입가"]) expect(exported).not.toContain(text);
  const sent = detail.getByRole("status").filter({ hasText: "1건·2품목을 내려받았습니다." });
  await expect(sent).toBeVisible(); await sent.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`cc29-08-detail-xlsx-allowed-${width}.png`), fullPage: width !== 390 });
  amounts = false;
  await page.reload();
  detail = await openDetail();
  const before = downloads;
  await detail.getByRole("button", { name: "이 주문 엑셀", exact: true }).click();
  const denied = detail.getByRole("status").filter({ hasText: "금액 정보가 없는 주문은 엑셀로 내려받을 수 없습니다. 금액 보기 권한을 확인해 주세요." });
  await expect(denied).toBeVisible();
  expect(downloads).toBe(before);
  await denied.scrollIntoViewIfNeeded();
  await page.screenshot({ path: info.outputPath(`cc29-08-detail-xlsx-denied-${width}.png`), fullPage: width !== 390 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});

for (const width of [1440, 390]) test(`linked order detail opens its exact read result and clears blocked transitions at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  await login(page);
  const firstId = "00000000-0000-4000-8000-0000000000aa";
  const secondId = "00000000-0000-4000-8000-0000000000bb";
  const missingId = "00000000-0000-4000-8000-0000000000cc";
  const deniedId = "00000000-0000-4000-8000-0000000000dd";
  const mismatchId = "00000000-0000-4000-8000-0000000000ee";
  const listed = order("list-only", "합성 목록 매장");
  const first = order(firstId, "합성 링크 첫 매장");
  const second = { ...order(secondId, "합성 금액 비공개 매장"), knownTotal: undefined, hasMarketPrice: undefined,
    supplyAmount: undefined, taxAmount: undefined, lines: [{ name: "합성 비공개 품목", spec: "1kg", unit: "봉", quantity: 2, promotion: false }] };
  const reads: string[] = [];
  let writes = 0;
  await page.route("**/api/customer/order-notification-count*", route => route.fulfill({ json: { count: 0, orders: [], liveUpdates: false, historyV2: true } }));
  await page.route("**/api/customer/store-notifications", route => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/orders*", route => {
    if (route.request().method() !== "GET") { writes++; return route.abort(); }
    const params = new URL(route.request().url()).searchParams;
    const id = params.get("orderId");
    if (!id) return route.fulfill({ json: { items: [listed], hasMore: false } });
    expect(params.get("companyId")).toBe("00000000-0000-4000-8000-000000000001");
    expect(params.has("from")).toBe(false);
    expect(params.has("status")).toBe(false);
    reads.push(id);
    if (id === missingId) return route.fulfill({ status: 404, json: { message: "주문을 찾을 수 없습니다." } });
    if (id === deniedId) return route.fulfill({ status: 403, json: { message: "주문을 볼 권한이 없습니다." } });
    return route.fulfill({ json: { items: [id === secondId ? second : first], hasMore: false } });
  });
  const detail = (name: string) => page.getByRole(width === 390 ? "dialog" : "region", { name: `${name} 주문 상세`, exact: true });
  await page.goto(`/orders?orderId=${firstId}`);
  await expect(detail(first.customerName)).toBeVisible();
  await expect(detail(first.customerName)).not.toContainText(firstId);
  await expect(detail(first.customerName)).not.toContainText(listed.customerName);
  await expect(detail(first.customerName)).toContainText("1,234,567원");
  await page.screenshot({ path: info.outputPath(`order-link-exact-${width}.png`), fullPage: width !== 390 });

  await page.goto(`/orders?orderId=${secondId}`);
  await expect(detail(first.customerName)).toHaveCount(0);
  await expect(detail(second.customerName)).toBeVisible();
  await expect(detail(second.customerName)).not.toContainText(secondId);
  await expect(detail(second.customerName)).toContainText("금액 정보가 제공되지 않았습니다.");
  await expect(detail(second.customerName).getByRole("columnheader", { name: "단가", exact: true })).toHaveCount(0);
  await expect(detail(second.customerName)).not.toContainText("1,234,567원");
  await page.screenshot({ path: info.outputPath(`order-link-hidden-amounts-${width}.png`), fullPage: width !== 390 });

  for (const [id, message] of [
    [missingId, "주문을 찾을 수 없습니다."],
    [deniedId, "주문을 볼 권한이 없습니다."],
    [mismatchId, "주문을 찾을 수 없습니다."],
    ["not-a-uuid", "조회할 주문을 다시 선택해 주세요."],
    ["", "조회할 주문을 다시 선택해 주세요."],
    [`${firstId}&orderId=${secondId}`, "조회할 주문을 다시 선택해 주세요."],
  ]) {
    await page.goto(`/orders?orderId=${id}`);
    await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
    await expect(detail(first.customerName)).toHaveCount(0);
    await expect(detail(second.customerName)).toHaveCount(0);
    await expect(page.getByRole("button", { name: listed.customerName, exact: true })).toBeVisible();
  }
  expect(reads).toEqual([firstId, secondId, missingId, deniedId, mismatchId]);
  await page.goto("/orders");
  // Next.js keeps its route announcer (role=alert); only the order error must disappear.
  await expect(page.getByRole("alert").filter({ hasText: "주문 목록에서 다시 선택하거나 링크를 확인해 주세요." })).toHaveCount(0);
  await page.getByRole("button", { name: listed.customerName, exact: true }).click();
  await expect(detail(listed.customerName)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  expect(writes).toBe(0);
});
