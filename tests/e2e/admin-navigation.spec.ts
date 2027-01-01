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
  const dir = await mkdtemp(path.join(root, "test-results", "admin-navigation-"));
  for (const name of ["app", "components", "application", "lib", "domains", "hooks", "package.json", "tsconfig.json", "postcss.config.mjs", "tailwind.config.ts"])
    await cp(path.join(root, name), path.join(dir, name), { recursive: true });
  await symlink(path.join(root, "node_modules"), path.join(dir, "node_modules"), "junction");
  await writeFile(path.join(dir, "next.config.mjs"), "export default {devIndicators:false};");
  const company = "00000000-0000-4000-8000-000000000001";
  const db = createServer((request, response) => {
    if (request.method !== "GET") { response.writeHead(405).end(); return; }
    const table = new URL(request.url || "/", "http://127.0.0.1").pathname.split("/").pop();
    const count = [{ count: 0 }];
    const rows = table === "companies"
      ? [{ id: company, name: "합성유통", leads: count, contacts: count, stores: count, members: [] }]
      : table === "company_lead_search_regions" ? [{ company_id: company, label: "합성시 합성구" }] : [];
    response.setHeader("Content-Type", "application/json");
    response.end(JSON.stringify(rows));
  });
  const actor = randomUUID();
  const secret = randomBytes(32).toString("hex");
  const env: NodeJS.ProcessEnv = { NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", ADMIN_SESSION_SECRET: secret,
    CI_LAYOUT_FIXTURES: "enabled", FEATURE_ADMIN_STORE_MANAGEMENT_COMPANY_IDS: company,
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
      origin, close, company,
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

// Baseline: the separate benefits entry exists until AD-3 redirects it.
const groups = {
  홈: ["/admin"],
  매장: ["/admin/stores", "/admin/owners"],
  고객사: ["/admin/companies", "/admin/partners", "/admin/store-ads"],
  마주: ["/admin/sales", "/admin/regions"],
  설정: ["/admin/accounts", "/admin/billing", "/admin/uploads", "/admin/operations/unlocated-leads", "/admin/system", "/admin/design"],
};

test("AD-7 관리자 메뉴와 같은 고객사 상세 이동", async ({ browser }) => {
  test.setTimeout(600_000);
  const app = await startAdmin();
  try {
    for (const width of [390, 1440]) {
      const context = await browser.newContext({ baseURL: app.origin, viewport: { width, height: width === 390 ? 844 : 900 } });
      try {
        await context.route("**/*", route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
        await app.session(context, "super_admin");
        const page = await context.newPage();
        const menu = page.locator('nav[aria-label="관리자 메뉴"]');
        const active = menu.locator('a[aria-current="page"]');
        async function check(path: string) {
          const trigger = page.getByRole("button", { name: "메뉴 열기", exact: true });
          if (width === 390 && await trigger.isVisible()) await trigger.click();
          await expect(menu).toBeVisible();
          await expect(active).toHaveCount(1);
          await expect(active).toHaveAttribute("href", path);
          await expect(active).toBeVisible();
          expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
          if (width === 390) await page.getByRole("button", { name: "메뉴 닫기", exact: true }).click();
        }
        const mergedPaths = Object.values(groups).flat();
        for (const path of mergedPaths) {
          const response = await page.goto(path, { waitUntil: "domcontentloaded", timeout: 90000 });
          expect(response?.ok()).toBe(true);
          await expect(page).toHaveURL(app.origin + path);
          await check(path);
          if (path === "/admin") {
            await expect(menu.locator("details > summary span:first-child")).toHaveText(Object.keys(groups));
            for (const [label, paths] of Object.entries(groups)) {
              const group = menu.locator("details").filter({ has: page.locator("summary").filter({hasText: label}) });
              expect(await group.locator("a").evaluateAll(links => links.map(a => a.getAttribute("href")))).toEqual(paths);
            }
          }
          if (path === "/admin/sales" || path === "/admin/regions") {
            const tab = path.split("/").at(-1);
            const destination = "/admin/companies/" + app.company + "?tab=" + tab;
            const link = page.getByRole("link", { name: "합성유통", exact: true }).first();
            await expect(link).toHaveAttribute("href", destination);
            await link.click();
            await expect(page).toHaveURL(app.origin + destination);
            await check("/admin/companies");
          }
        }
        for (const suffix of ["register", "approvals", "settlement"]) {
          const legacy = "/admin/store-ads/" + suffix;
          await page.goto(legacy, { waitUntil: "domcontentloaded", timeout: 90000 });
          await expect(page).toHaveURL(app.origin + legacy);
          await check("/admin/store-ads");
        }
      } finally { await context.close(); }
    }
  } finally { await app.close(); }
});
