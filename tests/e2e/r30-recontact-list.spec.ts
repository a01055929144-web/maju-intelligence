import { expect, test } from "@playwright/test";

const companyId = "00000000-0000-4000-8000-000000000001";
test.skip(!(process.env.FEATURE_FIELD_CONTACT_V1_COMPANY_IDS || "").split(",").includes(companyId), "Run with FIELD_CONTACT_V1 enabled for the synthetic company");

for (const width of [1440, 390]) test(`R30 recontact list keeps three date tabs and an empty state at ${width}px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBe(true);
  await page.goto("/revenue/contacts");
  const list = page.getByRole("region", { name: "재컨택 목록" });
  await expect(list).toBeVisible();
  await expect(list.getByRole("link")).toHaveCount(3);
  await expect(list).toContainText("오늘 재컨택 대상이 없습니다.");
  await list.getByRole("link", { name: "다가오는 0건" }).click();
  await expect.poll(() => new URL(page.url()).searchParams.get("due"), { timeout: 45_000 }).toBe("upcoming");
  await expect(page.getByRole("region", { name: "재컨택 목록" })).toContainText("다가오는 재컨택 대상이 없습니다.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 3)).toBe(true);
  await page.screenshot({ path: info.outputPath(`r30-recontact-${width}.png`) });
});
