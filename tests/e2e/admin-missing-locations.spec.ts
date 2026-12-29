import { expect, test } from "@playwright/test";

const path = "/admin/operations/unlocated-leads";
const api = "/api/admin/leads/fix-address";

test("관리자 세션이 없으면 주소를 요청하지 않는다", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**" + api + "**", route => { requests.push(route.request().method()); return route.abort(); });
  await page.goto(path);
  await expect(page).toHaveURL(/\/admin\/login/);
  expect(requests).toEqual([]);
});

for (const width of [1440, 390]) {
  test(`위치 확인 · 회사 분리와 주소 재시도 ${width}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const login = await page.request.post("/api/admin/login", { data: { email: "ci-admin@example.test", password: "ci-admin-layout-password-2026" } });
    expect(login.ok()).toBeTruthy();
    const companies = [
      { companyId: "alpha", companyName: "합성 가", count: 2 },
      { companyId: "beta", companyName: "합성 나", count: 1 }
    ];
    const first = { leadId: "a", businessName: "합성매장", address: "모의 구역 가", revision: "opaque-A", status: "failed" };
    const second = { leadId: "b", address: "모의 구역 나", revision: "opaque-B", status: "waiting" };
    const calls: string[] = [];
    let attempts = 0;
    await page.route("**" + api + "**", async route => {
      const request = route.request();
      const url = new URL(request.url());
      calls.push(url.search);
      if (request.method() === "GET") {
        const company = url.searchParams.get("companyId");
        const items = url.searchParams.get("group") === "empty" ? [{ ...first, address: "" }] : company === "alpha" ? [first, second].slice(attempts >= 2 ? 1 : 0) : company === "beta" ? [{ ...second, address: "모의 구역 다" }] : [];
        return route.fulfill({ json: { companies, items, page: 1, pageSize: 25, total: items.length } });
      }
      expect(url.search).toBe("");
      if (request.method() === "POST") {
        expect(request.postDataJSON()).toEqual({ companyId: "alpha", leadId: "b", revision: "opaque-B" });
        return route.fulfill({ json: { status: "retrying", revision: "opaque-C" } });
      }
      expect(request.method()).toBe("PATCH");
      expect(request.postDataJSON()).toEqual({ companyId: "alpha", leadId: "a", address: "모의 변경", immediate: true, revision: attempts ? "opaque-D" : "opaque-A" });
      attempts++;
      return route.fulfill({ json: { status: attempts === 1 ? "failed" : "resolved", revision: "opaque-D" } });
    });
    await page.goto(path);
    const select = page.getByLabel("회사별 미확인 건수");
    await expect(select).toBeVisible();
    expect(calls.every(query => !query)).toBe(true);
    await select.selectOption("beta");
    await expect(page.getByText("모의 구역 다")).toBeVisible();
    await select.selectOption("alpha");
    await expect(page.getByText("모의 구역 다")).toHaveCount(0);
    await expect(page.getByText(first.address)).toBeVisible();
    expect(calls.at(-1)).toBe("?companyId=alpha&page=1");
    await page.getByRole("button", { name: "주소 없음", exact: true }).click();
    await expect(page.getByText(/주소를 입력하세요/)).toBeVisible();
    await expect(page.getByText(first.address)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "다시 찾기" })).toBeDisabled();
    expect(calls.at(-1)).toBe("?companyId=alpha&page=1&group=empty");
    await page.getByRole("button", { name: "전체", exact: true }).click();
    await expect(page.getByText(first.address)).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("list.png"), fullPage: true });
    await page.getByRole("button", { name: "주소 고치기" }).first().click();
    const input = page.getByLabel("새 주소");
    await input.fill("모의 변경");
    const save = page.getByRole("button", { name: "지금 찾기" });
    await save.click();
    await expect(page.getByText(/원래 주소/)).toBeVisible();
    await expect(input).toHaveValue("모의 변경");
    await expect(page.getByText(first.address)).toBeVisible();
    await expect(select).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath("failed.png"), fullPage: true });
    await save.click();
    await expect(page.getByText("위치를 찾았습니다.")).toBeVisible();
    await expect(page.getByText(first.address)).toHaveCount(0);
    await page.getByRole("button", { name: "다시 찾기" }).click();
    await expect(page.getByText("다시 찾는 중", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "다시 찾기" })).toHaveCount(0);
  });
}
