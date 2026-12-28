import { expect, test, type Page, type TestInfo } from "@playwright/test";

// CC29-13: MOBILE_SHELL_V2를 켠 390px에서 기사·영업·매장 흐름이 끊기지 않는지 한 번에 확인한다(합성 fixture).
const companyId = "00000000-0000-4000-8000-000000000001";
test.skip(!(process.env.FEATURE_MOBILE_SHELL_V2_COMPANY_IDS || "").split(",").includes(companyId), "Run with MOBILE_SHELL_V2 enabled for the synthetic company");

async function shot(page: Page, info: TestInfo, name: string) {
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} 가로 넘침`).toBeLessThanOrEqual(1);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBe(true);
});

test("기사: 하단 메뉴는 모두 주소 이동이고 오늘 코스 → 배송 완료 화면이 이어진다", async ({ page }, info) => {
  await page.goto("/mobile/today?fixture=r22&shell=on");
  await expect(page.getByRole("heading", { name: "테스트 거래처 01" })).toBeVisible();
  await shot(page, info, "driver-today");
  const links = page.getByRole("navigation", { name: "기사 하단 메뉴" }).getByRole("link");
  expect(await links.count()).toBeGreaterThanOrEqual(4);
  for (const link of await links.all()) expect(await link.getAttribute("href"), "스크롤 앵커가 아닌 실제 주소").toMatch(/^\/(?!\/)/);
  // 12/21 대표: [도착]·[배송 완료] 대신 [사진 찍고 완료] 하나 — 누르면 바로 카메라(파일 선택)가 열린다.
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByTestId("photo-complete").click()]);
  expect(chooser.isMultiple()).toBe(true);
  // 새 틀의 완료 조작은 슬라이더가 아니라 큰 버튼 하나(CC29-13b ②)
  await expect(page.getByRole("button", { name: "배송 완료 (사진 찍기)" })).toBeVisible();
  await page.locator("#delivery-problem > summary").click();
  await page.getByText("수량 다름", { exact: false }).first().click();
  await expect(page.getByRole("spinbutton", { name: "깐양파 받은 수량" })).toHaveValue("2");
  await shot(page, info, "driver-complete");
});

test("영업: 지도 → 리드 → 기록으로 가고 뒤로가기가 되돌아온다", async ({ page }, info) => {
  await page.goto("/mobile/map?fixture=m2&tab=new");
  const nav = page.getByRole("navigation", { name: "직원 모바일 메뉴" });
  await expect(nav).toBeVisible();
  await shot(page, info, "sales-map");
  await nav.getByRole("link", { name: "리드", exact: true }).click();
  await expect(page).toHaveURL(/\/mobile\/leads$/, { timeout: 45_000 });
  await shot(page, info, "sales-leads");
  await nav.getByRole("link", { name: "기록", exact: true }).click();
  await expect(page).toHaveURL(/\/mobile\/history$/, { timeout: 45_000 });
  await expect(page.getByText("등록된 리마인드가 없습니다.")).toBeVisible();
  await shot(page, info, "sales-history");
  await page.goBack();
  await expect(page).toHaveURL(/\/mobile\/leads$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/mobile\/map/);
});

test("매장: 하단 메뉴 탭이 주소를 바꾸고 뒤로가기로 돌아온다", async ({ page }, info) => {
  await page.goto("/store?fixture=s1-single");
  const nav = page.getByRole("navigation", { name: "매장 메뉴" });
  await expect(nav).toBeVisible();
  await shot(page, info, "store-home");
  await nav.getByRole("link", { name: "주문", exact: true }).click();
  await expect(page).toHaveURL(/view=order/);
  await shot(page, info, "store-order");
  await nav.getByRole("link", { name: "주문 내역", exact: true }).click();
  await expect(page).toHaveURL(/view=(history|orders)/);
  await expect(page.getByRole("heading", { name: "최근 주문" })).toBeVisible();
  await shot(page, info, "store-history");
  await page.goBack();
  await expect(page).toHaveURL(/view=order/);
});

test("12/28 매장: 아래 메뉴는 스크롤해도 화면 아래에 붙어 있고 주문 화면에서도 누를 수 있다 (390)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/store?fixture=s1-single");
  const nav = page.getByRole("navigation", { name: "매장 메뉴" });
  await expect(nav).toBeVisible();
  await page.mouse.wheel(0, 3000);
  await expect.poll(async () => {
    const box = await nav.boundingBox();
    return box ? Math.round(box.y + box.height) : 0;
  }).toBeGreaterThanOrEqual(840);
  await nav.getByRole("link", { name: "주문", exact: true }).click();
  await expect(page).toHaveURL(/view=order/);
  await page.mouse.wheel(0, 3000);
  await nav.getByRole("link", { name: "주문 내역", exact: true }).click();
  await expect(page).toHaveURL(/view=(history|orders)/);
});

test("12/28 매장: 주문하기(#단가표)로 들어온 뒤에도 [주문 내역]·[내 매장]으로 이동한다 (390)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/store?fixture=fo3-order&view=order#synthetic-fo3");
  const nav = page.getByRole("navigation", { name: "매장 메뉴" });
  await expect(nav.getByRole("link", { name: "주문 내역", exact: true })).toHaveAttribute("href", "/store?fixture=fo3-order&view=history");
  await expect(nav.getByRole("link", { name: "주문", exact: true })).toHaveAttribute("href", /#synthetic-fo3$/);
  await nav.getByRole("link", { name: "주문 내역", exact: true }).click();
  await expect(page).toHaveURL(/view=history$/);
  await expect(page.getByText("매장 링크를 사용할 수 없습니다.")).toHaveCount(0);
});
