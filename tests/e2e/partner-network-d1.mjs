/** D6-01: node tests/e2e/partner-network-d1.mjs (isolated @electric-sql/pglite 0.3.14) */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import playwright from "@playwright/test";
import * as memoryPg from "@electric-sql/pglite";
import * as serverRenderer from "react-dom/server";
import React from "react";
import jsxRuntime from "react/jsx-runtime";
import ts from "typescript";
import { createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
const requireFromHere = createRequire(import.meta.url);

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

// D2: run the actual selector and React panel, including the state change in Chromium.
async function qr(page) {
  const { partnerMenu } = load("domains/partner/public-menu.ts");
  const first = "가상특별시 합성구", second = "합성광역시 합성구";
  const row = (company_id, category, region, status="active") => ({
    company_id, category, region, status, starts_on:"2026-01-01", ends_on:null,
  });
  const menu = partnerMenu([
    row("issuer","general",first), row("issuer","general",second),
    row("a","seafood",first), row("b","meat",second), row("c","ads","*"),
    row("d","general",first), row("e","oil",first,"paused"), row("f","liquor",second,"ended"),
  ], "issuer", "2026-12-31");
  assert.equal(partnerMenu([row("issuer","general","합성구"),row("a","seafood",first)],"issuer","2026-12-31"),null);
  const read = file => readFileSync(file,"utf8");
  await page.setContent('<main id="root"></main>');
  for (const [pkg, file] of [["react","react.development.js"],["react-dom","react-dom.development.js"]]) {
    await page.addScriptTag({content:read(join(dirname(requireFromHere.resolve(pkg + "/package.json")),"umd",file))});
  }
  const compile = file => ts.transpileModule(read(file), { fileName:file, compilerOptions:{
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, jsx:ts.JsxEmit.React,
  }}).outputText;
  await page.evaluate(({code,labels,data}) => {
    const bindings = {
      react:window.React, "lucide-react":{Gift:()=>null},
      "@/domains/partner/public-menu":{publicCategories:labels},
      "./ui/button":{Button:({children,onClick})=>window.React.createElement("button",{onClick},children)},
    };
    const exports = {};
    Function("React","exports","require",code)(window.React,exports,name=>bindings[name]);
    window.ReactDOM.createRoot(document.querySelector("main")).render(
      window.React.createElement(exports.PublicPartnerMenuPanel,{menu:data,contact:true}));
  }, {code:compile("components/public-partner-menu-panel.tsx"),labels:load("domains/partner/public-menu.ts").publicCategories,data:menu});
  const select = page.getByRole("combobox");
  const titles = page.locator("li strong");
  await page.getByRole("button",{name:"상담 요청"}).waitFor();
  assert.equal(await titles.count(),0);
  for (const [region,label] of [[first,"수산 혜택"],[second,"축산 혜택"]]) {
    await select.selectOption(region);
    await page.getByText(label,{exact:true}).waitFor();
    assert.deepEqual(await titles.allTextContents(),[label,"광고"]);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await select.selectOption("");
  await page.getByRole("button",{name:"상담 요청"}).waitFor();
  assert.equal(await titles.count(),0);
}

// D3 contract only: count storage calls, never model uniqueness or RLS in JS.
async function referrals() {
  const source = crypto.randomUUID(), target = crypto.randomUUID(), other = crypto.randomUUID();
  const env = { PARTNER_STORE_KEY_SECRET:crypto.randomUUID() };
  const flags = load("lib/feature-flags.ts", {"./pricing/feature": {}, "./pricing/store-order-feature": {}},env);
  const ids = { isId: value => typeof value === "string" && /^[a-f0-9-]{36}$/.test(value) };
  const rules = load("domains/partner/referral.ts", {"@/domains/pricing/document":ids});
  let writes = 0, alerts = 0, absent = false;
  const service = load("lib/partner-referrals.ts", {
    "server-only": {}, "node:crypto": { createHmac }, "next/server": { NextResponse: Response },
    "@/lib/auth": { scopeHasCapability: () => true }, "@/lib/feature-flags": flags,
    "@/domains/pricing/company-sales-link": { normalizeCompanySalesSlug: () => "fixture" },
    "@/lib/pricing/company-sales-link": { companyIdBySalesSlug: async () => source },
    "@/domains/pricing/document": ids, "@/domains/partner/referral": rules,
    "@/lib/store-inquiries": { storeInquiryPhone: () => "synthetic", notifyStoreInquiryStaff: async () => { alerts++; } },
    "@/lib/store": { supabaseRequest: async (path, options) => {
      if (absent) throw Error("42P01");
      if (!options) {
        assert(path.includes("target_company_id=eq." + target));
        return [target,other].map(target_company_id => ({source_company_id:source,target_company_id}));
      }
      assert.equal(path,"rpc/request_partner_referral");
      const params = JSON.parse(options.body);
      assert.equal(params.p_target,target);
      assert.equal(params.p_region,"가상특별시 합성구");
      assert.equal(params.p_consent,true);
      writes++;
      return crypto.randomUUID();
    } },
  },env);
  const body = {slug:"fixture",membershipId:crypto.randomUUID(),targetCompanyId:target,idempotencyKey:crypto.randomUUID(),
    region:"가상특별시 합성구",storeName:"합성점",consentPolicyVersion:rules.partnerConsentVersion};
  const send = consent => service.referralResponse(() => service.requestReferral({...body,consent}));
  for (const allow of ["",source,target]) {
    env.FEATURE_PARTNER_NETWORK_COMPANY_IDS = allow;
    assert.equal((await send(true)).status,404);
  }
  env.FEATURE_PARTNER_NETWORK_COMPANY_IDS = [source,target,other].join(",");
  for (const consent of [undefined,false]) assert.equal((await send(consent)).status,400);
  assert.deepEqual([writes,alerts],[0,0]);
  absent = true;
  assert.equal((await send(true)).status,404);
  assert.deepEqual([writes,alerts],[0,0]);
  absent = false;
  assert.equal((await send(true)).status,202);
  assert.deepEqual([writes,alerts],[1,1]);
  const inbox = await service.referralInbox({ok:true,companyId:target,role:"customer"});
  assert.deepEqual((await inbox.json()).referrals,[{source_company_id:source,target_company_id:target}]);
  console.log("05/07/12 D3 service boundaries PASS");
}

function settlement() {
  const {manualSettlement} = load("domains/partner/manual-settlement.ts", {
    "@/domains/shared/kst-date":load("domains/shared/kst-date.ts"),
  });
  const link = {id:"r",target_company_id:"b",store_key:"fixture",relationship_ended_at:null};
  const receipt = {referral_id:"r",company_id:"b",store_key:"fixture",evidence_kind:"receipt",evidence_id:"a",
    occurred_at:"2026-07-01T09:00:00+09:00",supply_amount:1000000,collected_amount:1000000,refund_amount:0,status:"approved"};
  const returned = {...receipt,evidence_id:"b",evidence_kind:"return",supply_amount:100000,collected_amount:0,refund_amount:100000};
  const july = manualSettlement(link,[receipt,returned,{...receipt,company_id:"c"}],"2026-07","2026-10-02");
  assert.deepEqual([july.approvedSupply,july.feeWon,july.needsReview],[900000,18000,true]);
  const later = {...receipt,evidence_id:"c",occurred_at:"2026-11-01T09:00:00+09:00"};
  const count = referral => manualSettlement(referral,[receipt,later],"2026-11","2026-11-02").candidates.length;
  assert.equal(count(link),1);
  assert.equal(count({...link,relationship_ended_at:later.occurred_at}),0);
  console.log("09/10 D4 domain PASS");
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
    const utils = {cn: (...classes) => classes.filter(Boolean).join(" ")};
    const { default: Partners } = load("app/admin/partners/page.tsx", {
      "../admin-page-header": load("app/admin/admin-page-header.tsx", {
        "@/components/ui/badge": load("components/ui/badge.tsx", {"@/lib/utils":utils}),
      }),
      "next/navigation": { redirect: location => { throw new URL(location,"http://localhost"); } },
      "next/cache": { revalidatePath() {} },
      "@/lib/auth": { getAdminSession: async () => ({ role:"super_admin", userId:"fixture" }) },
      "@/lib/feature-flags": flags, "@/lib/store": { supabaseRequest: storage },
      "@/domains/shared/kst-date": {}, "@/domains/partner/membership": membership,
      "@/components/ui/button": load("components/ui/button.tsx", {"@/lib/utils": utils}),
    }, env);
    // Bind the original server action to a local form bridge. No Next session, HTTP or external requests.
    async function render(result) {
      submit.length = 0;
      const tree = await Partners({ searchParams: Promise.resolve({ result }) });
      function bridge(child) {
        if (!React.isValidElement(child)) return child;
        if (child.type === "form") {
          submit.push(child.props.action);
          return React.cloneElement(child, { action: undefined });
        }
        return React.cloneElement(child, {}, React.Children.map(child.props.children, bridge));
      }
      await page.setContent(serverRenderer.renderToStaticMarkup(bridge(tree)));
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
    const add = async (company, region, expected, category = "seafood") => {
      const form = page.locator("form").first();
      await form.locator("[name=company]").selectOption(company);
      await form.locator("[name=category]").selectOption(category);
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
    assert.equal(await page.locator("main p").filter({hasText:"→"}).count(),4);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({path:"test-results/partner-d1-"+width+".png", fullPage:true});
    console.log(width,"01 PASS");
    await add(a,region,null,"ads");
    await add(b,"합성광역시 합성구","conflict","ads");
    await page.getByRole("alert").filter({hasText:"이미 참여 중인 지역과 분야"}).waitFor();
    const ads = await db.query("select company_id,region from partner_memberships where category='ads' and status='active'");
    assert.deepEqual(ads.rows,[{company_id:a,region:"*"}]);
    assert.equal((await db.query("select count(*)::int n from partner_membership_audit")).rows[0].n,5);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    console.log(width,"02 PASS");
    await qr(page);
    console.log(width,"03/04 panel PASS");
  } finally { await page.close(); await db.close(); }
}
(async () => {
  await referrals();
  settlement();
  const browser = await playwright.chromium.launch({executablePath:process.env.D6_CHROME});
  try { for (const width of [390,1440]) await run(browser,width); }
  finally { await browser.close(); }
})().catch(e=>{console.error(e.name, e.code, String(e.message).slice(0,85));process.exitCode=1});
