import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { cp, copyFile, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig, test as base } from "@playwright/test";

export const company = "00000000-0000-4000-8000-000000000001";
export const leads = Array.from({ length: 2000 }, (_, index) => ({
  id: `30000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  businessName: `합성리드 ${String(index + 1).padStart(4, "0")}`,
  address: "", phone: "", isActive: true, leadPeriod: "recent",
  openDate: new Date().toISOString().slice(0, 10), industryPrimary: "한식", industryTags: [],
  isTargetIndustry: true, isTemporaryOperation: false, isTemporaryOperationSuspected: false,
  isDuplicate: false, nextActionReasons: [], scoreTotal: 50, scoreBreakdown: {}, grade: "B", status: "신규",
  createdAt: "2026-12-29T00:00:00.000Z", updatedAt: "2026-12-29T00:00:00.000Z",
}));

// Actual unchanged Next app, no .env, database, provider or operating credentials.
async function startApp() {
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
    CUSTOMER_EMAIL: "idle-owner@example.test", CUSTOMER_PASSWORD: password, CUSTOMER_COMPANY_ID: company,
    ADMIN_SESSION_SECRET: randomBytes(32).toString("hex"),
    PRICE_SHEETS_ENABLED: "true", STORE_ORDERING_ENABLED: "true",
    STORE_LINK_SECRET: randomBytes(32).toString("hex"), STORE_PUBLIC_BASE_URL: origin,
    FEATURE_PARTNER_NETWORK_COMPANY_IDS: company,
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

export const test = base.extend<object, { idleApp: Awaited<ReturnType<typeof startApp>> }>({
  idleApp: [async ({}, use) => {
    const app = await startApp();
    try { await use(app); } finally { console.info("[CX-T3 environment]", JSON.stringify(app.diagnostics())); await app.close(); }
  }, { scope: "worker", timeout: 180000 }],
});

export default defineConfig({
  testDir: path.join(process.cwd(), "tests/e2e"), testMatch: "leads-navigation-idle.spec.ts",
  outputDir: path.join(process.cwd(), "test-results/leads-navigation-idle"),
  workers: 1, retries: 0, timeout: 180000,
  use: { headless: true, viewport: { width: 1440, height: 900 }, trace: "off", screenshot: "off",
    launchOptions: existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe") ? { executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" } : {} },
});
