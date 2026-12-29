import { expect, test } from "@playwright/test";

// 12/27 CC-F6: 카카오로 가입한 매장이 연결된 리드 상세 — "카카오 가입 매장" 칸, 리드에 없는/다른 칸 → [리드에 반영]. 합성 값만.
for (const viewport of [{ width: 390, height: 900 }, { width: 1440, height: 1000 }]) test(`리드 상세 카카오 가입 매장 칸 (${viewport.width}px)`, async ({ page }) => {
  await page.setViewportSize(viewport);
  expect((await page.request.post("/api/customer/login", { data: { email: "ci-owner@example.test", password: "ci-owner-layout-password-2026" } })).ok()).toBeTruthy();
  const now = "2026-12-27T00:00:00.000Z";
  const lead = { id: "30000000-0000-4000-8000-000000000a27", businessName: "합성분식", address: "서울 합성구 합성로 1", phone: "", isActive: true, leadPeriod: "new", industryPrimary: "한식", industryTags: [],
    isTargetIndustry: true, isTemporaryOperation: false, isTemporaryOperationSuspected: false, isDuplicate: false, status: "신규", nextActionReasons: [], scoreTotal: 50, scoreBreakdown: {}, grade: "B",
    createdAt: now, updatedAt: now, matchedCustomerId: "40000000-0000-4000-8000-000000000a27" };
  await page.route(/\/api\/leads\/permits(?:\?.*)?$/, (route) => route.fulfill({ json: { leads: [lead] } }));
  await page.route(/\/api\/leads\/permits\/[^/]+\/actions/, (route) => route.fulfill({ json: { actions: [] } }));
  await page.route(/\/api\/leads\/permits\/[^/]+\/(?:do-not-contact|source-disclosure)/, (route) => route.fulfill({ json: route.request().url().includes("do-not-contact") ? { enabled: false, entries: [] } : { sources: [] } }));
  const fields = (applied: boolean) => [
    { key: "representativeName", label: "점주 이름", leadValue: applied ? "홍합성" : "", signupValue: "홍합성", state: applied ? "same" : "fill" },
    { key: "ownerMobile", label: "점주 휴대폰", leadValue: applied ? "01000000000" : "", signupValue: "01000000000", state: applied ? "same" : "fill" },
    { key: "businessNumber", label: "사업자번호", leadValue: "", signupValue: "", state: "none" },
    { key: "address", label: "주소", leadValue: "서울 합성구 합성로 1", signupValue: "서울 합성구 합성로 1", state: "same" }
  ];
  const signup = (applied: boolean) => ({ signedUpAt: now, storeName: "합성분식 본점", addressDetail: "1층", deliveryContactPhone: "", ordering: false, firstOrderAt: null, fields: fields(applied) });
  const posts: unknown[] = [];
  await page.route(/\/api\/leads\/permits\/[^/]+\/store-signup/, async (route) => {
    if (route.request().method() === "POST") { posts.push(route.request().postDataJSON()); return route.fulfill({ json: { applied: ["점주 이름", "점주 휴대폰"], signup: signup(true) } }); }
    return route.fulfill({ json: { signup: signup(false) } });
  });
  await page.goto(`/leads?type=permit&lead=${lead.id}`);
  const panel = page.getByRole("region", { name: "카카오 가입 매장" });
  await expect(panel).toContainText("카카오 가입 매장 · 합성분식 본점");
  await expect(panel).toContainText("첫 주문 전");
  await expect(panel).toContainText("010-0000-0000");
  await expect(panel).toContainText("(리드에 없음)");
  await panel.getByRole("button", { name: /리드에 반영 \(점주 이름, 점주 휴대폰\)/ }).click();
  await expect(panel.getByRole("status")).toContainText("점주 이름, 점주 휴대폰을(를) 가입 정보로 바꿨습니다.");
  expect(posts[0]).toEqual({ fields: ["representativeName", "ownerMobile"] });
  await expect(panel.getByRole("button", { name: /리드에 반영/ })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
