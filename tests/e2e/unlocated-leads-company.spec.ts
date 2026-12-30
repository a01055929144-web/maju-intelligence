import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, copyFile, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";

const company = "00000000-0000-4000-8000-000000000001";
async function startApp(db: string) {
  const root = process.cwd();
  const parent = path.join(root, "test-results");
  await mkdir(parent, { recursive: true });
  const dir = await mkdtemp(path.join(parent, "leads-idle-app-"));
  for (const name of ["app", "components", "application", "domains", "lib", "hooks", "types", "styles"])
    if (existsSync(path.join(root, name))) await cp(path.join(root, name), path.join(dir, name), { recursive: true });
  for (const name of ["package.json", "tsconfig.json", "next-env.d.ts", "postcss.config.mjs", "tailwind.config.ts", "middleware.ts", "instrumentation.ts"])
    await copyFile(path.join(root, name), path.join(dir, name));
  await symlink(path.join(root, "public"), path.join(dir, "public"), "junction");
  const modules = path.join(root, "node_modules");
  if (existsSync(path.join(modules, "pdfjs-dist/package.json"))) {
    await symlink(modules, path.join(dir, "node_modules"), "junction");
  } else {
    // Optional local, lockfile-version cache repair; never modify shared modules.
    const cached = process.env.LEADS_IDLE_PDFJS_DIR;
    const locked = JSON.parse(await readFile(path.join(root, "package-lock.json"), "utf8")).packages["node_modules/pdfjs-dist"].version;
    if (!cached || JSON.parse(await readFile(path.join(cached, "package.json"), "utf8")).version !== locked)
      throw new Error("Isolated dependency missing: lockfile pdfjs-dist required");
    await mkdir(path.join(dir, "node_modules"));
    for (const entry of await readdir(modules, { withFileTypes: true })) {
      if (entry.name === "pdfjs-dist") continue;
      const source = path.join(modules, entry.name), target = path.join(dir, "node_modules", entry.name);
      if (entry.isDirectory()) await symlink(source, target, "junction");
      else if (entry.isFile()) await copyFile(source, target);
    }
    await symlink(path.resolve(cached), path.join(dir, "node_modules/pdfjs-dist"), "junction");
  }
  await writeFile(path.join(dir, "next.config.mjs"), `import base from ${JSON.stringify(pathToFileURL(path.join(root, "next.config.mjs")).href)};export default {...base,devIndicators:false};`);
  const reservation = createServer();
  await new Promise<void>(resolve => reservation.listen(0, "127.0.0.1", resolve));
  const address = reservation.address();
  if (!address || typeof address === "string") throw new Error("Isolated port unavailable");
  const port = address.port, origin = `http://127.0.0.1:${port}`;
  await new Promise<void>(resolve => reservation.close(() => resolve()));
  const password = randomBytes(24).toString("hex");
  const env: NodeJS.ProcessEnv = {};
  for (const name of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE"])
    if (process.env[name]) env[name] = process.env[name];
  Object.assign(env, {
    NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", FEATURE_PROFILES_DB: "off",
    SUPABASE_URL: db, SUPABASE_SERVICE_ROLE_KEY: randomBytes(32).toString("hex"),
    ADMIN_EMAIL: "admin@example.test", ADMIN_PASSWORD: password,
    CUSTOMER_EMAIL: "idle-owner@example.test", CUSTOMER_PASSWORD: password, CUSTOMER_COMPANY_ID: company,
    ADMIN_SESSION_SECRET: randomBytes(32).toString("hex"),
    PRICE_SHEETS_ENABLED: "true", STORE_ORDERING_ENABLED: "true",
    STORE_LINK_SECRET: randomBytes(32).toString("hex"), STORE_PUBLIC_BASE_URL: origin,
    FEATURE_PRICING_COMPANY_IDS: company, FEATURE_STORE_ORDERING_COMPANY_IDS: company,
  });
  const script = `const http=require('node:http');const app=require('next')({dev:true,hostname:'127.0.0.1',port:${port}});app.prepare().then(()=>http.createServer(app.getRequestHandler()).listen(${port},'127.0.0.1')).catch(()=>process.exit(1));`;
  const child = spawn(process.execPath, ["-e", script], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream?.on("data", chunk => { output = (output + String(chunk)).slice(-12000); });
  return { origin, password,
    diagnostics: () => ({ codes: Array.from(new Set(output.match(/\b(?:ENOENT|ENOSPC|ENOMEM|ECONNRESET|MODULE_NOT_FOUND)\b/g) ?? [])), compileError: /Module not found|Can't resolve/.test(output) }),
    async close() {
      child.kill();
      if (child.exitCode === null) await new Promise<void>(resolve => { const timer = setTimeout(resolve, 10000); child.once("exit", () => { clearTimeout(timer); resolve(); }); });
      // Remove only this generated build; retain source/junctions for diagnostics.
      await rm(path.join(dir, ".next"), { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
    },
  };
}


const endpoint = "/api/admin/leads/fix-address";
const screen = "/admin/operations/unlocated-leads";
const ids = [1, 2, 3, 4].map(i => "40000000-0000-4000-8000-" + String(i).padStart(12, "0"));
const [companyA, companyB, leadA, leadB] = ids;
const rows = [leadA, leadB].map((id, i) => ({
  id, business_name: i ? "합성 대상 B" : "합성 대상 A", address: null as string | null,
  latitude: null, longitude: null, administrative_dong: null, updated_at: "2026-12-01T00:00:00Z",
}));
let app: Awaited<ReturnType<typeof startApp>>;
let edits = 0;
const db = createServer(async (req, res) => {
  const url = new URL(req.url!, "http://localhost");
  res.setHeader("content-type", "application/json");
  const send = (value: unknown) => res.end(JSON.stringify(value));
  if (url.pathname.endsWith("/companies")) return send([companyA, companyB].map((id, i) => ({
    id, name: i ? "합성 B" : "합성 A", business_permit_leads: [{ count: 1 }],
  })).filter(row => !url.searchParams.has("id") || url.searchParams.get("id") === "eq." + row.id));
  if (!url.pathname.endsWith("/business_permit_leads")) return send([]);
  const matches = rows.filter((row, i) => url.searchParams.get("company_id") === "eq." + [companyA, companyB][i]
    && (!url.searchParams.has("id") || url.searchParams.get("id") === "eq." + row.id));
  if (req.method === "PATCH" && matches.length === 1) {
    let data = "";
    for await (const part of req) data += part;
    Object.assign(matches[0], JSON.parse(data));
    edits++;
  }
  return send(matches);
});

test.beforeAll(async () => {
  test.setTimeout(360000);
  await new Promise<void>(resolve => db.listen(0, "127.0.0.1", resolve));
  const address = db.address();
  if (!address || typeof address === "string") throw new Error("No synthetic database");
  app = await startApp("http://127.0.0.1:" + address.port);
});
test.afterAll(async () => { db.close(); await app?.close(); });

for (const width of [390, 1440]) test(`위치 정리 회사별 주소 수정 ${width}px`, async ({ page }) => {
  test.setTimeout(720000);
  rows[0].address = null;
  edits = 0;
  await page.setViewportSize({ width, height: 900 });
  await page.route(url => url.origin !== app.origin, route => route.abort());
  const api = app.origin + endpoint;
  await expect.poll(async () => {
    try { return (await page.request.get(api, { timeout: 120000 })).status(); }
    catch { return 0; }
  }, { timeout: 360000 }).toBe(401);
  const address = "합성 전용 시험로";
  const edit = { companyId: companyA, leadId: leadB, address, revision: "synthetic" };
  expect((await page.request.patch(api, { data: edit })).status()).toBe(401);
  console.info("anonymous denied", width);
  const login = await page.request.post(app.origin + "/api/admin/login", {
    data: { email: "admin@example.test", password: app.password }, timeout: 240000,
  });
  expect(login.status()).toBe(200);
  console.info("admin signed in", width);
  const other = await page.request.get(api, { params: { companyId: companyB }, timeout: 120000 });
  expect(other.status()).toBe(200);
  const { items } = await other.json();
  expect(items[0].leadId).toBe(leadB);
  const mismatch = await page.request.patch(api, { data: { ...edit, revision: items[0].revision } });
  expect(mismatch.status()).toBe(404);
  expect(edits).toBe(0);
  console.info("company mismatch denied", width);
  await page.goto(app.origin + screen, { waitUntil: "domcontentloaded", timeout: 240000 });
  await page.getByRole("combobox").selectOption(companyA, { timeout: 60000 });
  const row = page.getByRole("listitem").filter({ hasText: "합성 대상 A" });
  await expect(row).toBeVisible({ timeout: 30000 });
  await expect(page.getByText(/합성 대상 B/)).toHaveCount(0);
  await row.getByRole("button", { name: "주소 고치기" }).click();
  await page.getByLabel("새 주소").fill(address);
  const response = page.waitForResponse(r => r.url() === api && r.request().method() === "PATCH");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  expect((await response).status()).toBe(200);
  await expect(page.getByText(/주소를 저장했습니다/)).toBeVisible();
  expect(edits).toBe(1);
  expect(rows.map(row => row.address)).toEqual([address, null]);

  // 좌표 재조회는 외부 지오코딩 없이 화면과 요청 계약만 검증한다.
  const requests: string[] = [];
  let retryRows = ["A", "B", "C", "D"].map(key => ({
    leadId: key, businessName: "합성 " + key, address: key === "D" ? "" : "합성 위치", status: "waiting", revision: "v" + key
  }));
  await page.route(api + "**", async route => {
    const request = route.request();
    if (request.method() === "GET") {
      return route.fulfill({ json: { companies: [{ companyId: companyA, companyName: "합성", count: retryRows.length }], items: retryRows, total: retryRows.length, page: 1, pageSize: 25 } });
    }
    expect(request.method()).toBe("POST");
    const body = request.postDataJSON();
    expect(body).toEqual({ companyId: companyA, leadId: body.leadId, revision: "v" + body.leadId });
    requests.push(body.leadId);
    if (body.leadId === "C") return route.fulfill({ status: 409, json: {} });
    if (body.leadId === "A") retryRows = retryRows.filter(item => item.leadId !== "A");
    return route.fulfill({ json: { status: body.leadId === "A" ? "resolved" : "failed", revision: body.revision } });
  });
  await page.getByRole("button", { name: "새로고침", exact: true }).click();
  await page.getByLabel("이 페이지 전체 선택").check();
  await expect(page.getByLabel("합성 D 선택")).toBeDisabled();
  await page.getByRole("button", { name: "선택 3건 다시 찾기" }).click();
  await expect(page.getByText("위치 확인 1건 · 찾지 못함 1건 · 대상 변경 1건")).toBeVisible();
  await expect(page.getByRole("button", { name: "선택 0건 다시 찾기" })).toBeDisabled();
  expect(requests).toEqual(["A", "B", "C"]);
  await page.getByRole("listitem").filter({ hasText: "합성 B" }).getByRole("button", { name: "다시 찾기", exact: true }).click();
  await expect(page.getByText(/원래 주소를 유지/)).toBeVisible();
  expect(requests).toEqual(["A", "B", "C", "B"]);
});
