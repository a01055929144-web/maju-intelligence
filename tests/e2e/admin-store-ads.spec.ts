import { expect, test, type BrowserContext } from "@playwright/test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { spawn } from "node:child_process";
import { cp, mkdir, mkdtemp, rm, unlink, symlink, writeFile } from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Local port unavailable");
  return "http://127.0.0.1:" + address.port;
}

// An isolated Next instance: no inherited app environment, no actual database, no store traffic.
async function startAdmin() {
  const root = process.cwd();
  await mkdir("test-results", { recursive: true });
  const dir = await mkdtemp(path.join(root, "test-results", "admin-benefits-"));
  for (const name of ["app", "components", "application", "lib", "domains", "hooks", "package.json", "tsconfig.json", "postcss.config.mjs", "tailwind.config.ts"])
    await cp(path.join(root, name), path.join(dir, name), { recursive: true });
  await symlink(path.join(root, "node_modules"), path.join(dir, "node_modules"), "junction");
  await writeFile(path.join(dir, "next.config.mjs"), "export default {devIndicators:false};");

  const now = Date.now();
  const benefit = {
    id: randomUUID(), region_group_id: randomUUID(), title: "합성 혜택", partner_label: "합성 제휴사",
    starts_at: new Date(now - 86400000).toISOString(), ends_at: new Date(now + 86400000).toISOString(),
    unit_fee_krw: 700, enabled: false, approved_at: null as string | null,
  };
  const group = { id: benefit.region_group_id, name: "테스트 묶음", districts: ["가상시"], all_dongs: true, dong_pairs: [], company_ids: [] };
  const event = { benefit_id: benefit.id, company_id: randomUUID(), store_profile_id: randomUUID(),
    occurred_at: new Date(now).toISOString(), kind: "consultation", event_key: randomUUID() };
  const second = { ...event, store_profile_id: randomUUID(), event_key: randomUUID() };
  const member = { id: randomUUID(), company_id: event.company_id, companies: { name: "합성 참여사" },
    status: "active", category: "meat", region: "가상시", starts_on: "2020-01-01", ends_on: null };
  const writes: Record<string, unknown>[] = [];
  let approvals = 0;
  const db = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const table = url.pathname.split("/").pop();
    const q = url.searchParams;
    res.setHeader("Content-Type", "application/json");
    if (req.method === "PATCH" && table === "ad_store_benefits" && q.get("id") === "eq." + benefit.id &&
        q.get("approved_at") === "is.null" && q.get("enabled") === "eq.false" && !benefit.enabled) {
      let body = "";
      for await (const chunk of req) body += chunk;
      const patch = JSON.parse(body);
      if (patch.enabled === true && patch.approved_at && patch.approved_by === actor) {
        approvals++;
        Object.assign(benefit, patch);
        return res.end(JSON.stringify([{ id: benefit.id }]));
      }
    }
    if (table === "ad_store_benefits" && (req.method === "POST" || (req.method === "PATCH" &&
        q.get("partner_membership_id") === "is.null" && q.get("id") === "eq." + benefit.id && q.get("region_group_id") === "eq." + group.id))) {
      let body = "";
      for await (const chunk of req) body += chunk;
      writes.push(JSON.parse(body));
      res.end(JSON.stringify([{ id: benefit.id }]));
      return;
    }
    if (req.method !== "GET") { res.writeHead(403).end(); return; }
    const inPeriod = event.occurred_at >= (q.get("occurred_at") ?? "").slice(4) &&
      event.occurred_at < (q.getAll("occurred_at")[1] ?? "").slice(3);
    const rows = {
      partner_memberships: [member, { ...member, id: randomUUID(), company_id: randomUUID(), companies: { name: "범위 밖" } }],
      ad_region_groups: [group], ad_store_benefits: [benefit],
      ad_store_events: benefit.enabled && q.get("offset") === "0" && inPeriod ? [event, second] : [],
      store_profiles: [{ id: event.store_profile_id, store_name: "합성 매장" }, { id: second.store_profile_id, store_name: "합성 지점" }], store_profile_members: [],
    };
    res.end(JSON.stringify(rows[table as keyof typeof rows] ?? []));
  });
  const actor = randomUUID();
  const secret = randomBytes(32).toString("hex");
  const env: NodeJS.ProcessEnv = { NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", ADMIN_SESSION_SECRET: secret, FEATURE_PARTNER_NETWORK_COMPANY_IDS: event.company_id,
    SUPABASE_URL: await listen(db), SUPABASE_SERVICE_ROLE_KEY: randomUUID() };
  for (const name of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE"])
    if (process.env[name]) env[name] = process.env[name];
  const child = spawn(process.execPath, ["-e", `
    const app=require("next")({dev:true,hostname:"127.0.0.1"});
    app.prepare().then(()=>{const server=require("node:http").createServer(app.getRequestHandler());
    server.listen(0,"127.0.0.1",()=>console.log("ORIGIN:"+server.address().port))});
  `], { cwd: dir, env, stdio: ["ignore", "pipe", "ignore"] });
  async function close() {
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
    db.closeAllConnections();
    db.close();
    await unlink(path.join(dir, "node_modules"));
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  }
  try {
    const origin = await new Promise<string>((resolve, reject) => {
      child.once("exit", () => reject(new Error("isolated Next stopped")));
      child.stdout.on("data", chunk => {
        const port = String(chunk).match(/ORIGIN:(\d+)/)?.[1];
        if (port) resolve("http://127.0.0.1:" + port);
      });
    });
    return {
      origin, close, approvals: () => approvals, writes, member,
      async session(context: BrowserContext, role: "super_admin" | "operator") {
        const payload = Buffer.from(JSON.stringify({ role, userId: actor, name: "TEST", email: "test@example.invalid",
          appRole: role === "super_admin" ? "maju_super_admin" : "maju_operator" })).toString("base64url");
        const signature = createHash("sha256").update(payload + "." + secret).digest("hex");
        await context.addCookies([{ name: "maju_admin_session", value: payload + "." + signature, url: origin, httpOnly: true }]);
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}

for (const width of [390, 1440]) test(`관리자 제휴 혜택 메뉴에서 승인 후 기간 정산까지 ${width}px`, async ({ browser }, testInfo) => {
  test.setTimeout(240000);
  const app = await startAdmin();
  const context = await browser.newContext({ baseURL: app.origin, viewport: { width, height: width === 390 ? 844 : 900 } });
  try {
    const page = await context.newPage();
    await page.route("**/*", route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
    const root = "/admin/store-ads";
    const menu = page.locator('a[href="/admin/partners"]');
    const openBenefits = async () => {
      if (width === 390) {
        // 콜드 시작에서 서버가 표시한 메뉴가 수화된 뒤에만 화면을 이동한다.
        await expect(async () => {
          if (!(await menu.isVisible())) {
            await page.getByRole("button", { name: "메뉴 열기", exact: true }).click({ timeout: 3000 });
          }
          await expect(menu).toBeVisible({ timeout: 2000 });
        }).toPass({ timeout: 45000, intervals: [500, 1000] });
      }
      await expect(menu).toHaveCount(1);
      await menu.click();
      await page.getByRole("link", {name:"혜택", exact:true}).click();
      await expect(page.getByRole("heading", { name: "제휴업체", exact: true })).toBeVisible();
    };
    const capture = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await testInfo.attach(name + "-" + width, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
    };
    await app.session(context, "operator");
    for (const path of [root, root + "/approvals", root + "/settlement", root + "/register"]) {
      await page.goto(app.origin + path, { waitUntil: "commit" });
      await expect(page).toHaveURL(app.origin + "/admin/login", { timeout: 60000 });
      await expect(menu).toHaveCount(0);
    }
    const denied = await context.request.post("/api/admin/store-ads", { data: { action: "approve", id: randomUUID() } });
    expect(denied.status()).toBe(403);
    expect(app.approvals()).toBe(0);
    await app.session(context, "super_admin");
    for (const [suffix, tab] of [["", "benefits"], ["/register", "benefits&action=register"], ["/approvals", "approvals"], ["/settlement?from=2020-01-01&to=2020-01-02&companyId=synthetic&outcome=pending", "settlement&from=2020-01-01&to=2020-01-02&companyId=synthetic&outcome=pending"]]) {
      await page.goto(app.origin + root + suffix, { waitUntil: "commit" });
      await expect(page).toHaveURL(app.origin + "/admin/partners?tab=" + tab, { timeout: 60000 });
      await expect(page.locator('nav[aria-label="제휴업체 메뉴"] a[aria-current="page"]')).toHaveCount(1);
      await expect(page.locator('a[href="/admin/store-ads"]')).toHaveCount(0);
    }
    await page.goto(app.origin + root);
    await openBenefits();
    await expect(page.getByRole("link", { name: "혜택 등록", exact: true })).toBeVisible();
    await capture("entry");
    await page.getByRole("link", { name: "승인", exact: true }).click();
    const approve = page.getByRole("button", { name: "승인", exact: true });
    await expect(page.getByText("상담당 금액(원)", { exact: true })).toHaveCount(0);
    await expect(approve).toBeVisible({ timeout: 60000 });
    await approve.click();
    await page.getByRole("dialog").getByRole("button", { name: "취소" }).click();
    expect(app.approvals()).toBe(0);
    await capture("pending");
    await approve.click();
    await page.getByRole("dialog").getByRole("button", { name: "승인", exact: true }).click();
    await expect(page.getByRole("button", { name: "끄기", exact: true })).toBeVisible({ timeout: 30000 });
    expect(app.approvals()).toBe(1);
    await openBenefits();
    await page.getByRole("link", { name: "정산", exact: true }).click();
    await expect(page.getByText("합성 매장", { exact: true })).toBeVisible({ timeout: 60000 });
    const line = page.locator(width === 390 ? "li" : "tbody tr").filter({ hasText: "합성 제휴사" });
    await expect(line).toHaveCount(1);
    await expect(page.getByText("합성 지점", { exact: true })).toBeVisible();
    await expect(line.getByText("700", { exact: true })).toHaveCount(0);
    await expect(line.getByText(/^1,?400$/)).toBeVisible();
    await expect(page.getByText("건당 금액(원)", { exact: true })).toHaveCount(0);
    await capture("settlement");
    await page.goto(app.origin + root + "/settlement?companyId=synthetic&outcome=pending");
    await expect(page).toHaveURL(app.origin + "/admin/partners?tab=settlement&companyId=synthetic&outcome=pending", { timeout: 60000 });
    await page.getByLabel("시작일").fill("2020-01-01");
    await page.getByLabel("종료일", { exact: true }).fill("2020-01-02");
    await page.getByRole("button", { name: "기간 조회" }).click();
    await expect(page).toHaveURL(/\/admin\/partners\?tab=settlement&from=2020-01-01&to=2020-01-02&companyId=synthetic&outcome=pending$/);
    await expect(page.getByText("기간 내 상담이 없습니다.")).toBeVisible();
    await expect(page.getByText("합성 매장")).toHaveCount(0);
  } finally {
    await context.close();
    await app.close();
  }
});

for (const width of [390, 1440]) test(`참여사 혜택 등록과 미연결 혜택 연결 ${width}px`, async ({ browser }, testInfo) => {
  test.setTimeout(240000);
  const app = await startAdmin();
  const context = await browser.newContext({ baseURL: app.origin, viewport: { width, height: width === 390 ? 844 : 900 } });
  try {
    const page = await context.newPage();
    await page.route("**/*", route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
    const capture = async (name: string) => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await testInfo.attach(name + "-" + width, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
    };
    await app.session(context, "super_admin");
    await page.goto(app.origin + "/admin/partners?tab=benefits&action=register", {timeout: 180000});
    const participant = page.getByRole("combobox", {name: "참여사", exact: true});
    await expect(participant.locator("option")).toHaveCount(2, { timeout: 60000 });
    await participant.selectOption({ label: "합성 참여사 · 축산 · 가상시" });
    await expect(page.getByText("분야 축산 · 지역 가상시")).toBeVisible();
    await page.getByRole("combobox", {name: "지역 묶음", exact: true}).selectOption({label: "테스트 묶음"});
    await page.getByLabel("혜택 이름").fill("합성 혜택 신규");
    await page.getByLabel("혜택 조건").fill("합성 조건");
    await page.getByLabel("시작일").fill("2030-01-01");
    await page.getByLabel("종료일").fill("2030-01-01");
    await capture("participant");
    await page.getByRole("button", {name:"승인 대기로 등록"}).click();
    await expect(page.getByText("등록했습니다. 승인 전에는 노출되지 않습니다.")).toBeVisible({timeout:60000});
    expect(app.writes).toEqual([expect.objectContaining({ partner_membership_id: app.member.id,
      partner_label:"합성 참여사", condition_text:"합성 조건", unit_fee_krw:0, enabled:false,
      starts_at:"2029-12-31T15:00:00.000Z", ends_at:"2030-01-01T15:00:00.000Z" })]);
    await page.getByRole("combobox", { name: "기존 혜택", exact: true }).selectOption({index:1});
    await participant.selectOption({label:"합성 참여사 · 축산 · 가상시"});
    await page.getByLabel("혜택 조건").fill("합성 연결 조건");
    await capture("unlinked");
    await page.getByRole("button", { name: "기존 혜택 연결" }).click();
    await expect(page.getByText("기존 혜택을 참여사에 연결했습니다.")).toBeVisible({timeout:60000});
    expect(app.writes[1]).toEqual({partner_membership_id:app.member.id, partner_label:"합성 참여사", condition_text:"합성 연결 조건"});
  } finally {
    await context.close();
    await app.close();
  }
});
