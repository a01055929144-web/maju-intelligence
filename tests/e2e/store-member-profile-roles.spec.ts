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

for (const width of [390, 1440]) test(`점주 권한 회수 후 이전 초대 링크와 목록이 남지 않는다 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const scope = new URLSearchParams({ companyId: randomUUID(), storeAccountId: randomUUID() });
  let revoked = false;
  let writes = 0;
  await page.route("**/api/store/members**", route => {
    if (revoked) return route.fulfill({ status: 403, json: { message: "구성원 조회 권한이 없습니다." } });
    if (route.request().method() === "POST") {
      writes++;
      return route.fulfill({ json: { inviteUrl: "https://synthetic.invalid/store/member-invite#fixture" } });
    }
    return route.fulfill({ json: { actorMemberId: "owner", actorRole: "owner", profileMode: true,
      members: [{ id: "staff", name: "합성 직원", role: "staff", status: "active", joinedAt: null }] } });
  });
  await page.goto("/store/members?" + scope);
  await page.getByLabel("이름 (구분용)").fill("합성 직원");
  await page.getByRole("button", { name: "초대 링크 만들기" }).click();
  const copy = page.getByRole("button", { name: "링크 복사", exact: true });
  await expect(copy).toBeVisible();
  await expect(page.getByText("합성 직원", { exact: true })).toBeVisible();
  revoked = true;
  await page.getByRole("button", { name: "다시 불러오기" }).click();
  await expect(page.getByText("구성원 조회 권한이 없습니다.", { exact: true })).toBeVisible();
  await expect(copy).toHaveCount(0);
  await expect(page.getByText("합성 직원", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /초대|내보내기|공유/ })).toHaveCount(0);
  expect(writes).toBe(1);
});

for (const method of ["POST", "DELETE"]) for (const width of [390, 1440]) test(`점장 권한으로 바뀐 뒤 ${method === "POST" ? "초대" : "내보내기"}가 거절되면 관리 버튼을 숨긴다 ${width}`, async ({ page }, testInfo) => {
  const message = method === "POST" ? "점주만 구성원을 초대할 수 있습니다." : "점주만 구성원을 내보낼 수 있습니다.";
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const scope = new URLSearchParams({ companyId: randomUUID(), storeAccountId: randomUUID() });
  let role = "owner";
  const writes: string[] = [];
  await page.route("**/api/store/members**", route => {
    const request = route.request();
    if (request.method() !== "GET") {
      writes.push(request.method());
      return route.fulfill({ status: 403, json: { message } });
    }
    return route.fulfill({ json: { actorMemberId: "actor", actorRole: role, profileMode: true,
      members: [{ id: "staff", name: "합성 직원", role: "staff", status: "active", joinedAt: null }] } });
  });
  await page.goto("/store/members?" + scope);
  await expect(page.getByRole("button", { name: "내보내기" })).toBeVisible();
  role = "manager";
  if (method === "POST") {
    await page.getByLabel("이름 (구분용)").fill("합성 초대");
    await page.getByRole("button", { name: "초대 링크 만들기" }).click();
  } else {
    await page.getByRole("button", { name: "내보내기" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "내보내기" }).click();
  }
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(message);
  await expect(page.getByText("점주만 구성원을 초대하거나 내보낼 수 있습니다.")).toBeVisible();
  await expect(page.getByText("합성 직원", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /초대|내보내기|복사|보내기/ })).toHaveCount(0);
  expect(writes).toEqual([method]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await testInfo.attach(method + "-denied-" + width, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});

for (const width of [390, 1440]) test(`매장 역할과 대상에 맞는 관리 버튼만 보인다 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  const scope = new URLSearchParams({ companyId: randomUUID(), storeAccountId: randomUUID() });
  const members = [
    { id: "owner", role: "owner", name: "합성 점주", status: "active" },
    { id: "manager", role: "manager", name: "합성 점장", status: "active" },
    { id: "peer", role: "manager", name: "합성 동료", status: "active" },
    { id: "staff", role: "staff", name: "합성 직원", status: "active" },
    { id: "pending", role: "staff", name: "합성 대기", status: "invited" },
  ];
  const writes: string[] = [];
  let actor = "owner";
  let profileMode = true;
  await page.route("**/api/store/members**", route => {
    if (route.request().method() !== "GET") {
      writes.push(route.request().method());
      return route.abort();
    }
    if (actor === "staff" || actor === "driver") {
      return route.fulfill({ status: 403, json: { message: "구성원을 볼 권한이 없습니다." } });
    }
    return route.fulfill({ json: { actorRole: actor, actorMemberId: actor, profileMode, members } });
  });
  const main = page.getByRole("main");
  const reload = main.getByRole("button", { name: "다시 불러오기" });
  const actions = main.getByRole("button").filter({ hasNotText: "다시 불러오기" });
  const checkLayout = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const small = await main.locator("*").evaluateAll(nodes => nodes.filter(node =>
      node.getClientRects().length && Array.from(node.childNodes).some(n => n.nodeType === 3 && n.textContent?.trim()) &&
      parseFloat(getComputedStyle(node).fontSize) < 12).length);
    expect(small).toBe(0);
  };
  await page.goto("/store/members?" + scope);
  await expect(main.getByText("합성 직원", { exact: true })).toBeVisible();
  await expect(actions).toHaveText(["직원", "점장", "초대 링크 만들기", "내보내기", "내보내기", "내보내기"]);
  await expect(main.getByRole("button", { name: "초대 링크 만들기" })).toBeDisabled();
  await expect(main.getByRole("listitem").filter({ hasText: /합성 점주|합성 대기/ }).getByRole("button")).toHaveCount(0);
  await checkLayout();

  profileMode = false;
  await reload.click();
  await expect(actions).toHaveText(["관리자 초대", "직원 초대", "내보내기", "내보내기", "내보내기"]);
  actor = "manager";
  await reload.click();
  await expect(actions).toHaveText(["직원 초대", "내보내기"]);
  await expect(main.getByRole("listitem").filter({ hasText: "합성 직원" }).getByRole("button", { name: "내보내기" })).toBeEnabled();
  await checkLayout();

  profileMode = true;
  await reload.click();
  await expect(main.getByText("점주만 구성원을 초대하거나 내보낼 수 있습니다.")).toBeVisible();
  await expect(actions).toHaveCount(0);
  await checkLayout();
  for (const deniedRole of ["staff", "driver"]) {
    actor = deniedRole;
    const response = page.waitForResponse(r => r.url().includes("/api/store/members") && r.status() === 403);
    await reload.click();
    await response;
    await expect(main.getByRole("alert")).toHaveText("구성원을 볼 권한이 없습니다.");
    await expect(main.getByRole("listitem")).toHaveCount(0);
    await expect(actions).toHaveCount(0);
    await checkLayout();
  }
  expect(writes).toEqual([]);
});
