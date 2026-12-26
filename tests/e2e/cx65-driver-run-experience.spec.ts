import { expect, test } from "@playwright/test";

test("CX-65 기사 운행 부품은 390px에서 화면과 키보드로 접근된다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const stopId = "20000000-0000-4000-8000-000000000001";
  let undone = false;
  await page.route(/\/api\/mobile\/driver-sales-stops/, async (route) => {
    if (route.request().method() === "GET") return route.fulfill({ json: { stops: [{ address: "서울 중구", id: stopId, leadId: "30000000-0000-4000-8000-000000000001", name: "가는 길 매장", order: 1, status: "planned" }] } });
    return route.fulfill({ json: { completedAt: new Date().toISOString(), ok: true, status: "견적 발송", stopId } });
  });
  await page.route(/\/api\/mobile\/driver-route-actions/, (route) => { undone = route.request().method() === "DELETE"; return route.fulfill({ json: { ok: true } }); });
  await page.goto("/mobile/today");

  const extras = page.getByTestId("driver-run-extras");
  await expect(extras).toBeVisible();
  await expect(extras.getByText(/화면 꺼짐 방지/)).toBeVisible();
  const box = await extras.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390 + 1);

  const summary = extras.getByText("운행 종료 · 오늘 요약");
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(extras.getByText("전달 못 함")).toBeVisible();
  await expect(extras.getByText("영업")).toBeVisible();
  await expect(extras.getByText("사진")).toBeVisible();

  await expect(page.getByText("가는 길 매장")).toBeVisible();
  const keyboardComplete = page.getByRole("button", { name: "넣고 옴", exact: true }).first();
  await keyboardComplete.focus();
  await expect(keyboardComplete).toBeFocused();
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/mobile/driver-sales-stops") && response.request().method() === "POST"),
    page.keyboard.press("Enter"),
  ]);
  const undoButton = page.getByRole("button", { name: "되돌리기" });
  await expect(undoButton).toBeVisible({ timeout: 3_000 });
  await undoButton.focus();
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/api/mobile/driver-route-actions") && response.request().method() === "DELETE"),
    page.keyboard.press("Enter"),
  ]);
  expect(undone).toBe(true);
  await expect(page.getByText("방금 처리를 되돌렸습니다.")).toBeVisible();
  await expect(page.getByText("가는 길 매장")).toBeVisible();

  const issue = page.getByText("문제 품목 기록 (선택)");
  if (await issue.count()) {
    const problem = page.locator("#delivery-problem > summary");
    if (await problem.count()) await problem.click();
    await issue.click();
    await page.getByRole("button", { name: "파손" }).click();
    await expect(page.getByRole("button", { name: "파손" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("이 기록은 금액이나 전표를 바꾸지 않습니다.")).toBeVisible();
  }
});

for (const width of [1440, 390]) {
  test(`CX-108 남은 정류장 일괄 완료와 사진 다중 선택은 ${width}px에서 동작한다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const completedAt = "2026-11-18T10:00:00.000Z";
    let completedIds: string[] = [];
    let undone = false;
    await page.route("**/api/mobile/driver-route-actions", async (route) => {
      if (route.request().method() === "PATCH") {
        completedIds = route.request().postDataJSON().customerIds;
        return route.fulfill({ json: { completedAt, customerIds: completedIds, ok: true, stopIds: completedIds.map((_, index) => `20000000-0000-4000-8000-00000000000${index + 1}`) } });
      }
      if (route.request().method() === "DELETE") {
        undone = true;
        return route.fulfill({ json: { ok: true, undoneStopIds: route.request().postDataJSON().stopIds } });
      }
      return route.continue();
    });
    await page.goto("/mobile/today/cx108-preview");

    await page.getByRole("button", { name: "남은 3곳 전체 완료" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("남은 정류장을 모두 완료할까요?")).toBeVisible();
    await dialog.getByRole("button", { name: "3곳 완료" }).click();
    await expect(page.getByText("3곳 완료 · 5초 안에 되돌릴 수 있어요.")).toBeVisible();
    expect(completedIds).toHaveLength(3);
    await page.getByRole("button", { name: "되돌리기" }).click();
    expect(undone).toBe(true);
    await expect(page.getByText("방금 일괄 완료를 되돌렸습니다.")).toBeVisible();

    const photoInput = page.locator('#delivery-proof input[type="file"]');
    await expect(photoInput).toHaveAttribute("multiple", "");
    await photoInput.setInputFiles([
      { name: "완료-1.jpg", mimeType: "image/jpeg", buffer: Buffer.from("fake-photo-1") },
      { name: "완료-2.jpg", mimeType: "image/jpeg", buffer: Buffer.from("fake-photo-2") },
    ]);
    await expect(page.getByText("사진 2장 준비됨")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}

test("N4 스냅샷 열 적용 전에는 번호 대신 연락처 준비 중을 표시한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/mobile/driver-stop-contact?*", (route) => route.fulfill({ status: 503, json: { message: "연락처 준비 중" } }));
  await page.goto("/mobile/today?fixture=r22");
  await expect(page.getByRole("button", { name: "연락처 준비 중" })).toBeDisabled();
});

test("R26 M1 OFF/ON에서도 기사 정류장 카드·배송 완료·수령 확인은 유지된다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();

  for (const shell of ["off", "on"] as const) {
    await page.goto(`/mobile/today?fixture=r22&shell=${shell}`);
    await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
    await expect(page.getByText("후문 냉장고 옆").first()).toBeVisible();
    await expect(page.getByText("깐양파 · 10kg")).toBeVisible();
    // 12/21: 새 틀(shell=on)은 [도착]·[배송 완료] 대신 [사진 찍고 완료] 하나.
    if (shell === "on") await expect(page.getByTestId("photo-complete")).toBeVisible();
    else await expect(page.getByRole("link", { name: "배송 완료" })).toBeVisible();
    // 새 틀은 받은 수량이 기본(주문 수량)이라 접혀 있다 — [수량 다름]을 누른 뒤 같은 값을 확인한다.
    if (shell === "on") { await page.locator("#delivery-problem > summary").click(); await page.getByText("수량 다름", { exact: false }).first().click(); }
    await expect(page.getByRole("spinbutton", { name: "깐양파 받은 수량" })).toHaveValue("2");
    await expect(page.getByRole("navigation", { name: "기사 하단 메뉴" }).getByRole("link", { name: "현장 기록" })).toHaveCount(shell === "on" ? 1 : 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  }
});

test("CX-108 부분 되돌리기는 실제 성공한 정류장만 대기로 돌린다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/api/mobile/driver-route-actions", async (route) => {
    if (route.request().method() === "PATCH") return route.fulfill({ json: {
      completedAt: "2026-11-18T10:00:00.000Z",
      customerIds: ["10000000-0000-4000-8000-000000000001", "10000000-0000-4000-8000-000000000002", "10000000-0000-4000-8000-000000000003"],
      ok: true,
      stopIds: ["20000000-0000-4000-8000-000000000001", "20000000-0000-4000-8000-000000000002", "20000000-0000-4000-8000-000000000003"],
    } });
    if (route.request().method() === "DELETE") return route.fulfill({ status: 409, json: {
      failedStopIds: ["20000000-0000-4000-8000-000000000002", "20000000-0000-4000-8000-000000000003"],
      message: "일부 정류장만 되돌렸습니다. 남은 완료 기록을 확인해 주세요.",
      undoneStopIds: ["20000000-0000-4000-8000-000000000001"],
    } });
    return route.continue();
  });
  await page.goto("/mobile/today/cx108-preview");
  await page.getByRole("button", { name: "남은 3곳 전체 완료" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "3곳 완료" }).click();
  await page.getByRole("button", { name: "되돌리기" }).click();
  await expect(page.getByText("일부 정류장만 되돌렸습니다. 남은 완료 기록을 확인해 주세요.")).toBeVisible();
  await expect(page.getByRole("button", { name: "남은 1곳 전체 완료" })).toBeVisible();
});

for (const width of [1440, 390]) {
  test(`R22 기사 정류장 정보와 도착·완료·못 함 동작은 ${width}px에서 이어진다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    let arrived = false;
    let telRequested = false;
    await page.route("**/api/mobile/driver-stop-contact?*", async (route) => {
      if (route.request().method() === "POST") telRequested = true;
      await route.fulfill({ json: route.request().method() === "GET" ? { phone: "010-1234-0001" } : { ok: true } });
    });
    await page.route("**/api/mobile/driver-stop-outcomes", async (route) => {
      const body = route.request().postDataJSON();
      if (body.outcome === "arrived") arrived = true;
      await route.fulfill({ json: { ok: true, status: body.outcome } });
    });
    await page.goto("/mobile/today?fixture=r22");
    await expect(page.getByRole("button", { name: "지도 보기" })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "지금 할 일" })).toHaveClass(/h-\[85vh\]/);
    await page.getByRole("button", { name: "지도 보기" }).click();
    await expect(page.getByRole("button", { name: "지도 접기" })).toBeVisible();
    await page.getByRole("button", { name: "지도 접기" }).click();
    await expect(page.getByRole("button", { name: "지도 보기" })).toBeVisible();

    await expect(page.getByText("서울특별시 강남구 테헤란로 1 2층 주방 앞")).toBeVisible();
    await expect(page.getByText("후문 냉장고 옆").first()).toBeVisible();
    await expect(page.getByText("010-1234-0001")).toBeVisible();
    await page.getByRole("button", { name: "010-1234-0001" }).click();
    expect(telRequested).toBe(true);
    await expect(page.getByText("출입 비밀번호")).toBeVisible();
    await expect(page.getByText("후문 도착 전에 연락해 주세요.")).toBeVisible();
    await expect(page.getByText("깐양파 · 10kg")).toBeVisible();
    await expect(page.getByText("2망")).toBeVisible();
    await expect(page.getByText("다음 정류장 없음")).toBeVisible();
    // 새 틀은 받은 수량이 기본(주문 수량)이라 접혀 있다 — [수량 다름]을 누른 뒤 같은 값을 확인한다.
    await page.locator("#delivery-problem > summary").click();
    await page.getByText("수량 다름", { exact: false }).first().click();
    await expect(page.getByRole("spinbutton", { name: "깐양파 받은 수량" })).toHaveValue("2");

    // 12/21: CI 픽스처는 새 틀 — [사진 찍고 완료]를 누르면 도착 시각이 조용히 저장되고 카메라(파일 선택)가 열린다.
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("photo-complete").click()]);
    expect(chooser.isMultiple()).toBe(true);
    await expect.poll(() => arrived).toBe(true);
    await page.getByRole("link", { name: "못 함" }).click();
    await expect(page.getByRole("button", { name: "반품", exact: true })).toBeVisible();

    const sheet = page.getByRole("dialog", { name: "지금 할 일" });
    const box = await sheet.boundingBox();
    expect(box!.width).toBeLessThanOrEqual(Math.min(480, width) + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  });
}
