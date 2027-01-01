import { expect, test, type BrowserContext } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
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

import { hashPassword } from "../../lib/password";

// An isolated Next instance: no inherited app environment, no actual database, no store traffic.
async function startDesign() {
  const root = process.cwd();
  await mkdir("test-results", { recursive: true });
  const dir = await mkdtemp(path.join(root, "test-results", "admin-design-"));
  for (const name of ["app", "components", "application", "lib", "domains", "hooks", "package.json", "tsconfig.json", "postcss.config.mjs", "tailwind.config.ts"])
    await cp(path.join(root, name), path.join(dir, name), { recursive: true });
  await symlink(path.join(root, "node_modules"), path.join(dir, "node_modules"), "junction");
  await writeFile(path.join(dir, "next.config.mjs"), "export default {devIndicators:false};");

  const password = randomBytes(24).toString("hex");
  const password_hash = await hashPassword(password);
  const accounts = ["maju_super_admin", "maju_operator"].map(role => ({
    id: randomUUID(), role, email: role + "@example.invalid", name: "TEST",
    password_hash, status: "active", session_version: 1, must_change_password: false,
  }));
  const db = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/rest/v1/login_throttle_attempts") return res.end("[]");
    if (req.method !== "GET" || url.pathname !== "/rest/v1/app_users") {
      res.writeHead(403).end();
      return;
    }
    const account = accounts.find(a => url.searchParams.get("or") === "(login_id.eq." + a.email + ",email.eq." + a.email + ")");
    const state = accounts.find(a => url.searchParams.get("id") === "eq." + a.id);
    res.end(JSON.stringify(account ? [account] : state ? [{
      status: state.status, session_version: state.session_version, must_change_password: false,
    }] : []));
  });
  const secret = randomBytes(32).toString("hex");
  const env: NodeJS.ProcessEnv = { NODE_ENV: "development", FEATURE_ACCOUNT_LOGIN_V2: "true", NEXT_TELEMETRY_DISABLED: "1", ADMIN_SESSION_SECRET: secret,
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
      origin, close,
      async login(context: BrowserContext, role: "super_admin" | "operator") {
        const account = accounts.find(a => a.role === "maju_" + role)!;
        const login = await context.request.post(origin + "/api/admin/login", {
          data: { email: account.email, password },
        });
        expect(login.ok()).toBeTruthy();
        expect((await login.json()).session).toMatchObject({ role, userId: account.id });
      },
    };
  } catch (error) {
    await close();
    throw error;
  }
}

let app: Awaited<ReturnType<typeof startDesign>>;
test.describe.configure({ mode: "serial", timeout: 240000 });
test.beforeAll(async () => { app = await startDesign(); });
test.afterAll(async () => { await app?.close(); });

test("운영자는 디자인과 시스템에 직접 접근할 수 없다", async ({ page }) => {
  await app.login(page.context(), "operator");
  for (const url of ["/admin/design", "/admin/system"]) {
    await page.goto(app.origin + url, { waitUntil: "commit" });
    await expect(page).toHaveURL(app.origin + "/admin/login", { timeout: 60000 });
    await expect(page.getByRole("heading", { name: "디자인 고정 규칙 견본" })).toHaveCount(0);
  }
});

// 디자인 고정 규칙 견본(/admin/design): 로고·상태 배지·버튼 높이·공용 표가 규칙대로 보인다.
for (const width of [1440, 390]) {
  test(`디자인 견본은 ${width}px에서 규칙대로 보인다`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await app.login(page.context(), "super_admin");
    await page.goto(app.origin + "/admin/design");
    await expect(page.getByRole("heading", { name: "디자인 고정 규칙 견본" })).toBeVisible();
    await expect(page.getByText("배송 완료").first()).toBeVisible();

    const save = page.getByRole("button", { name: "저장 (주 버튼)" });
    const height = (await save.boundingBox())?.height ?? 0;
    // 높이는 rem 기준(휴대폰 2.75rem=44px · PC 2.5rem=40px). 화면 폭에 따라 html 글자 기준(100%·94%·88%)이 달라진다.
    const rootPx = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    expect(Math.abs(height - (width === 390 ? 2.75 : 2.5) * rootPx)).toBeLessThan(1);

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
    await page.screenshot({ fullPage: true, path: `test-results/design-sample-${width}.png` });
  });
}
