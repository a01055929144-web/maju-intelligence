import { expect, test } from "@playwright/test";
import * as XLSX from "xlsx";

const csv = "거래처명,사업자등록번호,대표자명,배송주소,연락처,이메일,개업일,지역,업종,기존배송거리km\n합성 매장,0000000000,합성 대표,합성 배송지,,,2026-01-01,합성 지역,한식,1\n";

async function mockSession(page: import("@playwright/test").Page) {
  await page.route("**/api/customer/me*", route => route.fulfill({ json: {
    companyName: "합성 유통사",
    features: { pricing: true, storeOrdering: true },
    session: { companyId: "synthetic-company", name: "합성 사용자", userId: "synthetic-user", workspaceRole: "owner" },
  } }));
  await page.route("**/api/upload-history*", route => route.fulfill({ json: { uploads: [] } }));
  await page.route("**/api/excel-mapping-presets*", route => route.fulfill({ json: { preset: null } }));
}

async function openUploader(page: import("@playwright/test").Page) {
  return page.locator('input[type="file"][accept=".xlsx,.csv"]');
}

for (const viewport of [{ width: 1440, height: 1000 }, { width: 390, height: 844 }]) {
  test(`${viewport.width}px 거래처 표준 양식에서 열 선택으로 이어진다`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockSession(page);
    await page.goto("/customers/import");

    await expect(page.getByRole("heading", { name: "거래처 표준 업로드" })).toBeVisible();
    await expect(page.getByText("거래처명 · 사업자등록번호 · 대표자명 · 배송주소")).toBeVisible();
    await page.getByText("파일 오류 해결 안내", { exact: true }).click();
    await expect(page.getByText("예시: 필수 열을 연결해 주세요: 거래처명, 사업자등록번호, 대표자명, 배송주소.", { exact: true })).toBeVisible();
    await expect(page.getByText(/[{}]/)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "표준 양식 내려받기" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe("maju_거래처_표준_양식.xlsx");
    const path = await download.path();
    const workbook = XLSX.readFile(path!);
    expect(XLSX.utils.sheet_to_json<string[]>(workbook.Sheets["입력 양식"], { header: 1 })[0]).toEqual([
      "거래처명", "사업자등록번호", "대표자명", "배송주소", "연락처",
      "이메일", "개업일", "지역", "업종", "기존배송거리km",
    ]);

    const file = await openUploader(page);
    await file.setInputFiles({
      name: "합성_거래처.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv, "utf8"),
    });
    await expect(page.getByText(/필수 필드 4\/4개가 자동 연결됐습니다/)).toBeVisible();
    await expect(page.getByText("필수 매칭 완료", { exact: true }).first()).toBeVisible();
  });
}

test("필수 열 누락·중복 연결·잘못된 머리행을 저장 전에 막는다", async ({ page }) => {
  await mockSession(page);
  await page.goto("/customers/import");
  const file = await openUploader(page);

  await file.setInputFiles({ name: "머리행_오류.csv", mimeType: "text/csv", buffer: Buffer.from("알수없는열,다른열\n값,값\n", "utf8") });
  await expect(page.getByText(/필수 필드 0\/4개가 자동 연결됐습니다/)).toBeVisible();
  await expect(page.getByText("필수 연결 필요", { exact: true }).first()).toBeVisible();

  await file.setInputFiles({ name: "합성_거래처.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await expect(page.getByText(/필수 필드 4\/4개가 자동 연결됐습니다/)).toBeVisible();
  await page.getByRole("button", { name: /헤더 매칭/ }).first().click();

  const customerName = page.locator("label").filter({ hasText: "거래처/매장 상호명" }).locator("select");
  const representative = page.locator("label").filter({ hasText: "대표자명" }).locator("select");
  await customerName.selectOption("");
  await expect(page.getByText("필수 1개 남음", { exact: true }).first()).toBeVisible();

  await representative.selectOption("거래처명");
  await expect(customerName).toHaveValue("");
  await expect(representative).toHaveValue("거래처명");
  await expect(page.getByText("필수 1개 남음", { exact: true }).first()).toBeVisible();

  await customerName.selectOption("거래처명");
  await representative.selectOption("대표자명");
  await expect(page.getByText("필수 매핑 완료", { exact: true }).first()).toBeVisible();
});

