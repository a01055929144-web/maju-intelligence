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
  test(`거래처 중복 후보는 사업자·종사업장·배송지가 모두 같은 행만 표시 (${viewport.width}px)`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await mockSession(page);
    await page.route("**/api/business-number-exceptions*", route => route.fulfill({ json: {
      exceptions: viewport.width === 390 ? [{ businessRegistrationNumber: "0000000000" }] : [],
    } }));
    const loaded = page.waitForResponse(response => response.url().includes("/api/business-number-exceptions"));
    await page.goto("/customers/import");
    await loaded;
    const file = await openUploader(page);
    const rows = [
      "거래처명,종사업장번호,사업자등록번호,대표자명,배송주소",
      "합성 가,0001,0000000000,합성 대표,합성 1층",
      "합성 나,0001,0000000000,합성 대표,합성 2층",
      "합성 다,0002,0000000000,합성 대표,합성 1층",
      "합성 라,0001,0000000000,합성 대표,합성 1층"
    ];
    await file.setInputFiles({ name: "합성.csv", mimeType: "text/csv", buffer: Buffer.from(rows.join("\n"), "utf8") });
    await page.getByRole("button", { name: /^2 열 맞추기/ }).click();
    await page.getByRole("button", { name: "3 검사" }).click();
    await expect(page.getByText(/중복 후보 1건/)).toBeVisible();
    await expect(page.getByText("사업자번호·종사업장번호·배송주소", { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/2행과 같은 매장/).first()).toBeVisible();
    await expect(page.getByText(/기존 거래처와의 중복은 확인하지 않았습니다/)).toBeVisible();
  });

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
      "이메일", "개업일", "지역", "업종", "기존배송거리km", "메모", "출입 비밀번호",
    ]);

    const saved: Array<{ customerName: string; address: string }> = [];
    await page.route("**/api/analyze", async route => {
      const body = route.request().postDataJSON();
      expect(body.uploadType).toBe("customer-master");
      expect(body.rows.map((row: { customerName: string }) => row.customerName)).toEqual(["합성 가점", "합성 나점"]);
      expect(saved).toHaveLength(0);
      saved.push(...body.rows);
      await route.fulfill({ json: { persisted: true, uploadedFileId: "test-file", importId: "test-import",
        reportId: "test-report", pipeline: { normalizedRowsSaved: saved.length } } });
    });
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
      ["거래처코드", "거래처명", "사업자등록번호", "대표자명", "배송주소"],
      ["S-A", "합성 가점", "0000000000", "합성 대표", "합성 배송지 가"],
      ["S-B", "합성 나점", "0000000000", "합성 대표", "합성 배송지 나"],
    ]), "거래처등록");
    const file = await openUploader(page);
    await file.setInputFiles({ name: "합성.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: XLSX.write(book, { type: "buffer", bookType: "xlsx" }) });
    await expect(page.getByText("4/4 필수 매핑", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: /^2 열 맞추기/ }).click();
    await page.getByRole("button", { name: "3 검사" }).click();
    await expect(page.getByText(/중복 후보 0건/)).toBeVisible();
    await expect(page.getByText(/2행과 같은 매장|병합 제안/)).toHaveCount(0);
    await page.getByRole("button", { name: "검사 결과 확인 후 저장 단계로" }).click();
    await page.getByRole("button", { name: "거래처 저장", exact: true }).click();
    await expect(page.getByRole("link", { name: "매출처 보기" })).toBeVisible({ timeout: 20000 });
    expect(saved.map(row => row.address)).toEqual(["합성 배송지 가", "합성 배송지 나"]);
  });
}

test("필수 열 누락·중복 연결·잘못된 머리행을 저장 전에 막는다", async ({ page }) => {
  await mockSession(page);
  await page.goto("/customers/import");
  const file = await openUploader(page);

  await file.setInputFiles({ name: "머리행_오류.csv", mimeType: "text/csv", buffer: Buffer.from("알수없는열,다른열\n값,값\n", "utf8") });
  await expect(page.getByText("0/4 필수 매핑", { exact: true })).toBeVisible();

  await file.setInputFiles({ name: "합성_거래처.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf8") });
  await expect(page.getByText("4/4 필수 매핑", { exact: true })).toBeVisible();
  await page.locator("#review-panel").getByRole("button").filter({ hasText: "헤더 매칭" }).click();

  const customerName = page.locator('p[title="거래처명"]').locator("xpath=../../..").locator("select");
  const representative = page.locator('p[title="대표자명"]').locator("xpath=../../..").locator("select");
  await customerName.selectOption("");
  await expect(page.getByText("3/4 필수 매핑", { exact: true })).toBeVisible();

  await representative.selectOption("customerName");
  await expect(customerName).toHaveValue("");
  await expect(representative).toHaveValue("customerName");
  await expect(page.getByText("3/4 필수 매핑", { exact: true })).toBeVisible();

  await customerName.selectOption("customerName");
  await representative.selectOption("representativeName");
  await expect(page.getByText("4/4 필수 매핑", { exact: true })).toBeVisible();
});

