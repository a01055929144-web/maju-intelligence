import { expect, test } from "@playwright/test";
import { DEFAULT_DISPLAY, lineFromCatalog } from "../../domains/pricing/document";
import { publicDocumentOutput } from "../../domains/pricing/document-share";

for (const width of [390, 1440]) test(`발행 단가표에서 점주 인증·배송지 확인 후 주문 진입 ${width}`, async ({ page, baseURL }, info) => {
  if (!baseURL || new URL(baseURL).hostname !== "127.0.0.1") throw Error("격리 로컬 전용");
  await page.setViewportSize({ width, height: 900 });
  const companyId = crypto.randomUUID(), storeAccountId = crypto.randomUUID();
  const token = "a".repeat(32) + "." + "b".repeat(64);
  const intent = "c".repeat(80) + "." + "d".repeat(43);
  const published = publicDocumentOutput({
    id: crypto.randomUUID(), documentId: crypto.randomUUID(), version: 1, revision: 1,
    publishedAt: new Date().toISOString(), unavailablePromotions: [],
    content: { kind: "sheet", title: "합성 발행본", companyName: "합성 유통", contact: "", recipient: "", footer: "",
      validUntil: "2099-12-31", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
      display: { ...DEFAULT_DISPLAY, info: [] },
      lines: [lineFromCatalog({ id: crypto.randomUUID(), name: "합성 품목", displayName: "합성 품목", brand: "", spec: "합성", unit: "EA", price: 100, taxType: "exempt" })] }
  });
  const address = "합성 배송 구역";
  const steps: string[] = [];
  const redirect = (location: string) => ({ status: 302, headers: { location } });
  await page.context().route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    const path = url.pathname;
    if (path === "/store/activate" && !url.searchParams.has("fixture")) {
      url.searchParams.set("fixture", "store-owner-activation");
      return route.fulfill({ response: await route.fetch({ url: url.href, maxRedirects: 0 }) });
    }
    if (!path.startsWith("/api/")) return route.continue();
    if (path === "/api/pricing-documents/public") {
      expect(req.postDataJSON().token === token).toBeTruthy();
      return route.fulfill({ json: { document: published, expiresAt: "2099-12-31T14:59:59Z", acceptanceAvailable: false,
        orderEntry: { available: true, companyName: "합성 유통", title: "합성 발행본", version: 1 } } });
    }
    if (path === "/api/pricing-documents/order-intent") {
      expect(req.postDataJSON().token === token).toBeTruthy();
      if (!steps.length) {
        steps.push("intent");
        return route.fulfill({ json: { next: "kakao", intent } });
      }
      expect(steps.at(-1)).toBe("registered");
      steps.push("order");
      return route.fulfill({ json: { next: "order", storeUrl: "/store?products=all#" + storeAccountId + "." + "e".repeat(32) + "." + "f".repeat(64) } });
    }
    if (path === "/api/store/accounts/activate") {
      const body = req.postDataJSON();
      if (steps.at(-1) === "intent") {
        expect(body.onboardingIntent === intent && body.termsAccepted === true).toBeTruthy();
        steps.push("consent");
        return route.fulfill({ json: { next: "kakao", loginUrl: "/api/auth/kakao/start?" + new URLSearchParams({ store:"1", activation:"1", companyId, storeAccountId }) } });
      }
      expect(steps.at(-1)).toBe("callback");
      expect(body.store).toMatchObject({ storeName:"합성 매장", address, addressDetail:"합성 상세", representativeName:"합성 담당", businessRegistrationNumber:"0".repeat(10), phone:"0".repeat(10) });
      steps.push("registered");
      return route.fulfill({ json: { redirectTo: "/pricing-document#" + token } });
    }
    if (path === "/api/auth/kakao/start") {
      expect(steps.at(-1)).toBe("consent");
      expect(url.searchParams.get("companyId") === companyId && url.searchParams.get("storeAccountId") === storeAccountId && url.searchParams.get("activation") === "1").toBeTruthy();
      steps.push("start");
      return route.fulfill({ contentType: "text/html", body: `<script>location.replace("/api/auth/kakao/callback?code=fixture&state=synthetic")</script>` });
    }
    if (path === "/api/auth/kakao/callback" && url.search === "?code=fixture&state=synthetic" && steps.at(-1) === "start") {
      steps.push("callback");
      return route.fulfill(redirect("/store/activate?profile=1&fixture=store-owner-activation"));
    }
    if (path === "/api/address-search" && url.searchParams.get("query") === address) return route.fulfill({ json:{results:[{address,postalCode:"0".repeat(5)}]} });
    return route.abort();
  });
  async function capture(step: string) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({path:info.outputPath(step+"-"+width+".png"),fullPage:true});
  }
  await page.goto("/pricing-document#" + token, { waitUntil: "domcontentloaded" });
  await page.getByRole("button",{name:"이 단가로 주문 시작",exact:true}).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button",{name:"카카오로 시작 (1분)"}).click();
  await expect(page.getByText("2/2 매장 정보",{exact:true})).toBeVisible();
  // 콜백 직후 서버에서 그린 입력칸에 수화 전에 입력하면 초안 복원 시 사라진다.
  await page.waitForFunction(key => sessionStorage.getItem(key) !== null, "maju_store_owner_profile_draft", {timeout: 15000});
  await capture("callback");
  await page.getByLabel("매장 주소", {exact:true}).fill(address);
  await expect(page.getByLabel("매장 주소", {exact:true})).toHaveValue(address);
  await page.getByRole("button",{name:"주소 검색"}).click();
  await page.getByRole("button",{name:/합성 배송 구역/}).click();
  await expect(page.getByLabel("매장 주소",{exact:true})).toHaveValue(address);
  for(const [label,value] of [["매장명","합성 매장"],["대표자명","합성 담당"],["사업자등록번호","0".repeat(10)],["연락처","0".repeat(10)],["상세주소","합성 상세"]]) {
    const field = page.getByLabel(label, {exact:label==="매장명"});
    await field.fill(value);
    await field.press("Tab");
    await expect(field).toHaveValue(value);
  }
  await capture("address");
  await page.getByRole("button",{name:"매장 등록 완료",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/store" && url.searchParams.get("products")==="all", { waitUntil: "domcontentloaded", timeout: 90000 });
  await capture("order-entry");
  expect(steps).toEqual(["intent","consent","start","callback","registered","order"]);
});
