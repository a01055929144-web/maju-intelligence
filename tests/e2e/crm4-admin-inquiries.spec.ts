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
async function startInbox() {
  const root = process.cwd();
  await mkdir("test-results", { recursive: true });
  const dir = await mkdtemp(path.join(root, "tests", "test-results", "crm4-inbox-"));
  for (const name of ["app", "components", "application", "lib", "domains", "hooks", "package.json", "tsconfig.json", "postcss.config.mjs", "tailwind.config.ts"])
    await cp(path.join(root, name), path.join(dir, name), { recursive: true });
  await symlink(path.join(root, "node_modules"), path.join(dir, "node_modules"), "junction");
  await writeFile(path.join(dir, "next.config.mjs"), "export default {devIndicators:false};");


  const company = randomUUID();
  const phone = "0".repeat(11);
  const writes: string[] = [];
  const db = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const table = url.pathname.split("/").pop();
    if (req.method !== "GET") { writes.push(req.method ?? "write"); res.writeHead(403).end(); return; }
    const rows = table === "store_inquiries" && url.searchParams.get("company_id") === "in.(" + company + ")" ?
      ["new","contacted","closed"].map((status, index) => ({ id: randomUUID(), company_id: company,
        store_name: "합성매장" + index, phone, interest: "배송 " + phone, status, created_at:new Date().toISOString() }))
      : table === "companies" ? [{ id: company, name: "합성유통 " + phone }] : [];
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(rows));
  });
  const actor = randomUUID();
  const secret = randomBytes(32).toString("hex");
  const env: NodeJS.ProcessEnv = { NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", ADMIN_SESSION_SECRET: secret, FEATURE_STORE_INQUIRY_COMPANY_IDS: company,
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
      origin, close, writes,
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


test("CRM4 관리자 매장 문의는 읽기 전용이고 원문이 응답·화면에 없다", async ({browser}, testInfo) => {
  test.setTimeout(600000);
  const app = await startInbox();
  try {
    for (const width of [390,1440]) {
      const context = await browser.newContext({baseURL:app.origin,viewport:{width,height:width===390?844:900}});
      try {
        const page = await context.newPage();
        await page.route("**/*", route => new URL(route.request().url()).origin === app.origin ? route.continue() : route.abort());
        await app.session(context, "operator");
        const denied = await context.request.get(app.origin + "/admin/inquiries",{maxRedirects:0,timeout:180000});
        expect(await denied.text()).not.toContain("합성매장");
        await app.session(context,"super_admin");
        const response = await page.goto(app.origin + "/admin/inquiries",{timeout:180000});
        expect(response?.ok()).toBe(true);
        const raw = "0".repeat(11);
        expect(await response!.text()).not.toContain(raw);
        await expect(page.getByText("새로 1",{exact:true})).toBeVisible({timeout:60000});
        await expect(page.getByText("진행 중 1",{exact:true})).toBeVisible();
        const detail=page.getByRole("button",{name:"합성매장0 상세",exact:true});
        await expect(detail).toBeVisible();
        const capture=async (state:string)=>{
          expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
          await testInfo.attach(state+width,{body:await page.screenshot({fullPage:true}),contentType:"image/png"});
        };
        await capture("inbox");
        await detail.click();
        const dialog=page.getByRole("dialog",{name:"문의 상세"});
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText("합성매장0");
        await expect(dialog).toContainText("배송 번호 가림");
        await expect(dialog).toContainText("****");
        await expect(dialog.locator("input,textarea,form,a[href^='tel:']")).toHaveCount(0);
        await expect(page.locator("body")).not.toContainText(raw);
        await capture("detail");
        await dialog.getByRole("button",{name:"닫기",exact:true}).click();
        await expect(dialog).toHaveCount(0);
        expect(app.writes).toEqual([]);
        console.log("CRM4",width,"pass");
      } finally {await context.close();}
    }
  } finally { await app.close(); }
});
