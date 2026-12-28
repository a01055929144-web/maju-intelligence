import { createHash, createHmac, randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import { spawn, execFileSync, type ChildProcess } from "node:child_process";
import { cp, copyFile, mkdir, symlink, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig, type BrowserContext } from "@playwright/test";
import { invokeActualQrHandler } from "./tenant-isolation-transport";
import { publicDocumentLinkExpiry } from "../../../domains/pricing/document-share";
import { lineFromCatalog } from "../../../domains/pricing/document";

export const tenantA = "00000000-0000-4000-8000-000000000001";
export const tenantB = "00000000-0000-4000-8000-000000000002";
export const sharedId = "10000000-0000-4000-8000-000000000001";
export const onlyA = "10000000-0000-4000-8000-00000000000a";
export const onlyB = "10000000-0000-4000-8000-00000000000b";
export const quoteId = "10000000-0000-4000-8000-000000000003";
const sessionSecret = randomBytes(32).toString("hex");
const linkSecret = randomBytes(32).toString("hex");
const shareSecret = randomBytes(32).toString("hex");
export const userFor = (company: string) => company === tenantA ? "20000000-0000-4000-8000-00000000000a" : "20000000-0000-4000-8000-00000000000b";
type Row = Record<string, unknown>;
export type ReadTrace = { table: string; query: string; method: string; rpcCompany?: string };
const label = (company: string, area: string) => `${company === tenantA ? "TENANT_A" : "TENANT_B"}_${area}`;
function signedToken(company: string, document: boolean) {
  const nonce = (company === tenantA ? "a" : "b").repeat(32);
  const prefix = document ? "lead-document-link-v1" : "store-link-v1";
  return `${sharedId}.${nonce}.${createHmac("sha256", document ? shareSecret : linkSecret).update(`${prefix}:${sharedId}:${nonce}`).digest("hex")}`;
}
export const publicToken = (company: string) => signedToken(company, true);
export const storeToken = (company: string) => signedToken(company, false);
function content(company: string, kind: "sheet" | "quote") {
  return { kind, title: label(company, kind), companyName: label(company, "company"), contact: "", recipient: "", footer: "",
    validUntil: "2099-12-30", theme: "blue", layout: "table", showPrice: true, showBrand: true, showSpec: true,
    display: { columns: 1, promoLayout: "table", info: [], productWidth: 65, priceIncludesTax: false },
    lines: [lineFromCatalog({ id: sharedId, name: label(company, "product"), displayName: label(company, "product"),
      brand: "", spec: "", unit: "봉", price: 1000, taxType: "exempt" })] };
}
export function syntheticRows() {
  const tables: Record<string, Row[]> = {};
  const add = (table: string, row: Row) => (tables[table] ??= []).push(row);
  for (const company of [tenantA, tenantB]) {
    const user = userFor(company), name = label(company, "company");
    add("company_feature_profiles", { company_id: company, groups: company === tenantA ? ["pricing"] : ["store"], is_reference: false, money_approved_note: null, updated_by: "synthetic", updated_at: "2099-01-01T00:00:00Z" });
    add("companies", { id: company, name, owner_name: "합성 담당", status: "active", sales_link_slug: company === tenantA ? "synthetic-a" : "synthetic-b", business_type: "농산" });
    add("app_users", { id: user, name: "합성 담당", status: "active", session_version: 1, must_change_password: false });
    add("company_members", { id: sharedId, company_id: company, user_id: user, role: "owner", status: "active",
      app_users: { status: "active", name: "합성 담당", phone: "" }, companies: { status: "active", owner_name: "합성 담당" } });
    add("store_account_members", { id: sharedId, company_id: company, auth_user_id: user, store_account_id: sharedId, role: "owner", status: "active", store_accounts: { id: sharedId, customer_id: sharedId } });
    add("store_accounts", { id: sharedId, company_id: company, customer_id: sharedId, status: "active", business_status: "active" });
    for (const id of [sharedId, company === tenantA ? onlyA : onlyB]) {
      add("business_permit_leads", { id, company_id: company, business_name: label(company, "lead"), address: "", phone: "", industry: "한식", industry_raw: "일반음식점", is_target_industry: true, open_date: new Date().toISOString().slice(0, 10), permit_date: new Date().toISOString().slice(0, 10), status: "new", is_active: true,
        source: "synthetic", source_list: [], merged_into_lead_id: null, matched_customer_id: null, target_type: "restaurant", score_total: 50, score_breakdown: {}, latitude: null, longitude: null });
      add("normalized_customers", { id, company_id: company, customer_name: label(company, "store"), business_name: label(company, "store"), address: "", phone: "", status: "active", business_status: "active", relationship_status: "active", duplicate_of: null, grade_override: null });
      add("store_orders", { id, company_id: company, customer_id: sharedId, delivery_date: "2099-01-05", status: "submitted", known_total: 1000, taxable_supply: 0, exempt_supply: 1000, tax_amount: 0,
        has_market_price: false, request_memo: label(company, "order"), submitted_at: "2099-01-01T00:00:00Z", updated_at: "2099-01-01T00:00:00Z", revision: 1, ordered_by_member_id: null, store_account_id: null,
        store_order_lines: [{ id: sharedId, product_name: label(company, "product"), quantity: 1, unit_price: 1000, total_amount: 1000, sales_unit: "봉" }] });
      add("store_inquiries", { id, company_id: company, store_name: label(company, "inquiry"), phone: company === tenantA ? "01000000001" : "01000000002", preferred_time: "anytime", interest: "price", status: "new", source_code: null, consent_at: "2099-01-01T00:00:00Z", created_at: "2099-01-01T00:00:00Z" });
    }
    for (const kind of ["sheet", "quote"] as const) {
      const id = kind === "sheet" ? sharedId : quoteId;
      const value = content(company, kind);
      add("pricing_documents", { id, company_id: company, kind, revision: 1, content: value, archived_at: null, updated_at: "2099-01-01T00:00:00Z" });
      add("pricing_document_versions", { id, company_id: company, document_id: id, kind, version: 1, revision: 1, content: value, published_at: "2099-01-01T00:00:00Z" });
    }
    const extra = company === tenantA ? onlyA : onlyB;
    add("pricing_documents", { id: extra, company_id: company, kind: "sheet", revision: 1, content: content(company, "sheet"), archived_at: null, updated_at: "2099-01-01T00:00:00Z" });
    add("pricing_document_versions", { id: extra, document_id: extra, company_id: company, version: 1, revision: 1, content: content(company, "sheet"), published_at: "2099-01-01T00:00:00Z" });
    add("storefront_links", { id: extra, company_id: company, customer_id: extra, document_version_id: extra, revoked_at: null, can_order: true, view_count: 0, token_nonce: "0".repeat(32), token_hash: "0".repeat(64), issued_at: "2099-01-01T00:00:00Z", expires_at: "2099-12-31T00:00:00Z" });
    add("pricing_default_public_documents", { company_id: company, document_id: sharedId });
    add("pricing_document_share_links", { id: sharedId, company_id: company, document_id: sharedId, document_version_id: sharedId, lead_id: null, send_id: null, revoked_at: null,
      created_by_key: "synthetic", token_nonce: (company === tenantA ? "a" : "b").repeat(32), token_hash: createHash("sha256").update(publicToken(company)).digest("hex"), issued_at: "2099-01-01T00:00:00Z", expires_at: publicDocumentLinkExpiry("2099-12-30") });
    add("storefront_links", { id: sharedId, company_id: company, customer_id: sharedId, document_version_id: sharedId, revoked_at: null, can_order: true, view_count: 0,
      token_nonce: (company === tenantA ? "a" : "b").repeat(32), token_hash: createHash("sha256").update(storeToken(company)).digest("hex"), issued_at: "2099-01-01T00:00:00Z", expires_at: "2099-12-31T00:00:00Z" });
    add("product_catalog", { id: sharedId, company_id: company, name: label(company, "product"), is_active: true, order_pricing_mode: "fixed", category: "농산", tax_type: "exempt" });
    add("store_order_settings", { company_id: company, delivery_weekdays: [0, 1, 2, 3, 4, 5, 6], holidays: [], cutoff_days_before: 0, cutoff_time: "23:59", minimum_amount: 0, minimum_policy: "notice", delivery_fee: 0, notice: "", market_price_notice: "" });
    add("company_profiles", { company_id: company, company_name: name, self_order_enabled: true, delivery_weekdays: [0, 1, 2, 3, 4, 5, 6] });
  }
  return tables;
}
// A deliberately small PostgREST query model, NOT an authorization mock. No
// implicit tenant is added: removing the product company filter returns A+B.
export function filterRows(rows: Row[], query: URLSearchParams) {
  return rows.filter(row => Array.from(query).every(([key, expression]) => {
    if (["select", "limit", "offset", "order", "or", "and"].includes(key) || key.includes(".")) return true;
    const value = key.includes("->>") ? (row[key.split("->>")[0]] as Row)?.[key.split("->>")[1]] : row[key];
    if (expression.startsWith("eq.")) return String(value) === expression.slice(3);
    if (expression === "is.null") return value == null;
    if (expression === "not.is.null") return value != null;
    if (expression.startsWith("in.(")) return expression.slice(4, -1).split(",").includes(String(value));
    if (expression.startsWith("not.in.(")) return !expression.slice(8, -1).split(",").includes(String(value));
    if (expression.startsWith("gt.")) return String(value) > expression.slice(3);
    if (expression.startsWith("gte.")) return String(value) >= expression.slice(4);
    if (expression.startsWith("lt.")) return String(value) < expression.slice(3);
    if (expression.startsWith("lte.")) return String(value) <= expression.slice(4);
    return true;
  }));
}
async function listen(server: Server) {
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Synthetic server unavailable");
  return `http://127.0.0.1:${address.port}`;
}
export async function createTenantApp(options: { multiCompanyAccount?: boolean } = {}) {
  const rows = syntheticRows(), trace: ReadTrace[] = [], blockedWrites: string[] = [];
  if (options.multiCompanyAccount) {
    // One synthetic post-provider identity, two ordinary company memberships.
    // This does not exercise Kakao credentials or the provider callback.
    const user = userFor(tenantA);
    rows.company_feature_profiles = rows.company_feature_profiles.map(row => ({
      ...row, is_reference: row.company_id === tenantA,
      groups: row.company_id === tenantA ? [] : ["sales", "pricing", "store"],
    }));
    rows.app_users = rows.app_users.filter(row => row.id === user);
    rows.company_members = rows.company_members.map(row => ({
      ...row, user_id: user, id: row.company_id === tenantB ? onlyB : sharedId,
    }));
    rows.store_account_members = rows.store_account_members.map(row => ({ ...row, auth_user_id: user }));
  }
  const backend = createServer(async (request, response) => {
    const url = new URL(request.url!, "http://synthetic.invalid"), table = url.pathname.replace("/rest/v1/", "");
    const entry: ReadTrace = { table, query: url.search, method: request.method || "GET" }; trace.push(entry);
    response.setHeader("content-type", "application/json");
    if (table.startsWith("rpc/")) {
      let raw = ""; for await (const chunk of request) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      entry.rpcCompany = body.p_company || body.p_company_id;
      if (table === "rpc/pricing_p1" && !rows.companies.some(row => row.id === body.p_company)) { response.writeHead(400).end("{}"); return; }
      if (table === "rpc/pricing_p1" && body.p_action === "profile") return response.end(JSON.stringify({ revision: 0, content: { companyName: label(body.p_company, "company"), businessType: "농산", contact: "", footer: "" } }));
      if (table === "rpc/pricing_p1" && body.p_action === "promotions") return response.end("[]");
      if (table === "rpc/pricing_p1" && body.p_action === "catalog") return response.end(JSON.stringify({ items: [], total: 0 }));
      if (table === "rpc/store_recent_dispatch_prices") return response.end("[]");
      if (table === "rpc/record_storefront_view") return response.end("null");
      if (table === "rpc/storefront_link_metrics") return response.end("[]");
      if (table === "rpc/pricing_s2_public_request_guard") return response.end('"allowed"');
      if (table === "rpc/record_pricing_document_view_v1") return response.end("null");
      if (table === "rpc/resolve_pricing_document_link_head_v1") return response.end(JSON.stringify(sharedId));
      blockedWrites.push(table); response.writeHead(405).end("{}"); return;
    }
    // Synthetic persistence only. It does not authenticate or add a company filter:
    // the actual admin route must reject unauthorized calls before reaching this.
    if (request.method === "POST" && ["company_feature_profiles", "admin_audit_logs"].includes(table)) {
      let raw = ""; for await (const chunk of request) raw += chunk;
      const incoming = JSON.parse(raw) as Row[];
      const target = rows[table] ??= [];
      for (const row of incoming) {
        const old = table === "company_feature_profiles" ? target.findIndex(value => value.company_id === row.company_id) : -1;
        if (old >= 0) target[old] = { ...target[old], ...row }; else target.push(row);
      }
      return response.end(JSON.stringify(incoming));
    }
    if (request.method !== "GET" && request.method !== "HEAD") { blockedWrites.push(table); response.writeHead(405).end("{}"); return; }
    let selected = filterRows(rows[table] ?? [], url.searchParams);
    // Composite FK (company_id,document_id), as in pricing_p1.sql; this is
    // relation expansion, not an implicit filter on the parent request.
    if (table === "pricing_documents" && url.searchParams.get("select")?.includes("versions:"))
      selected = selected.map(row => ({ ...row, versions: (rows.pricing_document_versions ?? []).filter(version => version.document_id === row.id && version.company_id === row.company_id).slice(0, 1) }));
    response.setHeader("content-range", `0-${Math.max(0, selected.length - 1)}/${selected.length}`);
    const offset = Number(url.searchParams.get("offset") || 0), limit = Number(url.searchParams.get("limit") || selected.length);
    selected = selected.slice(offset, offset + limit);
    response.end(request.method === "HEAD" ? undefined : JSON.stringify(selected));
  });
  const db = await listen(backend), reservation = createServer(), origin = await listen(reservation);
  await new Promise<void>(resolve => reservation.close(() => resolve()));
  const root = process.cwd();
  const sourceTrees = execFileSync("git", ["rev-parse", "HEAD:app", "HEAD:components", "HEAD:lib", "HEAD:domains", "HEAD:application", "HEAD:hooks", "HEAD:middleware.ts", "HEAD:next.config.mjs", "HEAD:instrumentation.ts", "HEAD:package-lock.json"], { cwd: root, encoding: "utf8" });
  const key = createHash("sha256").update(sourceTrees + "isolated-dist-v2").digest("hex").slice(0, 16);
  const dir = path.join(root, "test-results", `tenant-isolation-app-${key}`);
  if (!existsSync(path.join(dir, "package.json"))) {
    await mkdir(dir, { recursive: true });
    for (const name of ["public", "node_modules"])
      if (existsSync(path.join(root, name))) await symlink(path.join(root, name), path.join(dir, name), "junction");
    for (const name of ["app", "components", "application", "domains", "lib", "hooks", "types", "styles"])
      if (existsSync(path.join(root, name))) await cp(path.join(root, name), path.join(dir, name), { recursive: true });
    for (const name of ["tsconfig.json", "next-env.d.ts", "next.config.mjs", "postcss.config.mjs", "tailwind.config.ts", "middleware.ts", "instrumentation.ts"])
      await copyFile(path.join(root, name), path.join(dir, name));
    await writeFile(path.join(dir, "next.config.mjs"), `import base from ${JSON.stringify(pathToFileURL(path.join(root, "next.config.mjs")).href)};export default {...base,devIndicators:false,distDir:process.env.TENANT_ISOLATION_DIST_DIR};`);
    await copyFile(path.join(root, "package.json"), path.join(dir, "package.json"));
  }
  const env: NodeJS.ProcessEnv = {};
  for (const name of ["PATH", "Path", "SystemRoot", "WINDIR", "TEMP", "TMP", "HOME", "USERPROFILE"]) if (process.env[name]) env[name] = process.env[name];
  const both = [tenantA, tenantB].join(",");
  Object.assign(env, { NODE_ENV: "development", NEXT_TELEMETRY_DISABLED: "1", TENANT_ISOLATION_DIST_DIR: `.next-cxs1-${new URL(origin).port}`, FEATURE_PROFILES_DB: "off", ADMIN_SESSION_SECRET: sessionSecret,
    SUPABASE_URL: db, NEXT_PUBLIC_SUPABASE_URL: db, SUPABASE_SERVICE_ROLE_KEY: randomBytes(32).toString("hex"),
    PRICE_SHEETS_ENABLED: "true", STORE_ORDERING_ENABLED: "true", STORE_LINK_SECRET: linkSecret, STORE_PUBLIC_BASE_URL: origin,
    LEAD_DOCUMENT_LINK_SECRET: shareSecret, LEAD_DOCUMENT_SHARING_ENABLED: "true", LEAD_DOCUMENT_SHARING_COMPANY_IDS: both,
    STORE_PUBLIC_OWNER_ONBOARDING_ENABLED: "true", FEATURE_STORE_PUBLIC_OWNER_ONBOARDING_COMPANY_IDS: both, STORE_OWNER_ONBOARDING_SECRET: randomBytes(32).toString("hex"),
    PUBLIC_DOCUMENT_ORDER_ENTRY_ENABLED: "true", STORE_MEMBER_SESSION_ENABLED: "true", FEATURE_STORE_MEMBER_SESSION_COMPANY_IDS: both,
    FEATURE_PRICING_COMPANY_IDS: both, FEATURE_STORE_ORDERING_COMPANY_IDS: both, FEATURE_STORE_INQUIRY_COMPANY_IDS: both,
    FEATURE_COMPANY_SALES_LINK_COMPANY_IDS: both, FEATURE_COMPANY_LINK_UNIFY_COMPANY_IDS: both,
    FEATURE_STORE_LINK_DETAIL_COMPANY_IDS: both });
  if (options.multiCompanyAccount) {
    // Seed only A's switches. B must receive its permitted groups through the
    // unchanged production instrumentation/runtime, never a fixture B allowlist.
    for (const [key, value] of Object.entries(env))
      if (key.endsWith("_COMPANY_IDS") && value === both) env[key] = tenantA;
    env.FEATURE_PROFILES_DB = "on";
  }
  const script = `const http=require('node:http');const app=require('next')({dev:true,hostname:'127.0.0.1',port:${new URL(origin).port}});app.prepare().then(()=>http.createServer((req,res)=>{const pathname=new URL(req.url,'http://synthetic.invalid').pathname;if(pathname.startsWith('/api/'))res.once('finish',()=>console.log('[CX-S1 http]'+JSON.stringify({path:pathname.replace(/[0-9a-f-]{36}/gi,'[synthetic-id]'),status:res.statusCode})));return app.getRequestHandler()(req,res)}).listen(${new URL(origin).port},'127.0.0.1')).catch(()=>process.exit(1));`;
  let diagnostics = "";
  const processHandle: ChildProcess = spawn(process.execPath, ["-e", script], { cwd: dir, env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  for (const stream of [processHandle.stdout, processHandle.stderr]) stream?.on("data", chunk => { diagnostics = (diagnostics + String(chunk)).slice(-32000); });
  return { origin, db, trace, blockedWrites, processHandle, referenceOnlyBaseline: Boolean(options.multiCompanyAccount && env.FEATURE_PRICING_COMPANY_IDS === tenantA && env.FEATURE_STORE_ORDERING_COMPANY_IDS === tenantA), get diagnostics() { return diagnostics; },
    get safeDiagnostics() { return {
      serverApi: diagnostics.split("\n").filter(line => line.includes("[CX-S1 http]")).flatMap(line => { try { return [JSON.parse(line.split("[CX-S1 http]")[1]) as { path: string; status: number }]; } catch { return []; } }).slice(-30),
      codes: Array.from(new Set(diagnostics.match(/\b(?:ENOENT|ENOSPC|EACCES|ENOMEM|MODULE_NOT_FOUND|ECONNREFUSED|ECONNRESET)\b/g) ?? [])),
      webpackModuleResolution: /Module not found|Can.t resolve/.test(diagnostics),
      errors: Array.from(new Set(diagnostics.match(/\b(?:TypeError|ReferenceError|SyntaxError|ModuleNotFoundError)\b/g) ?? [])),
      modules: Array.from(new Set(Array.from(diagnostics.matchAll(/Cannot find module ['"]([^'"\r\n]+)['"]/g), match => path.basename(match[1])))),
    }; },
    profileDigest() { return createHash("sha256").update(JSON.stringify([rows.company_feature_profiles, rows.admin_audit_logs ?? []])).digest("hex"); },
    qrHandler(slug: string, cookie: string) { return invokeActualQrHandler({ root: dir, origin, slug, cookie, expectedA: publicToken(tenantA), expectedB: publicToken(tenantB) }, env); },
    async close() {
      processHandle.kill();
      if (processHandle.exitCode === null) await new Promise<void>(resolve => { const timer = setTimeout(resolve, 10_000); processHandle.once("exit", () => { clearTimeout(timer); resolve(); }); });
      backend.closeAllConnections(); await new Promise<void>(resolve => backend.close(() => resolve()));
      const generated = path.resolve(dir, env.TENANT_ISOLATION_DIST_DIR!);
      // Only this fixture's unique generated build, never source/shared caches.
      if (generated.startsWith(path.resolve(dir) + path.sep + ".next-cxs1-"))
        await rm(generated, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }).catch(() => console.info("[CX-S1] generated build retained"));
    },
  };
}
export async function authenticate(context: BrowserContext, origin: string, company: string, options: { userCompany?: string; tamper?: boolean; store?: boolean; admin?: boolean } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify(options.admin ? { email: "admin@example.test", role: "super_admin", appRole: "maju_super_admin", name: "synthetic-admin" } : options.store ? { authUserId: userFor(options.userCompany ?? company), issuedAt: now, expiresAt: now + 3600 } : {
    appRole: "customer_user", companyId: company, companyName: label(company, "company"), email: "synthetic@example.test", role: "owner", name: "합성 담당", userId: userFor(options.userCompany ?? company), workspaceRole: "owner", workspaceType: "company",
  })).toString("base64url");
  const signature = createHash("sha256").update(`${payload}.${sessionSecret}`).digest("hex");
  await context.addCookies([{ name: options.admin ? "maju_admin_session" : options.store ? "maju_store_session" : "maju_customer_session", value: `${payload}.${options.tamper ? "0".repeat(64) : signature}`,
    url: origin, httpOnly: true, sameSite: "Lax" }]);
}

// Dedicated execution fixture: the spec starts its own isolated real app, so an
// unrelated shared development server is unnecessary. No common config changes.
export default defineConfig({
  testDir: path.join(process.cwd(), "tests/e2e"), testMatch: "tenant-isolation.spec.ts",
  outputDir: path.join(process.cwd(), "test-results/tenant-isolation-layout"), workers: 1, retries: 0, timeout: 180_000,
  use: { headless: true, viewport: { width: 1440, height: 900 }, trace: "off", screenshot: "off",
    launchOptions: existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe") ? { executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe" } : {} },
});
