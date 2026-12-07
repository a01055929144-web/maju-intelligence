import { expect, test } from "@playwright/test";

// 디자인 고정 규칙 견본(/admin/design): 로고·상태 배지·버튼 높이·공용 표가 규칙대로 보인다.
for (const width of [1440, 390]) {
  test(`디자인 견본은 ${width}px에서 규칙대로 보인다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    const login = await page.request.post("/api/admin/login", {
      data: { email: "ci-admin@example.test", password: "ci-admin-layout-password-2026" },
    });
    expect(login.ok()).toBeTruthy();

    await page.goto("/admin/design");
    await expect(page.getByRole("heading", { name: "디자인 고정 규칙 견본" })).toBeVisible();
    await expect(page.getByText("배송 완료").first()).toBeVisible();

    const save = page.getByRole("button", { name: "저장 (주 버튼)" });
    const height = (await save.boundingBox())?.height ?? 0;
    // 높이는 rem 기준(휴대폰 2.75rem=44px · PC 2.5rem=40px). 화면 폭에 따라 html 글자 기준(100%·94%·88%)이 달라진다.
    const rootPx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(Math.abs(height - (width === 390 ? 2.75 : 2.5) * rootPx)).toBeLessThan(1);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ fullPage: true, path: `test-results/design-sample-${width}.png` });
  });
}
