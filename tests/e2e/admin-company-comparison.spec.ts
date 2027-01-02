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
async function startSales() {
  const root = process.cwd();
  await mkdir(path.join(root, "tests", "test-results"), { recursive: true });
  const dir = await mkdtemp(path.join(root, "tests", "test-results", "r31-compare-"));
  for (const name of ["app", "components", "application", "lib", "domains", "hooks", "package.json", "tsconfig.json", "postcss.config.mjs", "tailwind.config.ts"])
    await cp(path.join(root, name), path.join(dir, name), { recursive: true });
  await symlink(path.join(root, "node_modules"), path.join(dir, "node_modules"), "junction");
  await writeFile(path.join(dir, "next.config.mjs"), "export default {devIndicators:false};");



  const companies = ["합성봄", "합성여름", "합성가을"].map((name,index) => ({
    id:randomUUID(),name,leads:[{count:2}],contacts:[{count:1}],stores:[{count:index}],activeStores:[{count:index+1}],members:[]
  }));
  const writes: string[] = [];
  const db=createServer((req,res)=>{
    const url=new URL(req.url ?? "/", "http://synthetic.invalid");
    const q=url.searchParams, select=q.get("select") || "";
    if(req.method!=="GET"){writes.push("write");res.writeHead(403).end();return;}
    res.setHeader("Content-Type","application/json");
    let rows: unknown[] = [];
    if(url.pathname.endsWith("/companies")) {
      if(select.includes("added:")) {
        const company=companies.find(c=>q.get("id")==="eq."+c.id);
        if(company && company!==companies[2]) rows=[{id:company.id,added:[{count:company===companies[0]?3:0}],
          recent:company===companies[0]?[]:[{}],prev:[{count:7}],cur:[{count:2}]}];
      } else if(select.includes("total:")) {
        rows=[{id:companies[0].id,total:[{count:11}]}];
      } else rows=companies;
    }
    res.end(JSON.stringify(rows));
  });
  const actor = randomUUID();
  const secret = randomBytes(32).toString("hex");
  const env: NodeJS.ProcessEnv = { NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", ADMIN_SESSION_SECRET: secret, ADMIN_MAP_OVERVIEW_ENABLED:"true", PRICE_SHEETS_ENABLED:"true", STORE_ORDERING_ENABLED:"true", STORE_LINK_SECRET:randomBytes(32).toString("hex"), STORE_PUBLIC_BASE_URL:"http://127.0.0.1", FEATURE_STORE_ORDERING_COMPANY_IDS: companies[0].id,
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



test("R31 고객사의 월별 주문·신규·휴면을 회사마다 분리해서 본다",async({browser},testInfo)=>{
  test.setTimeout(600000);
  const app=await startSales();
  try{
    for(const width of [390,1440]){
      const context=await browser.newContext({baseURL:app.origin,viewport:{width,height:width===390?844:900}});
      try{
        await app.session(context,"super_admin");
        const page=await context.newPage();
        await page.route("**/*", route=>new URL(route.request().url()).origin===app.origin ? route.continue():route.abort());
        const res=await page.goto(app.origin+"/admin/sales",{timeout:210000});
        expect(res?.ok()).toBe(true);
        const section=page.getByRole("region",{name:"고객사별 영업 현황"});
        const named=section.getByRole("link",{name:"합성봄",exact:true});
        await expect(named).toBeVisible({timeout:60000});
        const row=(name:string)=>section.locator(width===390?"li:visible":"tbody tr:visible").filter({has:page.getByRole("link",{name,exact:true})});
        const first=row("합성봄");

        await expect(first).toHaveCount(1);
        for (const [label, value] of [["지난달 주문", "7"], ["이번 달 주문", "2"], ["이번 달 신규 매장", "3"], ["14일 휴면", "휴면"]]) {
          if (width === 390) {
            const term = first.getByText(label, { exact: true });
            await expect(term).toBeVisible();
            await expect(term.locator("..").getByRole("link",{name:value,exact:true})).toHaveText(value);
          } else {
            const heading = section.getByRole("columnheader").filter({has:page.getByRole("button",{name:label+" ↕",exact:true})});
            await expect(heading).toBeVisible();
            const index = await heading.evaluate(cell => (cell as HTMLTableCellElement).cellIndex);
            await expect(first.getByRole("cell").nth(index)).toHaveText(value);
          }
        }
        await expect(row("합성여름")).toContainText("사용 중");
        await expect(row("합성여름").getByRole("link",{name:"꺼짐", exact:true})).toHaveCount(6);
        await expect(row("합성가을")).toContainText("조회 실패");
        await expect(row("합성가을").getByRole("link",{name:"조회 실패",exact:true})).toHaveCount(4);
        expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        await testInfo.attach("sales-"+width,{body:await page.screenshot({fullPage:true}),contentType:"image/png"});

        expect(app.writes).toEqual([]);
      }finally{await context.close();}
    }
  }finally{await app.close();}
});
