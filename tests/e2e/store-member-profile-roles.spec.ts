import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) test(`매장 통합 점장은 목록만 보고 지점별 관리자는 직원만 초대한다 ${width}`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const scope = new URLSearchParams({ companyId: randomUUID(), storeAccountId: randomUUID() });
  let profileMode = true;
  let denied = false;
  const writes: string[] = [];
  await page.route("**/api/store/members**", route => {
    const request = route.request();
    if (request.method() !== "GET") {
      writes.push(request.method());
      return route.fulfill({ status: 403, json: {} });
    }
    if (denied) return route.fulfill({ status: 403, json: { message: "구성원 조회 권한이 없습니다." } });
    return route.fulfill({ json: {
      actorMemberId: "manager", actorRole: "manager", profileMode,
      members: [{ id: "staff", name: "합성 직원", role: "staff", status: "active", joinedAt: null }],
    } });
  });
  await page.goto("/store/members?" + scope);
  const staff = page.getByRole("button", { name: "직원 초대", exact: true });
  const remove = page.getByRole("button", { name: "내보내기" });
  const reload = page.getByRole("button", { name: "다시 불러오기" });
  await expect(page.getByText("합성 직원", { exact: true })).toBeVisible();
  await expect(page.getByText("점주만 구성원을 초대하거나 내보낼 수 있습니다.")).toBeVisible();
  await expect(page.getByRole("button", { name: /초대|내보내기|복사/ })).toHaveCount(0);
  await expect(reload).toBeEnabled();
  expect(await reload.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await testInfo.attach("members-" + width, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });

  profileMode = false;
  await reload.click();
  await expect(staff).toBeEnabled();
  await expect(remove).toBeEnabled();
  await expect(page.getByRole("button", { name: "관리자 초대" })).toHaveCount(0);
  denied = true;
  await reload.click();
  await expect(page.getByRole("alert").and(page.getByText("구성원 조회 권한이 없습니다.", { exact: true }))).toBeVisible();
  await expect(page.getByText("합성 직원")).toHaveCount(0);
  await expect(staff).toHaveCount(0);
  await expect(remove).toHaveCount(0);
  expect(writes).toEqual([]);
});
