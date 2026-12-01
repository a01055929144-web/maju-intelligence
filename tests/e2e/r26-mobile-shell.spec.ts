import { expect, test } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";
test.skip(!(process.env.FEATURE_MOBILE_SHELL_V2_COMPANY_IDS || "").split(",").includes(companyId), "Run with MOBILE_SHELL_V2 enabled for the synthetic company");

test("M4 employee menu changes pages instead of scrolling to anchors at 390px", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBe(true);
  await page.goto("/mobile/map?fixture=m2&tab=new");
  const nav = page.getByRole("navigation", { name: "직원 모바일 메뉴" });
  await expect(nav).toBeVisible();
  await nav.getByRole("link", { name: "리드", exact: true }).click();
  await expect(page).toHaveURL(/\/mobile\/leads$/, { timeout: 45_000 });
  await expect(page.getByRole("heading", { name: "리드", exact: true })).toBeVisible();
  await nav.getByRole("link", { name: "기록", exact: true }).click();
  await expect(page).toHaveURL(/\/mobile\/history$/, { timeout: 45_000 });
  await nav.getByRole("link", { name: "지도", exact: true }).click();
  await expect(page).toHaveURL(/\/mobile\/map$/, { timeout: 45_000 });
  expect(new URL(page.url()).hash).toBe("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("m4-employee-nav-390.png") });
});

test("M4 map sheet cycles through three measured heights at 390px", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBe(true);
  await page.goto("/mobile/map?fixture=m2&tab=new");
  const sheet = page.getByRole("dialog", { name: "지도 목록" });
  const handle = sheet.getByRole("button", { name: "시트 높이 바꾸기" });
  await expect(sheet).toBeVisible();
  const small = (await sheet.boundingBox())!.height;
  await handle.click();
  await expect.poll(async () => (await sheet.boundingBox())!.height).toBeGreaterThan(small + 100);
  const medium = (await sheet.boundingBox())!.height;
  await handle.click();
  await expect.poll(async () => (await sheet.boundingBox())!.height).toBeGreaterThan(medium + 100);
  const large = (await sheet.boundingBox())!.height;
  await page.screenshot({ path: info.outputPath("m4-sheet-large-390.png") });
  await handle.click();
  await expect.poll(async () => (await sheet.boundingBox())!.height).toBeLessThan(medium);
  expect((await sheet.boundingBox())!.height).toBeCloseTo(small, 0);
  expect(large).toBeLessThanOrEqual(844);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test("M4 employee and store menus share a bottom height and store tabs change the URL at 390px", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBe(true);
  await page.goto("/mobile/map?fixture=m2");
  const employee = page.getByRole("navigation", { name: "직원 모바일 메뉴" });
  await expect(employee).toBeVisible();
  const employeeHeight = (await employee.boundingBox())!.height;

  await page.goto("/store?fixture=s1-single");
  const store = page.getByRole("navigation", { name: "매장 메뉴" });
  await expect(store).toBeVisible();
  const storeHeight = (await store.boundingBox())!.height;
  expect(Math.abs(employeeHeight - storeHeight)).toBeLessThanOrEqual(2);
  await store.getByRole("link", { name: "주문", exact: true }).click();
  await expect(page).toHaveURL(/\/store\?(?=.*fixture=s1-single)(?=.*view=order)/);
  expect(new URL(page.url()).hash).toBe("");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.screenshot({ path: info.outputPath("m4-store-nav-390.png") });
});
