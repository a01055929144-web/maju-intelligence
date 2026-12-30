import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`07 오늘 정류장 → 적치 촬영 이동 · ${width}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 390 ? 884 : 900 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    await page.route("https://**/*", route => route.abort());
    await page.goto("/mobile/today?fixture=r22&shell=on", { waitUntil: "domcontentloaded" });
    const progress = page.getByLabel("배송 진행 0/1", { exact: true });
    await expect(progress).toContainText("0곳 완료");
    await expect(progress).toContainText("1곳 남음");
    const card = page.locator("#contact-actions");
    const proof = page.locator("#delivery-proof");
    const open = card.getByRole("link", { name: "적치 촬영", exact: true });
    await expect(open).toBeVisible();
    await expect(open).toHaveAttribute("href", "#delivery-proof");
    await expect(card.getByRole("link", { name: "못 함" })).toHaveAttribute("href", "#delivery-problem");
    await expect(card.getByRole("button", { name: "카카오내비 길 안내" })).toBeVisible();
    await expect(card.getByRole("button", { name: "주소 복사" })).toBeVisible();
    expect(await open.evaluate(element => element.getBoundingClientRect().height)).toBeGreaterThanOrEqual(48);
    await expect(proof).toHaveCount(1);
    await card.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const minFont = await card.locator("button, a").evaluateAll(nodes => Math.min(...nodes
      .filter(node => node.getClientRects().length && node.textContent?.trim())
      .map(node => parseFloat(getComputedStyle(node).fontSize))));
    expect(minFont).toBeGreaterThanOrEqual(12);
    await page.screenshot({ path: info.outputPath("today-actions.png") });
    await open.click();
    await expect(page).toHaveURL(/#delivery-proof$/);
    await expect(proof).toBeInViewport();
    await expect(page.getByTestId("photo-complete")).toHaveCount(1);
    await expect(card.getByTestId("photo-complete")).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("today-proof.png") });

    await card.getByRole("link", { name: "못 함", exact: true }).click();
    const issue = page.locator("#delivery-problem");
    await expect(issue).toBeInViewport();
    await expect(issue.getByRole("button", { name: "반품", exact: true })).toBeVisible();
    await expect(progress).toContainText("1곳 남음");

    await expect(page.getByTestId("photo-complete")).toHaveCount(1);
    await page.screenshot({ path: info.outputPath("today-problem.png") });

    // 외부 길찾기 요청은 브라우저 안에서 끝낸다.
    await page.route("https://map.kakao.com/link/**", route => route.fulfill({ body: "test" }));
    await card.getByRole("button", { name: "카카오내비 길 안내" }).click();
    await expect(page).toHaveURL(/^https:\/\/map\.kakao\.com\/link\/to\/.+$/);
  });
}
