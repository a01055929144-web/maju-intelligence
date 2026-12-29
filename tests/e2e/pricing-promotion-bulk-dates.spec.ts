import { expect, test } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";

for (const kind of ["행사", "임박"] as const) for (const width of [1440, 390]) test(`${kind} 선택 기간 변경은 다른 값을 보존하고 실패 항목만 다시 시도한다 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1000 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  let failOnce = true;
  const rows = [1, 2].map((number) => ({
    id: `30000000-0000-4000-8000-${String(number).padStart(12, "0")}`, productId: `20000000-0000-4000-8000-${String(number).padStart(12, "0")}`,
    name: `합성 ${kind} ${number}`, displayName: `합성 ${kind} ${number}`, startsOn: "2026-01-01", endsOn: "2099-12-31",
    cost: 8000 + number, regularCost: 8000 + number, margin: 25, price: 10000 + number, stock: 30, perStoreLimit: 5,
    allowSheet: true, badge: kind, revision: 2, taxType: "exempt",
  }));
  const writes: Array<{ id: string; content: Record<string, unknown> }> = [];
  await page.route("**/api/pricing-documents*", async (route) => {
    const body = route.request().method() === "POST" ? route.request().postDataJSON() : {};
    const action = body.action || new URL(route.request().url()).searchParams.get("action") || "list";
    if (action === "promotions") return route.fulfill({ json: { result: rows, manager: true } });
    if (action === "save-promotion") {
      writes.push(body);
      if (body.id === rows[1].id && failOnce) { failOnce = false; return route.fulfill({ status: 409, json: { message: "합성 충돌" } }); }
      const row = rows.find((item) => item.id === body.id)!;
      Object.assign(row, body.content, { revision: row.revision + 1 });
      return route.fulfill({ json: { result: { revision: row.revision }, manager: true } });
    }
    return route.fulfill({ json: { result: [], manager: true } });
  });
  await page.goto(`/revenue/pricing/promotions?companyId=${companyId}`);
  if (kind === "임박") await page.getByRole("tab", { name: "임박", exact: true }).click();
  await page.getByLabel("걸러진 2줄 전체 선택").check();
  await page.getByRole("button", { name: "선택 기간 변경", exact: true }).click();
  const panel = page.getByRole("region", { name: `${kind} 기간 일괄 변경` });
  await expect(panel).toContainText("선택 2개");
  await panel.getByRole("button", { name: "기간 변경", exact: true }).click();
  await expect(panel).toContainText("시작일과 종료일을 올바르게 입력");
  await panel.getByLabel("시작일", { exact: true }).fill("2027-01-02");
  await panel.getByLabel(kind === "임박" ? "유통기한(그날 종료)" : "종료일", { exact: true }).fill("2027-02-03");
  await panel.getByRole("button", { name: "기간 변경", exact: true }).click();
  await expect(panel).toContainText("1개 반영 · 1개 실패");
  await panel.getByRole("button", { name: "실패 항목 다시 시도", exact: true }).click();
  await expect(panel).not.toBeVisible();
  await expect(page.getByText(`2개 ${kind} 기간을 변경했습니다.`)).toBeVisible();
  expect(writes).toHaveLength(3);
  for (const write of writes) expect(write.content).toMatchObject({ startsOn: "2027-01-02", endsOn: "2027-02-03", cost: expect.any(Number), margin: 25, stock: 30, perStoreLimit: 5, allowSheet: true, badge: kind, taxType: "exempt" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
});
