import { expect, test } from "@playwright/test";

test("거래처를 바꾸면 이전 원장과 뒤늦은 조회 결과가 현재 원장에 섞이지 않는다", async ({ page }) => {
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" },
  })).ok()).toBeTruthy();

  await page.route(/\/api\/business-documents(?:\?|$)/, (route) => {
    const options = new URL(route.request().url()).searchParams.get("mode") === "options";
    return route.fulfill({ json: options ? {
      customers: [{ id: "a", name: "합성거래처 A" }, { id: "b", name: "합성거래처 B" }],
      suppliers: [], products: [], supplierProducts: [],
    } : { items: [] } });
  });

  let finishReadA!: () => void;
  const readA = new Promise<void>((resolve) => { finishReadA = resolve; });
  let releaseA!: () => void;
  const release = new Promise<void>((resolve) => { releaseA = resolve; });
  let finishResponseA!: () => void;
  const responseA = new Promise<void>((resolve) => { finishResponseA = resolve; });
  let countA = 0;
  await page.route("**/api/partner-ledger?**", async (route) => {
    const isA = new URL(route.request().url()).searchParams.get("partnerId") === "a";
    if (isA && ++countA === 2) {
      finishReadA();
      await release;
    }
    try {
      await route.fulfill({ json: {
        openingBalance: 0, closingBalance: 100,
        entries: [{ id: isA ? "a-entry" : "b-entry", entry_date: "2026-12-03", entry_type: "sale",
          memo: isA ? "합성 A 원장 메모" : "합성 B 원장 메모", amount: 100, runningBalance: 100 }],
      } });
    } finally {
      if (isA && countA === 2) finishResponseA();
    }
  });

  await page.goto("/operations/documents");
  await page.getByRole("button", { name: "거래처원장", exact: true }).click();
  const partner = page.getByRole("combobox").filter({ has: page.getByRole("option", { name: "합성거래처 B" }) });
  const lookup = page.getByRole("button", { name: "원장 조회" });
  await partner.selectOption("a");
  await lookup.click();
  await expect(page.getByText("합성 A 원장 메모")).toBeVisible();
  await lookup.click();
  await readA;
  try {
    await partner.selectOption("b");
    await expect(page.getByText("합성 A 원장 메모")).toHaveCount(0);
    await lookup.click();
    await expect(page.getByText("합성 B 원장 메모")).toBeVisible();
  } finally {
    releaseA();
  }
  await responseA;
  await expect(page.getByText("합성 B 원장 메모")).toBeVisible();
  await expect(page.getByText("합성 A 원장 메모")).toHaveCount(0);
  await page.locator('input[type="date"]').first().fill("2026-12-02");
  await expect(page.getByText("합성 B 원장 메모")).toHaveCount(0);
});
