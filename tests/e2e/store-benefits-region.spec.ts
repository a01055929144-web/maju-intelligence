import { expect, test as base } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, symlink, unlink, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import path from "node:path";

import { test as offTest } from "./fixtures/leads-navigation-idle";

const api = "/api/store/benefits";
const scope = { companyId: "00000000-0000-4000-8000-000000000001", storeAccountId: "20000000-0000-4000-8000-000000000001" };
const partnerId = randomUUID();
const item = { id: "30000000-0000-4000-8000-000000000001", title: "합성 혜택", partnerLabel: "합성 제휴" };

// 테스트별 임시 Next 앱에서만 인증과 DB 경계를 합성한다. 운영 라우트·혜택 필터·상담 중복 처리는 원본 그대로 실행한다.
const test = base.extend<object, { adsApp: string }>({
  adsApp: [async ({}, use) => {
    const root = process.cwd();
    const parent = path.join(root, "test-results");
    await mkdir(parent, { recursive: true });
    const dir = await mkdtemp(path.join(parent, "s8-isolated-"));
    const listener = createServer();
    await new Promise<void>(resolve => listener.listen(0, "127.0.0.1", resolve));
    const address = listener.address();
    if (!address || typeof address === "string") throw Error("격리 포트 없음");
    const origin = "http://127.0.0.1:" + address.port;
    await new Promise<void>(resolve => listener.close(() => resolve()));
    const env: Record<string, string> = { NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1",
      STORE_PUBLIC_BASE_URL: origin, PRICE_SHEETS_ENABLED: "true", STORE_ORDERING_ENABLED: "true", CI_LAYOUT_FIXTURES: "enabled", FEATURE_PARTNER_NETWORK_COMPANY_IDS: [scope.companyId, partnerId].join(","), STORE_ADS_COMPANY_IDS: scope.companyId, STORE_LINK_SECRET: randomUUID() };
    for (const key of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE"])
      if (process.env[key]) env[key] = process.env[key]!;
    try {
      for (const source of ["app/store", "app/api/store/benefits", "app/globals.css", "components", "application", "domains",
        "lib", "hooks", "types", "styles", "tsconfig.json", "package.json", "postcss.config.mjs", "tailwind.config.ts"]) {
        if (existsSync(source)) await cp(source, path.join(dir, source), { recursive: true });
      }
      await symlink(path.join(root, "node_modules"), path.join(dir, "node_modules"), "junction");
      await writeFile(path.join(dir, "next.config.mjs"), "export default { devIndicators:false }");
      await writeFile(path.join(dir, "app/layout.tsx"), 'import "./globals.css";export default function Layout({children}){return <html lang="ko"><body>{children}</body></html>}');
      await writeFile(path.join(dir, "lib/store/07-store-member-context.ts"), `
        export async function getStoreMemberContext(scope) {
          return scope.companyId === "${scope.companyId}" && scope.storeAccountId === "${scope.storeAccountId}" ? scope : null;
        }`);
      await writeFile(path.join(dir, "lib/store.ts"), `
        import { cookies } from "next/headers";
        const events = globalThis.fixtureEvents ??= new Set();
        export async function supabaseRequest(path, options = {}) {
          const session = (await cookies()).get("synthetic-placement")?.value;
          const fixture = session?.replace(/-([0-9]+)$/, "");
          if (path.startsWith("partner_memberships?select=id,company_id&id=")) return [{ id: "partner", company_id: "${partnerId}" }];
          if (path.startsWith("partner_memberships?")) {
            const issuer = path.includes("company_id=eq.");
            return [{ id: issuer ? "issuer" : "partner", company_id: issuer ? "${scope.companyId}" : "${partnerId}",
              category: issuer ? "general" : "meat", region: "합성도 가상시", status: "active", starts_on: "2020-01-01", ends_on: null }];
          }
          if (path === "rpc/list_partner_benefits_v1") {
            const { p_company, p_region } = JSON.parse(options.body);
            if (p_company !== "${partnerId}" || p_region !== "합성도 가상시") throw Error("합성 혜택 범위 불일치");
            return Array.from({ length: Number((await cookies()).get("synthetic-cards")?.value ?? 0) }, (_, i) => ({
              id: "card-" + i, partner_membership_id: "partner", title: "합성 카드 " + i, condition_text: "합성 조건",
              starts_at: "2026-01-01T00:00:00Z", ends_at: "2099-01-01T00:00:00Z"
            }));
          }
          if (path.startsWith("store_accounts?")) return [{ store_profile_id: "fixture", store_profiles: {
            base_address: "합성도 가상시", administrative_dong: "합성동" } }];
          if (path.startsWith("ad_store_benefits?")) {
            if (fixture === "store-ads-empty") return [];
            if (fixture === "store-ads-pending" && path.includes("approved_at=not.is.null") && path.includes("approved_by=not.is.null")) return [];
            return [{ id: "${item.id}", title: "합성 혜택", partner_label: "합성 제휴", ad_region_groups: {
              districts: [fixture === "store-ads-out" ? "다른도 다른시" : "합성도 가상시"], all_dongs: true, dong_pairs: [],
              company_ids: [fixture === "store-ads-other-company" ? "other" : "${scope.companyId}"] } }];
          }
          if (path === "ad_store_events" && options.method === "POST") {
            const event = JSON.parse(options.body);
            const key = [session, event.company_id, event.store_profile_id, event.benefit_id, event.kind,
              event.kind === "consultation" ? "" : event.event_key].join("|");
            if (events.has(key)) throw Error("Supabase request failed: 409 23505");
            events.add(key);
            return [];
          }
          if (path.startsWith("ad_store_events?") && path.includes("kind=eq.consultation") &&
            path.includes("benefit_id=eq.${item.id}") && path.includes("company_id=eq.${scope.companyId}") &&
            path.includes("store_profile_id=eq.fixture")) return [{ benefit_id: "${item.id}" }];
          throw Error("합성 경계 밖 조회");
        }`);
      const child = spawn(process.execPath, ["-e", `
        const next = require("next")({dev:true, hostname:"127.0.0.1",port:${address.port}});
        next.prepare().then(()=>require("node:http").createServer(next.getRequestHandler()).listen(${address.port},"127.0.0.1"));
      `], { cwd: dir, env, stdio: "ignore", windowsHide: true });
      try {
        await expect.poll(async () => {
          if (child.exitCode !== null) throw Error("합성 서버 종료 " + child.exitCode);
          return fetch(origin + api).then(r => r.status).catch(() => 0);
        }, { timeout: 150000 }).toBe(200);
        await use(origin);
      } finally {
        child.kill();
        if (child.exitCode === null && !child.signalCode) await new Promise<void>(resolve => {
          const timer = setTimeout(resolve, 10000);
          child.once("exit", () => { clearTimeout(timer); resolve(); });
        });
      }
    } finally {
      await unlink(path.join(dir, "node_modules")).catch(error => { if (error.code !== "ENOENT") throw error; });
      await rm(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  }, { scope: "worker", timeout: 300000 }],
});

offTest("기본 OFF 매장 조회와 상담 기록 거절", async ({ idleApp, request }) => {
  test.setTimeout(540000);
  await expect.poll(async () => {
    try { return (await request.get(idleApp.origin + api, { params: scope, timeout: 90000 })).status(); }
    catch { return 0; }
  }, { timeout: 300000 }).toBe(200);
  expect(await (await request.get(idleApp.origin + api, { params: scope })).json()).toEqual({ benefits: [] });
  const result = await request.post(idleApp.origin + api, { data: {
    ...scope, benefitId: item.id, eventKey: "40000000-0000-4000-8000-000000000001", kind: "consultation",
  } });
  expect(result.status()).toBe(404);
  expect(await result.json()).toEqual({ ok: false });
});

for (const width of [390, 1440]) test(`매장 혜택 표시 후 상담 재시도 ${width}`, async ({ page, adsApp }) => {
  test.setTimeout(540000);
  await page.setViewportSize({ width, height: 900 });
  await page.route(url => url.origin !== adsApp, route => route.abort());
  const strip = page.getByRole("complementary", { name: "제휴 혜택" });
  await page.route("**/api/storefront", async route => {
    const token = route.request().postDataJSON().token;
    const companyId = token === "store-ads-off" ? "00000000-0000-4000-8000-0000000000ee" : scope.companyId;
    const response = await page.context().request.get(adsApp + api, { params: { companyId, storeAccountId: scope.storeAccountId } });
    expect(response.status()).toBe(200);
    const { benefits } = await response.json();
    await route.fulfill({ json: {
      companyId, storeAccountId: scope.storeAccountId, benefits, orders: [], preferences: [], historyPage: 1, historyHasMore: false,
      store: { title: "홈", companyName: "합성 유통", customerName: "합성 매장", deliveryAddress: null, version: 1,
        validUntil: "2099-12-31", priceAvailable: true, canOrder: true,
        deliveryEligibility: { eligible: true, reason: "eligible", weekdays: [0,1,2,3,4,5,6] },
        nextDeliveryDate: "2099-01-05", selectedDeliveryDate: "2099-01-05", notice: "", marketPriceNotice: "", lines: [],
        policy: { weekdays: [0,1,2,3,4,5,6], holidays: [], cutoffDaysBefore: 0, cutoffTime: "22:00",
          minimumAmount: 0, minimumPolicy: "notice", deliveryFee: 0 } },
    } });
  });
  const home = async (fixture: string) => {
    await page.context().addCookies([{ name: "synthetic-placement", value: fixture + "-" + width, url: adsApp }]);
    await page.goto(adsApp + "/store?view=home#" + fixture, { timeout: 150000 });
    await expect(page.getByRole("heading", { name: "홈", exact: true }).first()).toBeVisible({ timeout: 30000 });
  };
  // Positive control is required before any absence assertion.
  await home("store-ads-on");
  await expect(strip.getByRole("link", { name: /제휴 혜택 / })).toBeVisible();
  for (const fixture of ["store-ads-off", "store-ads-empty", "store-ads-out", "store-ads-pending", "store-ads-other-company"]) {
    const calls: string[] = [];
    page.on("request", track);
    function track(req: import("@playwright/test").Request) {
      if (new URL(req.url()).pathname === api) calls.push(req.method());
    }
    await home(fixture);
    await expect(strip).toHaveCount(0);
    expect(calls).toEqual([]);
    page.off("request", track);
  }
  await home("store-ads-on");
  for (const already of [false, true]) {
    await strip.getByRole("link", { name: /제휴 혜택 / }).click();
    await expect(page).toHaveURL(/\/store\/benefits\?/);
    // 서버 HTML이 먼저 보일 수 있다. 확인 단계까지만 재시도하고 실제 전송은 진입마다 한 번만 한다.
    const confirm = page.getByRole("button", { name: "신청 확인", exact: true });
    await expect(async () => {
      if (!await confirm.isVisible()) {
        await page.getByRole("button", { name: "상담 신청", exact: true }).click({ timeout: 3000 });
      }
      await expect(confirm).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 30000 });
    const [result] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === api && r.request().method() === "POST" &&
        r.request().postDataJSON().kind === "consultation", { timeout: 30000 }),
      confirm.click({ timeout: 5000 }),
    ]);
    expect(result.status()).toBe(200);
    expect((await result.json()).already).toBe(already);
    await expect(page.getByText(already ? /이미 신청함/ : /신청 완료/).first()).toBeVisible();
    if (!already) await home("store-ads-on");
  }
});

for (const width of [390, 1024, 1440]) test(`선택 매장 제휴 혜택 메뉴 ${width}`, async ({ page, adsApp }, info) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
  await page.route(url => url.origin !== adsApp, route => route.abort());
  const more = page.getByRole("navigation", { name: "매장 메뉴" }).getByRole("button", { name: "더보기", exact: true });
  const link = page.getByRole("link", { name: "제휴 혜택", exact: true });
  await page.goto(adsApp + "/store?fixture=s1-single&view=home", { timeout: 150000 });
  await expect(page.getByRole("link", { name: "주문", exact: true }).first()).toBeVisible({ timeout: 30000 });
  if (width === 390) {
    await more.click();
    await expect(page.getByRole("dialog", { name: "더보기" })).toBeVisible();
  } else {
    await expect(more).toHaveCount(0);
  }
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/store/benefits?" + new URLSearchParams(scope));
  await info.attach("benefit-nav-" + width, { body: await page.screenshot(), contentType: "image/png" });
  await page.goto(adsApp + "/store?fixture=cx149-received-home&view=home");
  await expect(page.getByRole("link", { name: "주문", exact: true }).first()).toBeVisible();
  await expect(link).toHaveCount(0);
  await expect(more).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  await info.attach("benefit-off-" + width, { body: await page.screenshot(), contentType: "image/png" });
});

for (const width of [390, 1440]) test(`S17 홈 제휴 카드 0·1·3건 ${width}`, async ({ page, adsApp }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width, height: 900 });
  const region = page.getByRole("region", { name: "우리 지역 제휴 혜택" });
  const order = page.getByTestId("store-home-order-card");
  const recent = page.getByText("최근 주문", { exact: true });
  for (const count of [3, 1, 0]) {
    await page.context().addCookies([{ name: "synthetic-cards", value: String(count), url: adsApp }]);
    await page.goto(adsApp + "/store?fixture=x8-order&view=home");
    await expect(order).toBeVisible();
    await expect(recent).toBeVisible();
    await expect(region).toHaveCount(count ? 1 : 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    if (!count) continue;
    const cards = region.getByRole("listitem");
    await expect(cards).toHaveCount(count);
    expect((await order.boundingBox())!.y).toBeLessThan((await region.boundingBox())!.y);
    expect((await region.boundingBox())!.y).toBeLessThan((await recent.boundingBox())!.y);
    const next = region.getByRole("button", { name: "다음 혜택" });
    await expect(cards.first()).toBeInViewport({ ratio: 0.95 });
    if (count === 3 && width === 390) {
      await expect(cards.last()).not.toBeInViewport();
      await next.click();
      await expect(cards.nth(1)).toBeInViewport({ ratio: 0.95 });
      await next.click();
      await expect(cards.last()).toBeInViewport({ ratio: 0.95 });
      await region.getByRole("button", { name: "이전 혜택" }).click();
      await expect(cards.nth(1)).toBeInViewport({ ratio: 0.95 });
    } else {
      await expect(next).toBeHidden();
      await expect(cards.last()).toBeInViewport({ ratio: 0.95 });
    }
  }
});
