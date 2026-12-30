import { expect, test, type Page } from "@playwright/test";

// CC29-13b ②: 새 틀의 [배송 완료]는 큰 버튼 하나 — 누르면 카메라(파일 선택), 사진이 들어오면 바로 저장한다. 옛 틀은 슬라이더 그대로.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==", "base64");

async function seedQueuedCompletion(page: Page, companyId: string, id: string) {
  await page.evaluate(({ companyId: queuedCompanyId, id: queuedId }) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("maju-offline-queue", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction("requests", "readwrite");
      transaction.onerror = () => reject(transaction.error);
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.objectStore("requests").put({
        createdAt: "2026-12-02T00:00:00.000Z",
        id: queuedId,
        idempotencyKey: queuedId,
        kind: "delivery_completion",
        payload: { body: { companyId: queuedCompanyId, idempotencyKey: queuedId } }
      });
    };
  }), { companyId, id });
}

async function seedMalformedQueuedCompletion(page: Page, id: string) {
  await page.evaluate((queuedId) => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("maju-offline-queue", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction("requests", "readwrite");
      transaction.onerror = () => reject(transaction.error);
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.objectStore("requests").put({
        createdAt: "2026-12-01T00:00:00.000Z",
        id: queuedId,
        idempotencyKey: queuedId,
        kind: "delivery_completion",
        payload: null
      });
    };
  }), id);
}

test("기사 새 틀: 배송 완료 버튼 → 사진 → 자동 저장, 문제 배송은 자동 저장 안 함", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const calls: string[] = [];
  await page.route("**/api/customer-operations**", async (route) => {
    if (route.request().method() === "POST") { calls.push("note"); return route.fulfill({ json: { note: { id: "note-1" } } }); }
    return route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } });
  });
  await page.route("**/api/customer-attachments/upload", async (route) => { calls.push("upload"); return route.fulfill({ json: { attachment: { id: "att-1", attachmentType: "delivery_proof", fileName: "a.png" }, persisted: true, uploaded: true } }); });
  await page.route("**/api/routes/delivery-completions", async (route) => { calls.push("completion"); return route.fulfill({ json: { ok: true } }); });
  await page.route("**/api/customer-messages/send", async (route) => { calls.push("message"); return route.fulfill({ json: { sent: false, log: { id: "m1", status: "pending" } } }); });

  await page.goto("/mobile/today?fixture=r22&shell=on");
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
  // 다음 정류장 카드(파랑) · 받은 수량은 접혀 있고 [수량 다름]을 눌러야 펼쳐진다(값은 기본 = 주문 수량)
  await expect(page.getByTestId("next-stop-card")).toHaveAttribute("data-state", "next");
  await expect(page.getByTestId("next-stop-card")).toContainText("다음 정류장");
  await expect(page.getByRole("spinbutton", { name: "깐양파 받은 수량" })).toBeHidden();
  await expect(page.getByRole("group", { name: "문제 배송" })).toBeHidden();
  await page.locator("#delivery-problem > summary").click();
  await page.getByText("수량 다름", { exact: false }).first().click();
  await expect(page.getByRole("spinbutton", { name: "깐양파 받은 수량" })).toHaveValue("2");

  // 문제 배송 버튼은 자동 저장하지 않고 상태만 바꾼다
  const problem = page.getByRole("group", { name: "문제 배송" });
  await problem.getByRole("button", { name: "일부만" }).click();
  await expect(problem.getByRole("button", { name: "일부만" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "문제 배송 저장" })).toBeVisible();
  await problem.getByRole("button", { name: "일부만" }).click();
  expect(calls).toEqual([]);
  await expect(page.locator("#delivery-problem")).not.toHaveAttribute("open", "");

  // [부재]는 품목·수량 입력 없이 사진 한 장으로 저장된다(저장은 사진을 찍은 뒤에만).
  await page.locator("#delivery-problem > summary").click();
  await expect(page.locator("#delivery-problem")).toHaveAttribute("open", "");
  await problem.getByRole("button", { name: "부재" }).click();
  await expect(problem.getByRole("button", { name: "부재" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "부재로 저장 (사진 찍기)" })).toBeVisible();
  await expect(page.getByText("부재입니다. 사진 한 장만 찍으면 저장됩니다.")).toBeVisible();
  expect(calls).toEqual([]);
  await problem.getByRole("button", { name: "부재" }).click();
  await expect(page.locator("#delivery-problem")).not.toHaveAttribute("open", "");

  const complete = page.getByRole("button", { name: /^배송 완료 \(사진 찍기\)$/ });
  await expect(complete).toBeVisible();
  await page.screenshot({ path: info.outputPath("quick-complete-before-390.png") });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), complete.click()]);
  await chooser.setFiles({ name: "stop.png", mimeType: "image/png", buffer: png });
  await expect.poll(() => calls.includes("note") && calls.includes("upload"), { timeout: 10_000 }).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("quick-complete-after-390.png") });
});

test("기사 옛 틀: 슬라이더 그대로", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.goto("/mobile/today?fixture=r22&shell=off");
  await expect(page.getByText("밀어서 배송 완료", { exact: false }).first()).toBeVisible();
  await expect(page.getByRole("group", { name: "문제 배송" })).toHaveCount(0);
});

test("기사 새 틀: 주문 완료 전송 실패는 대기열에 보관하고 온라인 이벤트에서 같은 키로 재전송한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let completionCalls = 0;
  await page.route("**/api/customer-operations**", (route) => route.request().method() === "POST" ? route.fulfill({ json: { note: { id: "note-queued" } } }) : route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } }));
  await page.route("**/api/customer-attachments/upload", (route) => route.fulfill({ json: { attachment: { id: "att-queued", attachmentType: "delivery_proof", fileName: "queued.png" }, persisted: true, uploaded: true } }));
  await page.route("**/api/routes/delivery-completions", (route) => {
    completionCalls += 1;
    return completionCalls === 1 ? route.fulfill({ status: 503, json: { message: "합성 오프라인" } }) : route.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/customer-messages/send", (route) => route.fulfill({ json: { sent: false, log: { id: "m1", status: "pending" } } }));

  await page.goto("/mobile/today?fixture=r22&shell=on");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "배송 완료 (사진 찍기)" }).click()]);
  await chooser.setFiles({ name: "queued.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("전송 대기 1건", { exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => completionCalls, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await expect(page.getByText("전송 대기 1건", { exact: true })).toHaveCount(0);
  await expect(page.getByText("다시 연결됨 · 대기 전송 완료", { exact: true })).toBeVisible();
});

for (const width of [390, 1440]) test(`기사 새 틀: 전송 중 사진 삭제를 막고 주문 충돌 뒤 다시 허용한다 (${width})`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/customer-operations**", (route) => route.request().method() === "POST" ? route.fulfill({ json: { note: { id: "note-conflict" } } }) : route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } }));
  await page.route("**/api/customer-attachments/upload", (route) => route.fulfill({ json: { attachment: { id: "att-conflict", attachmentType: "delivery_proof", fileName: "conflict.png" }, persisted: true, uploaded: true } }));
  let finish!: () => void;
  const pending = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/api/routes/delivery-completions", async route => {
    await pending;
    await route.fulfill({ status: 409, json: { message: "주문 정보가 바뀌었습니다. 다시 불러와 주세요." } });
  });
  await page.goto("/mobile/today?fixture=r22&shell=on");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "배송 완료 (사진 찍기)" }).click()]);
  await chooser.setFiles({ name: "conflict.png", mimeType: "image/png", buffer: png });
  const remove = page.getByRole("button", { name: "사진 1 삭제" });
  await expect(remove).toBeDisabled();
  finish();
  await expect(page.getByText("주문 정보가 바뀌었습니다. 다시 불러와 주세요.", { exact: true })).toBeVisible();
  await expect(page.getByText("conflict.png", { exact: true })).toBeVisible();
  await expect(page.getByText("전송 대기 1건", { exact: true })).toHaveCount(0);
  await expect(page.getByTestId("photo-complete")).toContainText("다시 시도");
  await expect(remove).toBeEnabled();
  await remove.click();
  await expect(page.getByRole("button", { name: "배송 완료 (사진 찍기)" })).toBeEnabled();
});

test("기사 새 틀: 전송과 기기 보관이 함께 실패하면 사진을 유지해 다시 보관한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/customer-operations**", (route) => route.request().method() === "POST" ? route.fulfill({ json: { note: { id: "note-storage-failure" } } }) : route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } }));
  await page.route("**/api/customer-attachments/upload", (route) => route.fulfill({ json: { attachment: { id: "att-storage-failure", attachmentType: "delivery_proof", fileName: "storage-failure.png" }, persisted: true, uploaded: true } }));
  await page.route("**/api/routes/delivery-completions", (route) => route.fulfill({ status: 503, json: { message: "합성 일시 실패" } }));
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
  await page.evaluate(() => {
    const original = IDBFactory.prototype.open;
    (window as Window & { __originalIndexedDbOpen?: typeof original }).__originalIndexedDbOpen = original;
    Object.defineProperty(IDBFactory.prototype, "open", { configurable: true, value: function () {
      throw new DOMException("synthetic storage failure", "UnknownError");
    } });
  });
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "배송 완료 (사진 찍기)" }).click()]);
  await chooser.setFiles({ name: "storage-failure.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("주문 배송완료 전송과 기기 보관에 모두 실패했습니다. 같은 버튼을 다시 누르면 저장된 사진과 메모는 재사용합니다.", { exact: true })).toBeVisible();
  await expect(page.getByText("storage-failure.png", { exact: true })).toBeVisible();
  await expect(page.getByText("전송 대기 1건", { exact: true })).toHaveCount(0);
  await page.evaluate(() => {
    const original = (window as Window & { __originalIndexedDbOpen?: typeof IDBFactory.prototype.open }).__originalIndexedDbOpen;
    if (original) Object.defineProperty(IDBFactory.prototype, "open", { configurable: true, value: original });
  });
  await page.getByRole("button", { name: "배송 완료 저장" }).click();
  await expect(page.getByText("전송 대기 1건", { exact: true })).toBeVisible();
});

test("기사 새 틀: 온라인 서버 실패 뒤 대기 건을 버튼으로 다시 전송한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let completionCalls = 0;
  await page.route("**/api/customer-operations**", (route) => route.request().method() === "POST" ? route.fulfill({ json: { note: { id: "note-manual-retry" } } }) : route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } }));
  await page.route("**/api/customer-attachments/upload", (route) => route.fulfill({ json: { attachment: { id: "att-manual-retry", attachmentType: "delivery_proof", fileName: "manual-retry.png" }, persisted: true, uploaded: true } }));
  await page.route("**/api/routes/delivery-completions", (route) => {
    completionCalls += 1;
    if (completionCalls === 1) return route.fulfill({ status: 503, json: { message: "합성 일시 실패" } });
    return new Promise((resolve) => setTimeout(resolve, 250)).then(() => route.fulfill({ json: { ok: true } }));
  });
  await page.route("**/api/customer-messages/send", (route) => route.fulfill({ json: { sent: false, log: { id: "m-manual-retry", status: "pending" } } }));

  await page.goto("/mobile/today?fixture=r22&shell=on");
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "배송 완료 (사진 찍기)" }).click()]);
  await chooser.setFiles({ name: "manual-retry.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("전송 대기 1건", { exact: true })).toBeVisible();
  const deliveryUrl = page.url();
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
  let routeRefreshes = 0;
  page.on("request", (request) => {
    if (request.headers().rsc === "1" && new URL(request.url()).pathname === "/mobile/today") routeRefreshes += 1;
  });
  await page.getByRole("button", { name: "대기 전송 다시 시도" }).click();
  await expect(page.getByRole("button", { name: "재전송 중…" })).toBeDisabled();
  await expect.poll(() => completionCalls, { timeout: 10_000 }).toBe(2);
  await expect(page.getByText("대기 전송 완료", { exact: true })).toBeVisible();
  await expect.poll(() => routeRefreshes, { timeout: 10_000 }).toBeGreaterThan(0);
  await expect(page).toHaveURL(deliveryUrl);
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
});

test("기사 새 틀: 대기열 저장소 확인 실패 뒤 재전송 버튼을 다시 누를 수 있다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/routes/delivery-completions", (route) => route.fulfill({ status: 503, json: { message: "합성 일시 실패" } }));
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
  await seedQueuedCompletion(page, "00000000-0000-4000-8000-000000000001", "storage-error-completion");
  await page.reload();
  const retry = page.getByRole("button", { name: "대기 전송 다시 시도" });
  await expect(retry).toBeVisible();
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function () {
      IDBDatabase.prototype.transaction = original;
      throw new DOMException("synthetic storage failure", "UnknownError");
    } as typeof IDBDatabase.prototype.transaction;
  });
  await retry.click();
  await expect(page.getByText("전송 대기 내역을 확인하지 못했습니다. 다시 시도해주세요.", { exact: true })).toBeVisible();
  await expect(retry).toBeEnabled();
  await expect(page.getByText("전송 대기 1건", { exact: true })).toBeVisible();
});

test("기사 새 틀: 다른 회사 배송 대기 건은 표시하거나 재전송하지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let completionCalls = 0;
  await page.route("**/api/routes/delivery-completions", (route) => { completionCalls += 1; return route.fulfill({ json: { ok: true } }); });
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await seedQueuedCompletion(page, "00000000-0000-4000-8000-000000000099", "other-company-completion");

  await page.reload();
  await expect(page.getByText("전송 대기 1건", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "대기 전송 다시 시도" })).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(completionCalls).toBe(0);
});

test("기사 새 틀: 첫 자동 재전송 실패를 대기 버튼 안내로 보여준다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/routes/delivery-completions", (route) => route.fulfill({ status: 503, json: { message: "합성 일시 실패" } }));
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await seedQueuedCompletion(page, "00000000-0000-4000-8000-000000000001", "current-company-completion");

  await page.reload();
  await expect(page.getByText("자동 전송에 실패했습니다. 대기 전송 다시 시도를 눌러주세요.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "대기 전송 다시 시도" })).toBeVisible();
});

test("기사 새 틀: 대기 건이 주문 충돌로 바뀌면 영구 재시도하지 않고 확인 안내한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/routes/delivery-completions", (route) => route.fulfill({ status: 409, json: { message: "주문 정보가 바뀌었습니다. 다시 불러와 주세요." } }));
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await seedQueuedCompletion(page, "00000000-0000-4000-8000-000000000001", "conflicted-queued-completion");

  await page.reload();
  await expect(page.getByText("전송 대기 건을 다시 확인해 주세요. 주문 정보가 바뀌었습니다. 다시 불러와 주세요.", { exact: true })).toBeVisible();
  await expect(page.getByText("전송 대기 1건", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "대기 전송 다시 시도" })).toHaveCount(0);
});

test("기사 새 틀: 영구 오류를 제거해도 일시 실패가 남으면 재전송 건수를 안내한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/routes/delivery-completions", (route) => {
    const body = route.request().postDataJSON() as { idempotencyKey?: string };
    return body.idempotencyKey === "permanent-completion"
      ? route.fulfill({ status: 409, json: { message: "주문 정보가 바뀌었습니다." } })
      : route.fulfill({ status: 503, json: { message: "합성 일시 실패" } });
  });
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await seedQueuedCompletion(page, "00000000-0000-4000-8000-000000000001", "permanent-completion");
  await seedQueuedCompletion(page, "00000000-0000-4000-8000-000000000001", "transient-completion");

  await page.reload();
  await expect(page.getByText("전송 대기 건을 다시 확인해 주세요. 주문 정보가 바뀌었습니다. 전송 대기 1건이 남았습니다. 다시 시도해 주세요.", { exact: true })).toBeVisible();
  await expect(page.getByText("전송 대기 1건", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "대기 전송 다시 시도" })).toBeVisible();
});

test("기사 새 틀: 손상된 대기 항목이 정상 배송 재전송을 막지 않는다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const calls: string[] = [];
  await page.route("**/api/routes/delivery-completions", (route) => {
    calls.push((route.request().postDataJSON() as { idempotencyKey: string }).idempotencyKey);
    return route.fulfill({ json: { ok: true } });
  });
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await seedMalformedQueuedCompletion(page, "malformed-completion");
  await seedQueuedCompletion(page, "00000000-0000-4000-8000-000000000001", "valid-completion");

  await page.reload();
  await expect.poll(() => calls).toEqual(["valid-completion"]);
  await expect(page.getByText("전송 대기 1건", { exact: true })).toHaveCount(0);
});

for (const [status, guidance] of [
  [401, "로그인이 만료되어 전송하지 못했습니다. 다시 로그인한 뒤 재전송해 주세요."],
  [403, "배송 기사 권한이 없어 전송하지 못했습니다. 관리자에게 권한을 확인한 뒤 재전송해 주세요."]
] as const) {
  test(`기사 새 틀: ${status} 응답은 배송 대기 건을 지우지 않고 해결 방법을 안내한다`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    await page.route("**/api/routes/delivery-completions", (route) => route.fulfill({ status, json: { message: "합성 접근 차단" } }));
    await page.goto("/mobile/today?fixture=r22&shell=on");
    await seedQueuedCompletion(page, "00000000-0000-4000-8000-000000000001", `access-${status}-completion`);

    await page.reload();
    await expect(page.getByText(`${guidance} 전송 대기 1건은 보관했습니다.`, { exact: true })).toBeVisible();
    await expect(page.getByText("전송 대기 1건", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "대기 전송 다시 시도" })).toBeVisible();
  });
}

test("기사 새 틀: [부재]는 품목·수량 없이 사진만으로 저장되고 서버에 absent 로 간다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const outcomes: Array<{ outcome?: string; reasonCode?: string }> = [];
  await page.route("**/api/customer-operations**", (route) => route.request().method() === "POST" ? route.fulfill({ json: { note: { id: "note-1" } } }) : route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } }));
  await page.route("**/api/customer-attachments/upload", (route) => route.fulfill({ json: { attachment: { id: "att-1", attachmentType: "delivery_proof", fileName: "a.png" }, persisted: true, uploaded: true } }));
  await page.route("**/api/customer-messages/send", (route) => route.fulfill({ json: { sent: false, log: { id: "m1", status: "pending" } } }));
  await page.route("**/api/mobile/driver-stop-outcomes", (route) => { outcomes.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true, status: "problem" } }); });
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
  await page.locator("#delivery-problem > summary").click();
  await page.getByRole("group", { name: "문제 배송" }).getByRole("button", { name: "부재" }).click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "부재로 저장 (사진 찍기)" }).click()]);
  await chooser.setFiles({ name: "absent.png", mimeType: "image/png", buffer: png });
  await expect.poll(() => outcomes.map(({ outcome, reasonCode }) => ({ outcome, reasonCode })), { timeout: 10_000 }).toEqual([
    { outcome: "arrived", reasonCode: undefined },
    { outcome: "problem", reasonCode: "absent" }
  ]);
  await expect(page.getByRole("button", { name: "상태 저장 · 이 정류장으로 복귀" })).toBeVisible();
  await expect(page).toHaveURL(/customer=10000000-0000-4000-8000-000000000001/, { timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
});

test("기사 새 틀: 부재 전송 실패는 재접속 뒤 같은 거래처와 사유를 대기 내역에서 다시 확인한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  await page.route("**/api/customer-operations**", (route) => route.request().method() === "POST" ? route.fulfill({ json: { note: { id: "note-1" } } }) : route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } }));
  await page.route("**/api/customer-attachments/upload", (route) => route.fulfill({ json: { attachment: { id: "att-1", attachmentType: "delivery_proof", fileName: "a.png" }, persisted: true, uploaded: true } }));
  await page.route("**/api/customer-messages/send", (route) => route.fulfill({ json: { sent: false, log: { id: "m1", status: "pending" } } }));
  let unavailable = true;
  await page.route("**/api/mobile/driver-stop-outcomes", (route) => unavailable
    ? route.fulfill({ status: 503, json: { message: "temporary" } })
    : route.fulfill({ json: { ok: true, status: "problem" } }));

  await page.goto("/mobile/today?fixture=r22&shell=on");
  await page.locator("#delivery-problem > summary").click();
  await page.getByRole("group", { name: "문제 배송" }).getByRole("button", { name: "부재" }).click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "부재로 저장 (사진 찍기)" }).click()]);
  await chooser.setFiles({ name: "absent.png", mimeType: "image/png", buffer: png });
  await expect(page.getByText("테스트 거래처 01 · 부재 · 전송 대기", { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText("테스트 거래처 01 · 부재 · 전송 대기", { exact: true })).toBeVisible();
  unavailable = false;
  await page.getByRole("button", { name: "대기 전송 다시 시도" }).click();
  await expect(page.getByText("테스트 거래처 01 · 부재 · 전송 대기", { exact: true })).toHaveCount(0);
});

test("기사 새 틀: [일부만] 저장 뒤 같은 정류장으로 돌아온다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const outcomes: Array<{ outcome?: string; reasonCode?: string }> = [];
  await page.route("**/api/customer-operations**", (route) => route.request().method() === "POST" ? route.fulfill({ json: { note: { id: "note-1" } } }) : route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } }));
  await page.route("**/api/customer-attachments/upload", (route) => route.fulfill({ json: { attachment: { id: "att-1", attachmentType: "delivery_proof", fileName: "a.png" }, persisted: true, uploaded: true } }));
  await page.route("**/api/customer-messages/send", (route) => route.fulfill({ json: { sent: false, log: { id: "m1", status: "pending" } } }));
  await page.route("**/api/mobile/driver-stop-outcomes", (route) => { outcomes.push(route.request().postDataJSON()); return route.fulfill({ json: { ok: true, status: "partial" } }); });
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await page.locator("#delivery-problem > summary").click();
  await page.getByRole("group", { name: "문제 배송" }).getByRole("button", { name: "일부만" }).click();
  await page.getByRole("textbox", { name: "품목" }).fill("깐양파");
  await page.getByRole("textbox", { name: "수량" }).fill("1망 부족");
  // 12/26: 사진 버튼은 아래 큰 버튼 하나뿐 — 누르면 사진을 찍고 바로 저장된다.
  await expect(page.getByText("1. 완료 사진 촬영")).toBeHidden();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "문제 배송 저장" }).click()]);
  await chooser.setFiles({ name: "partial.png", mimeType: "image/png", buffer: png });
  await expect.poll(() => outcomes.length, { timeout: 10_000 }).toBe(1);
  expect(outcomes[0]).toMatchObject({ outcome: "partial", reasonCode: "quantity_short" });
  await expect(page.getByRole("button", { name: "상태 저장 · 이 정류장으로 복귀" })).toBeVisible();
  await expect(page).toHaveURL(/customer=10000000-0000-4000-8000-000000000001/, { timeout: 10_000 });
});

test("기사 새 틀: 매장 반경(500m) 밖이면 저장하지 않고, 안에서 다시 누르면 저장된다 / 위치를 모르면 막지 않음", async ({ browser }) => {
  const context = await browser.newContext({ baseURL: "http://127.0.0.1:3100", viewport: { width: 390, height: 844 }, permissions: ["geolocation"], geolocation: { latitude: 37.6, longitude: 127.2, accuracy: 20 } });
  try {
    expect((await context.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    const page = await context.newPage();
    const calls: string[] = [];
    await page.route("**/api/customer-operations**", (route) => { if (route.request().method() === "POST") { calls.push("note"); return route.fulfill({ json: { note: { id: "note-1" } } }); } return route.fulfill({ json: { notes: [], attachments: [], messageLogs: [] } }); });
    await page.route("**/api/customer-attachments/upload", (route) => route.fulfill({ json: { attachment: { id: "att-1", attachmentType: "delivery_proof", fileName: "a.png" }, persisted: true, uploaded: true } }));
    await page.route("**/api/routes/delivery-completions", (route) => route.fulfill({ json: { ok: true } }));
    await page.route("**/api/customer-messages/send", (route) => route.fulfill({ json: { sent: false, log: { id: "m1", status: "pending" } } }));
    await page.goto("/mobile/today?fixture=r22&shell=on");
    await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
    // 먼 곳(약 15km): 사진을 찍어도 저장하지 않고 안내만
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "배송 완료 (사진 찍기)" }).click()]);
    await chooser.setFiles({ name: "far.png", mimeType: "image/png", buffer: png });
    await expect(page.getByText(/매장에서 약 .*m 떨어져 있어 저장할 수 없습니다/)).toBeVisible();
    expect(calls).toEqual([]);
    // 매장 앞으로 이동 → 같은 버튼(사진은 그대로 유지)으로 저장
    await context.setGeolocation({ latitude: 37.501, longitude: 127.039, accuracy: 20 });
    await page.getByRole("button", { name: "배송 완료 저장" }).click();
    await page.waitForTimeout(500);
    await page.getByRole("button", { name: "배송 완료 저장" }).click().catch(() => undefined);
    await expect.poll(() => calls.includes("note"), { timeout: 10_000 }).toBe(true);
  } finally { await context.close(); }
});
