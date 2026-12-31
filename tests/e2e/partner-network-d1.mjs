/** D6-01: node tests/e2e/partner-network-d1.mjs (isolated @electric-sql/pglite 0.3.14) */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import playwright from "@playwright/test";
import * as memoryPg from "@electric-sql/pglite";
import * as serverRenderer from "react-dom/server";
import React from "react";
import jsxRuntime from "react/jsx-runtime";
import ts from "typescript";

function load(file, dependencies = {}, env = {}) {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const resolve = name => {
    if (name === "react") return React;
    if (name === "react/jsx-runtime") return jsxRuntime;
    if (!Object.hasOwn(dependencies, name)) throw Error("Unexpected dependency: " + name);
    return dependencies[name];
  };
  Function("require", "exports", "process", code)(resolve, exports, { env });
  return exports;
}

async function run(browser, width) {
  const db = new memoryPg.PGlite();
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  try {
    const sql = readFileSync("docs/sql-drafts/20261231-d1-partner-memberships.sql", "utf8");
    await db.exec(`create table companies(id uuid primary key, name text);
      create role anon; create role authenticated; create role service_role;
      create table admin_audit_logs(action text,target_type text,target_id text,metadata jsonb);` + sql);
    const a = crypto.randomUUID(), b = crypto.randomUUID();
    await db.query("insert into companies values ($1,'합성가'),($2,'합성나')", [a,b]);
    const env = { FEATURE_PARTNER_NETWORK_COMPANY_IDS: [a,b].join(',') };
    const flags = load("lib/feature-flags.ts", {"./pricing/feature": {}, "./pricing/store-order-feature": {}},env);
    const membership = load("domains/partner/membership.ts");
    const submit = [];
    async function storage(path, options) {
      const table = path.split("?")[0];
      if (!options) {
        assert(["companies","partner_memberships","partner_membership_audit"].includes(table));
        return (await db.query("select * from " + table)).rows;
      }
      assert.equal(table,"partner_memberships");
      const row = JSON.parse(options.body);
      if (options.method === "POST") {
        return db.query("insert into partner_memberships(company_id,category,region,created_by,actor) values ($1,$2,$3,$4,$5)",
          [row.company_id,row.category,row.region,row.created_by,row.actor]);
      }
      assert.equal(options.method,"PATCH");
      const q = new URLSearchParams(path.split("?")[1]);
      assert.equal(q.get("status"),"eq.active");
      return (await db.query("update partner_memberships set status=$1,actor=$2 where company_id=$3 and id=$4 and status='active' returning id",
        [row.status,row.actor,q.get("company_id").slice(3),q.get("id").slice(3)])).rows;
    }
    const { default: Partners } = load("app/admin/partners/page.tsx", {
      "next/navigation": { redirect: location => { throw new URL(location,"http://localhost"); } },
      "next/cache": { revalidatePath() {} },
      "@/lib/auth": { getAdminSession: async () => ({ role:"super_admin", userId:"fixture" }) },
      "@/lib/feature-flags": flags, "@/lib/store": { supabaseRequest: storage },
      "@/domains/shared/kst-date": {}, "@/domains/partner/membership": membership,
      "@/components/ui/button": load("components/ui/button.tsx", {"@/lib/utils": {cn: (...classes) => classes.filter(Boolean).join(" ")}}),
    }, env);
    // Bind the original server action to a local form bridge. No Next session, HTTP or external requests.
    async function render(result) {
      submit.length = 0;
      const tree = await Partners({ searchParams: Promise.resolve({ result }) });
      const children = React.Children.map(tree.props.children, child => {
        if (child?.type !== "form") return child;
        submit.push(child.props.action);
        return React.cloneElement(child, { action: undefined });
      });
      await page.setContent(serverRenderer.renderToStaticMarkup(React.cloneElement(tree, {}, children)));
    }
    async function click(form, action, expected) {
      const index = await form.evaluate(el => Array.from(document.forms).indexOf(el));
      await capture();
      await form.locator('button[value="' + action + '"]').click();
      const fields = await page.evaluate(() => window.submitted);
      await assert.rejects(submit[index](new Map(fields)), e => e instanceof URL &&
        e.pathname === "/admin/partners" && e.searchParams.get("result") === expected);
      await render(expected);
    }
    await page.route("**/*", route => route.abort());
    page.setDefaultTimeout(6000);
    // setContent replaces the document, so capture on each form submission.
    async function capture() {
      await page.evaluate(() => document.onsubmit = event => {
        event.preventDefault();
        window.submitted = [...new FormData(event.target, event.submitter)];
      });
    }
    await render(null);
    const add = async (company, region, expected) => {
      const form = page.locator("form").first();
      await form.locator("[name=company]").selectOption(company);
      await form.locator("[name=category]").selectOption("seafood");
      await form.locator("[name=region]").fill(region);
      await click(form,"add",expected);
    };
    const region = "가상특별시 합성구";
    await add(a,"합성구","check");
    await add(a," 가상특별시  합성구 ",null);
    await add(b,region,"conflict");
    await page.getByRole("alert").filter({hasText:"이미 참여 중인 지역과 분야"}).waitFor();
    const active = async () => (await db.query("select company_id from partner_memberships where status='active'")).rows.map(r => r.company_id).sort();
    assert.deepEqual(await active(),[a]);
    await add(b,"합성광역시 합성구",null);
    assert.deepEqual(await active(),[a,b].sort());
    await click(page.locator("form").filter({hasText:"합성가 · 참여 중"}),"paused",null);
    await add(b,region,null);
    assert.deepEqual(await active(),[b,b]);
    assert.equal((await db.query("select count(*)::int n from partner_membership_audit")).rows[0].n,4);
    await page.getByText("최근 변경 이력", {exact:true}).waitFor();
    assert.equal(await page.locator("main > p").filter({hasText:"→"}).count(),4);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({path:"test-results/partner-d1-"+width+".png", fullPage:true});
    console.log(width,"PASS");
  } finally { await page.close(); await db.close(); }
}
(async () => {
  const browser = await playwright.chromium.launch({executablePath:process.env.D6_CHROME});
  try { for (const width of [390,1440]) await run(browser,width); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e.name, e.code, String(e.message).slice(0,85));process.exitCode=1});
