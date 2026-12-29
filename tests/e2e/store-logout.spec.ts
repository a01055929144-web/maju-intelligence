import { expect, test } from "@playwright/test";

// ST-1(12/7): 매장 로그아웃 — PC는 사이드바 맨 아래, 휴대폰은 '내 매장' 맨 아래. 누르면 매장 로그인만 풀리고 첫 화면으로.
for (const width of [1440, 390]) test(`ST-1 매장 로그아웃 (${width}px)`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  let calls = 0;
  await page.route("**/api/store/logout", route => { calls += 1; return route.fulfill({ json: { ok: true } }); });
  await page.goto("/store?fixture=s1-single&view=info");
  const button = page.getByRole("button", { name: "로그아웃", exact: true }).filter({ visible: true });
  await expect(button).toHaveCount(1);
  // 휴대폰은 손가락 크기(44px) 보장. PC는 공용 Button sm(h-9)을 쓰고, PC 기본 글자 크기를 줄여 두어 실제 px은 더 작게 잡힌다.
  if (width === 390) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  if (width === 1440) await expect(page.getByRole("button", { name: "이 브라우저의 모든 MAJU 로그인 해제" })).toBeVisible();
  await page.screenshot({ path: info.outputPath(`st1-store-logout-${width}.png`), fullPage: true });
  await button.click();
  await expect(page).toHaveURL(/\/store$/);
  expect(calls).toBe(1);
  // 로그아웃 뒤 첫 화면(로그인 전 안내). CI는 매장 로그인 스위치가 꺼져 있어 카카오 버튼 대신 안내 문구로 확인.
  await expect(page.getByText("첫 가입은 받은 견적서·단가표 링크에서 진행합니다.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "로그아웃", exact: true }).filter({ visible: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});
