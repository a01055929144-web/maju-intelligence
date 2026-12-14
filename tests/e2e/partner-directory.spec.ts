import { expect, test } from "@playwright/test";

// CC-73: 매출처 · 매입처가 같은 틀. 매출처 통합 화면: 목록 → 상세 → 전표 → 원장(가짜 원장 API). 매입처는 같은 위쪽 버튼 · 같은 목록 틀. 1440 · 390.
for (const width of [1440, 390]) {
  test(`매출처 통합 화면: 목록 → 상세 → 전표 → 원장 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    const writes: Array<Record<string, unknown>> = [];
    const invitations: Array<Record<string, unknown>> = [];
    await page.route("**/api/store/accounts/provision", async (route) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if (!body.customerId) return route.fulfill({ status: 403, json: { message: "Forbidden" } });
      invitations.push(body);
      return route.fulfill({ json: { activationUrl: "https://store.example.test/store/activate#partner-token", expiresAt: "2026-12-05T03:00:00.000Z" } });
    });
    await page.route(/\/api\/partner-ledger/, (route) => {
      if (route.request().method() === "POST") { writes.push(route.request().postDataJSON()); return route.fulfill({ json: { entry: { id: `write-${writes.length}` } } }); }
      return route.fulfill({ json: { openingBalance: 0, closingBalance: 329000, paymentEnabled: true, paymentAllocationEnabled: true, documents: [{ id: "d1", document_number: "S-2026-001", document_date: "2026-11-10", total_amount: 330000, allocated_amount: 1000, remaining_amount: 329000 }], entries: [
        { id: "e1", entry_date: "2026-11-10", entry_type: "sale", amount: 330000, runningBalance: 330000, memo: "합성 매출", payment_method: null, source_document_id: "d1", reverses_entry_id: null },
        { id: "e2", entry_date: "2026-11-11", entry_type: "receipt", amount: -1000, runningBalance: 329000, memo: "합성 입금", payment_method: "bank", source_document_id: null, reverses_entry_id: null }
      ] } });
    });
    const base = { address: "서울 가짜구 가짜로 1", deliveryKm: 3, grade: "B", industry: "한식", lastOrderDays: 2, memoCount: 1, visitCount: 3, monthlyRevenue: 120, region: "서울", phone: "01000000000", representativeName: "가짜대표", businessNumber: "1234567890" };
    await page.route(/\/api\/customers(\?|$)/, (route) => route.fulfill({ json: { source: "supabase", truncated: false, customers: [
      { ...base, id: "10000000-0000-4000-8000-000000000001", customerName: "합성거래처 01" },
      { ...base, id: "10000000-0000-4000-8000-000000000002", customerName: "합성거래처 02" }
    ] } }));
    await page.goto("/crm/timeline?section=partners");
    const toolbar = page.getByRole("toolbar", { name: "매출처 작업" });
    await expect(toolbar).toBeVisible();
    for (const name of ["등록", "엑셀 올리기", "전표 쓰기"]) await expect(toolbar.getByText(name)).toBeVisible();
    const list = page.getByRole("region", { name: "매출처 목록" });
    await expect(list).toBeVisible();
    const filterTools = list.locator('[data-compact-mobile-filters="true"]');
    await expect(filterTools).toBeVisible();
    if (width === 390) {
      await filterTools.getByRole("searchbox", { name: "표 검색" }).fill("합성거래처 02");
      const result = filterTools.locator("span.shrink-0");
      await expect(result).toContainText("검색 결과 1 / 전체 2");
      const [searchBox, resultBox] = await Promise.all([
        filterTools.getByRole("searchbox", { name: "표 검색" }).boundingBox(),
        result.boundingBox()
      ]);
      expect(searchBox).not.toBeNull();
      expect(resultBox).not.toBeNull();
      // 12/15 휴대폰 입력칸 44px: 위쪽 끝 대신 세로 가운데가 같은 줄인지 본다.
      expect(Math.abs((searchBox!.y + searchBox!.height / 2) - (resultBox!.y + resultBox!.height / 2))).toBeLessThan(12);
      await filterTools.getByRole("button", { name: "검색어 지우기" }).click();
    }
    const detail = page.getByRole("region", { name: "매출처 상세" });
    await list.getByRole("button", { name: /^합성거래처 02/ }).first().click();
    await expect(detail).toContainText("합성거래처 02");
    await detail.getByRole("button", { name: "점주 초대", exact: true }).click();
    await expect(detail.getByLabel("점주 개통 링크")).toHaveValue("https://store.example.test/store/activate#partner-token");
    expect(invitations).toEqual([{ customerId: "10000000-0000-4000-8000-000000000002" }]);
    await expect(detail.getByText("기존 매장 정보를 바꾸지 않고 이 거래처에 연결합니다.")).toBeVisible();
    await detail.getByRole("tab", { name: "전표" }).click();
    await expect(detail.getByRole("link", { name: "전표 화면 열기" })).toHaveAttribute("href", /partnerType=customer&partnerId=/);
    await detail.getByRole("tab", { name: "원장" }).click();
    await expect(detail).toContainText("현재 미수금");
    await expect(detail).toContainText("합성 매출");
    await detail.getByLabel("입출금 금액").fill("330000");
    await detail.getByLabel("연결 전표").selectOption("d1");
    await expect(detail.getByRole("alert")).toHaveText("전표의 남은 금액을 초과합니다.");
    await expect(detail.getByRole("button", { name: "입금 등록" })).toBeDisabled();
    await detail.getByLabel("입출금 금액").fill("50000");
    await expect(detail).toContainText("배분 후 잔액 279,000");
    await detail.getByLabel("입출금 수단").selectOption("card");
    await detail.getByLabel("연결 전표").selectOption("d1");
    await detail.getByLabel("입출금 메모").fill("합성 카드 입금");
    await detail.getByRole("button", { name: "입금 등록" }).click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toEqual(expect.objectContaining({ action: "record", amount: 50000, paymentMethod: "card", documentId: "d1", memo: "합성 카드 입금" }));
    await detail.getByRole("button", { name: "취소" }).click();
    const reverseDialog = page.getByRole("dialog", { name: "입출금 취소" });
    await reverseDialog.getByRole("textbox", { name: "취소 사유" }).fill("합성 입금 취소");
    await reverseDialog.getByRole("button", { name: "취소 기록" }).click();
    await expect.poll(() => writes.length).toBe(2);
    expect(writes[1]).toEqual(expect.objectContaining({ action: "reverse", entryId: "e2", reason: "합성 입금 취소" }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
  test(`매입처 화면도 같은 틀·같은 위쪽 버튼 (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
    await page.goto("/purchasing/suppliers");
    const toolbar = page.getByRole("toolbar", { name: "매입처 작업" });
    await expect(toolbar).toBeVisible();
    for (const name of ["등록", "엑셀 올리기", "전표 쓰기"]) await expect(toolbar.getByText(name)).toBeVisible();
    const list = page.getByRole("region", { name: "매입처 목록" });
    await expect(list).toBeVisible();
    await expect(list.locator('[data-compact-mobile-filters="true"]')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}

// CX-145 C1·C2: /crm/timeline 기본 화면이 매입처와 같은 틀이고, 상호를 누르면 그 매장 상세(주문 가능 여부 카드 포함)로 바로 간다.
for (const width of [1440, 390]) test(`매출처 기본 화면: 상호 클릭 → 상세·주문 가능 여부 (${width}px)`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const id2 = "10000000-0000-4000-8000-000000000002";
  await page.route(/\/api\/customers\/[^/]+\/order-status/, (route) => route.fulfill({ json: {
    orderable: false, headline: "상세 주소 없음", message: "점주가 배송 정보를 넣어야 배송됩니다.",
    deliveryInfo: { addressEditHref: "/store?companyId=00000000-0000-4000-8000-000000000001&storeAccountId=20000000-0000-4000-8000-000000000001#store-address-management", missing: [{ key: "baseAddress", label: "배송 주소" }, { key: "addressDetail", label: "상세 주소" }, { key: "deliveryContactPhone", label: "배송 연락처" }], passwordSet: true }
  } }));
  const base = { address: "서울 가짜구 가짜로 1", deliveryKm: 3, grade: "B", industry: "한식", lastOrderDays: 2, memoCount: 1, visitCount: 3, monthlyRevenue: 120, region: "서울", phone: "01000000000" };
  await page.route(/\/api\/customers(\?|$)/, (route) => route.fulfill({ json: { source: "supabase", truncated: false, customers: [
    { ...base, id: "10000000-0000-4000-8000-000000000001", customerName: "합성거래처 01" }, { ...base, id: id2, customerName: "합성거래처 02" }
  ] } }));
  await page.goto("/crm/timeline");
  await expect(page.getByRole("toolbar", { name: "매출처 작업" })).toBeVisible();
  const list = page.getByRole("region", { name: "매출처 목록" });
  const detail = page.getByRole("region", { name: "매출처 상세" });
  await list.getByRole("button", { name: /^합성거래처 02/ }).first().click();
  await expect(detail).toContainText("합성거래처 02");
  await expect(detail.getByTestId("order-status-headline")).toContainText("상세 주소 없음");
  await expect(detail.getByTestId("order-status-delivery-info")).toContainText("빠진 항목: 배송 주소, 상세 주소, 배송 연락처");
  await expect(detail.getByTestId("order-status-address-guide")).toContainText("기본정보의 주소는 지도·표시용");
  await expect(detail.getByTestId("order-status-address-guide")).toContainText("점주·관리자 로그인이 필요");
  await expect(detail.getByRole("link", { name: "매장 계정으로 배송지 수정" })).toHaveAttribute("href", /companyId=.*storeAccountId=.*#store-address-management/);
  await expect(detail.getByRole("link", { name: "매장 연결 확인" })).toHaveCount(0);
  await expect(detail.getByTestId("order-status-password")).toHaveText("출입 비밀번호: 있음");
  await expect(detail.getByTestId("order-status-headline")).toBeInViewport(); // 좁은 화면에서도 누르면 상세로 내려간다
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("원장에서 통합 화면으로 이동할 때 회사 목록의 거래처만 선택한다", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  expect((await page.request.post("/api/customer/login", {
    data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" }
  })).ok()).toBeTruthy();
  const firstId = "10000000-0000-4000-8000-000000000001";
  const secondId = "10000000-0000-4000-8000-000000000002";
  const outsideCustomerId = "20000000-0000-4000-8000-000000000001";
  const base = { address: "합성 주소", grade: "B", industry: "한식", lastOrderDays: 2, memoCount: 0, monthlyRevenue: 0, region: "서울", visitCount: 0 };
  await page.route(/\/api\/customers(\?|$)/, (route) => route.fulfill({ json: {
    source: "supabase", truncated: false, customers: [
      { ...base, id: firstId, customerName: "합성거래처 01" },
      { ...base, id: secondId, customerName: "합성거래처 02" }
    ]
  } }));

  await page.goto(`/crm/timeline?section=ledger&customerId=${secondId}`);
  const partnersLink = page.getByRole("link", { name: "통합 화면", exact: true });
  await expect(partnersLink).toHaveAttribute("href", `/crm/timeline?section=partners&customerId=${secondId}`);
  await partnersLink.click();
  await expect(page.getByRole("region", { name: "매출처 상세" })).toContainText("합성거래처 02");
  const writeVoucher = page.getByRole("link", { name: "전표 쓰기" });
  await expect(writeVoucher).toHaveAttribute("href", `/operations/documents?partnerType=customer&partnerId=${secondId}`);

  const list = page.getByRole("region", { name: "매출처 목록" });
  await list.getByRole("button", { name: "합성거래처 01", exact: true }).click();
  await expect(writeVoucher).toHaveAttribute("href", `/operations/documents?partnerType=customer&partnerId=${firstId}`);
  await expect(page).toHaveURL(new RegExp(`[?&]customerId=${firstId}$`));

  for (const query of ["", `&customerId=${outsideCustomerId}`]) {
    await page.goto(`/crm/timeline?section=partners${query}`);
    await expect(page.getByRole("region", { name: "매출처 상세" })).toContainText("합성거래처 01");
    await expect(writeVoucher).toHaveAttribute("href", `/operations/documents?partnerType=customer&partnerId=${firstId}`);
    await expect(page).toHaveURL(new RegExp(`[?&]customerId=${firstId}$`));
  }
});
