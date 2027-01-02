import { expect, type Locator, type Page } from "@playwright/test";

// 화면별 합성 데이터 주입·진입은 해당 어댑터 시험에서 맡는다.
export async function expectCrmInbox(page: Page, subject: string) {
  const search = page.getByRole("textbox", { name: "매장명 검색" });
  await search.fill(subject);
  const row = page.getByRole("button", { name: subject });
  await row.click();
  await expect(page.getByRole("button", { name: subject, pressed: true })).toBeVisible();
  const detail = page.getByRole("heading", { level: 3, name: subject }).locator("..");
  await expect(detail).toBeVisible();
  const stages = detail.getByRole("list", { name: "진행 단계" });
  await expect(stages.getByRole("listitem")).toHaveCount(3);
  await expect(stages.locator('[aria-current="step"]')).toHaveCount(1);
  const listBox = (await row.boundingBox())!;
  const detailBox = (await detail.boundingBox())!;
  if (page.viewportSize()!.width === 390) {
    expect(detailBox.y).toBeGreaterThan(listBox.y + listBox.height);
  } else {
    expect(detailBox.x).toBeGreaterThanOrEqual(listBox.x + listBox.width);
  }
  return detail;
}

// 리드에서는 목록을 다시 만들지 않고 영업기록 탭의 이력만 같은 기준으로 비교한다.
export async function expectCrmTimeline(scope: Locator, actor: string, action: string) {
  const timeline = scope.getByRole("list", { name: "처리 이력" }).filter({ hasText: actor });
  await expect(timeline).toBeVisible();
  const event = timeline.getByRole("listitem").filter({ hasText: actor }).filter({ hasText: action });
  await expect(event).toHaveCount(1);
  await expect(event).toBeVisible();
  expect(await timeline.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await scope.evaluate(el => el.ownerDocument.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
