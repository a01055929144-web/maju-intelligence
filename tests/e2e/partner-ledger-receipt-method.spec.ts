import { expect, test } from "@playwright/test";

test("records bank or card receipts and retries with the original payment method and key", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();
  const customer = { id: "fixture-customer", name: "합성 매출처" };
  const otherCustomer = { id: "fixture-other-customer", name: "다른 합성 매출처" };
  let releaseFirstResponse!: () => void;
  const firstResponse = new Promise<void>((resolve) => { releaseFirstResponse = resolve; });
  let releaseReplayResponse!: () => void;
  const replayResponse = new Promise<void>((resolve) => { releaseReplayResponse = resolve; });
  const supplier = { id: "fixture-supplier", name: "합성 매입처" };
  const payments: Array<{ paymentMethod: string; idempotencyKey: string; partnerType: string; companyId: string; partnerId: string }> = [];
  await page.route("**/api/business-documents**", (route) => route.fulfill({ json:
    new URL(route.request().url()).searchParams.get("mode") === "options"
      ? { customers: [customer, otherCustomer], suppliers: [supplier], products: [], supplierProducts: [] } : { items: [] },
  }));
  await page.route("**/api/partner-ledger**", async (route) => {
    if (route.request().method() !== "POST") return route.fulfill({ json: {
      paymentEnabled: true, openingBalance: 0, closingBalance: 0, entries: [],
    } });
    payments.push(route.request().postDataJSON());
    if (payments.length === 1) {
      // Simulate a receipt whose write succeeded but whose response was lost.
      await firstResponse;
      return route.fulfill({ status: 503, json: { message: "합성 응답 실패" } });
    }
    if (payments.length === 2) await replayResponse;
    return route.fulfill({ json: { entry: {} } });
  });

  await page.goto("/operations/documents");
  await page.getByRole("button", { name: "거래처원장", exact: true }).click();
  const lookup = page.getByRole("button", { name: "원장 조회" });
  const partner = page.getByLabel("원장 거래처", { exact: true });
  const method = page.getByLabel("수납 수단");
  await partner.selectOption(customer.id);
  await lookup.click();
  await expect(method).toHaveValue("bank");
  await method.selectOption("card");
  const record = async (title: string, label: string) => {
    await page.getByRole("button", { name: title, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: title });
    await dialog.getByLabel(label).fill("2000");
    await dialog.getByRole("button", { name: "등록", exact: true }).click();
  };
  await record("입금 등록", "입금액");
  await expect.poll(() => payments.length).toBe(1);
  const retry = page.getByRole("button", { name: "같은 키로 재시도" });
  const discard = page.getByRole("button", { name: "이 등록을 취소하고 새로 시작" });
  await expect(retry).toBeDisabled();
  await expect(page.getByRole("button", { name: "입금 재시도", exact: true })).toBeDisabled();
  await expect(discard).toHaveCount(0);
  releaseFirstResponse();
  await expect(page.getByText("합성 응답 실패")).toBeVisible();
  await expect(method).toHaveCount(0);
  await expect(discard).toHaveCount(0);

  await page.reload();
  await page.getByRole("button", { name: "거래처원장", exact: true }).click();
  await expect(partner).toHaveValue(customer.id);
  await expect(discard).toHaveCount(0);
  await retry.click();
  await expect.poll(() => payments.length).toBe(2);
  expect(payments[0]).toMatchObject({ paymentMethod: "card", partnerType: "customer" });
  expect(payments[1]).toEqual(payments[0]);

  const otherAttempt = { ...payments[0], partnerId: otherCustomer.id, idempotencyKey: "other-fixture-key" };
  const otherKey = "maju:partner-payment:v1:" + encodeURIComponent(otherAttempt.companyId) + ":customer:" + encodeURIComponent(otherCustomer.id);
  await page.evaluate(({ key, attempt }) => sessionStorage.setItem(key, JSON.stringify(attempt)), { key: otherKey, attempt: otherAttempt });
  await partner.selectOption(otherCustomer.id);
  await expect(page.getByText(/미완료 입금.*다른 합성 매출처/)).toBeVisible();
  releaseReplayResponse();
  await expect(retry).toBeEnabled();
  expect(await page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) || "null"), otherKey)).toEqual(otherAttempt);
  await partner.selectOption(customer.id);
  await lookup.click();
  await expect(retry).toHaveCount(0);

  await method.selectOption("bank");
  await record("입금 등록", "입금액");
  await expect.poll(() => payments.length).toBe(3);
  expect(payments[2]).toMatchObject({ paymentMethod: "bank", partnerType: "customer" });
  expect(payments[2].idempotencyKey).not.toBe(payments[0].idempotencyKey);

  await page.getByLabel("원장 거래처 구분").selectOption("supplier");
  await partner.selectOption(supplier.id);
  await lookup.click();
  await expect(page.getByRole("button", { name: "지급 등록", exact: true })).toBeVisible();
  await expect(method).toHaveCount(0);
  await record("지급 등록", "지급액");
  await expect.poll(() => payments.length).toBe(4);
  expect(payments[3]).toMatchObject({ paymentMethod: "bank", partnerType: "supplier" });
});
