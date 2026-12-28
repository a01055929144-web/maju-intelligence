import { expect, test } from "@playwright/test";

// 12/27 CC-F9: 직원 휴대폰 홈 맨 위 "매장 문의" — [연락함]·[끝냄]. 합성 값만(번호는 가린 값).
test("휴대폰 홈 매장 문의: 새 문의가 위에, 연락함·끝냄 저장", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const rows = [
    { id: "00000000-0000-4000-8000-0000000000f1", store_name: "합성 연락한 식당", phoneMasked: "010-****-0001", preferred_time: null, interest: null, status: "contacted", created_at: "2026-12-27T08:00:00Z" },
    { id: "00000000-0000-4000-8000-0000000000f2", store_name: "합성 새 식당", phoneMasked: "010-****-0002", preferred_time: "break", interest: "채소 단가", status: "new", created_at: "2026-12-27T07:00:00Z", leadId: "00000000-0000-4000-8000-0000000000a2", leadName: "합성 새 식당 (리드)" },
    { id: "00000000-0000-4000-8000-0000000000f3", store_name: "합성 끝난 식당", phoneMasked: "010-****-0003", preferred_time: null, interest: null, status: "closed", created_at: "2026-12-27T09:00:00Z" }
  ];
  const patches: unknown[] = [];
  await page.route("**/api/public/store-inquiries**", async (route) => {
    if (route.request().method() === "PATCH") { patches.push(route.request().postDataJSON()); return route.fulfill({ json: { inquiry: { status: (route.request().postDataJSON() as { status: string }).status } } }); }
    if (new URL(route.request().url()).searchParams.get("id")) return route.fulfill({ json: { phone: "01000000002" } });
    return route.fulfill({ json: { inquiries: rows } });
  });
  await page.goto("/mobile/sales");
  const card = page.getByRole("region", { name: "매장 문의" });
  await expect(card).toContainText("새 문의 1");
  const items = card.getByRole("listitem");
  await expect(items).toHaveCount(2);
  await expect(items.first()).toContainText("합성 새 식당");
  await expect(items.first()).toContainText("편한 시간 브레이크");
  await expect(items.first()).toContainText("채소 단가");
  await expect(card).not.toContainText("합성 끝난 식당");
  // CC-F11: 리드와 맞은 문의는 [리드 보기]로 그 리드를 연다. 안 맞은 문의엔 없다.
  await expect(items.first().getByRole("link", { name: /리드 보기/ })).toHaveAttribute("href", "/leads/00000000-0000-4000-8000-0000000000a2?type=permit");
  // 12/28: [번호 보기] → 그 문의 번호(누르면 전화)·복사. 합성 번호만.
  await items.first().getByRole("button", { name: /번호 보기/ }).click();
  await expect(items.first().getByRole("link", { name: /전화 걸기/ })).toHaveAttribute("href", "tel:01000000002");
  await expect(items.first()).toContainText("010-0000-0002");
  await expect(items.nth(1).getByRole("link", { name: /리드 보기/ })).toHaveCount(0);
  await items.first().getByRole("button", { name: "연락함" }).click();
  await expect(card).not.toContainText("새 문의 1");
  await card.getByRole("listitem").filter({ hasText: "합성 연락한 식당" }).getByRole("button", { name: "끝냄" }).click();
  await expect(card.getByRole("listitem")).toHaveCount(1);
  expect(patches).toEqual([{ id: rows[1].id, status: "contacted" }, { id: rows[0].id, status: "closed" }]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
