// Synthetic PG17 only. Two independent connections; no production URL is accepted.
import pg from "pg";
import { readFileSync } from "node:fs";
if (process.env.PGHOST !== "127.0.0.1" || process.env.PGDATABASE !== "cx_f3c_signup_lead_test") throw new Error("isolated local fixture required");
const clients = [new pg.Client({ query_timeout: 15000 }), new pg.Client({ query_timeout: 15000 })];
const company = "00000000-0000-4000-8000-000000000001";
const account = n => `30000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const query = n => ({ text: "select finalize_store_signup_v2($1,$2,'company_link') as result", values: [company, account(n)] });
function check(value, label) { if (!value) throw new Error(label); }
try {
  await Promise.all(clients.map(client => client.connect()));
  const version = await clients[0].query("show server_version_num");
  check(Number(version.rows[0].server_version_num) >= 170000 && Number(version.rows[0].server_version_num) < 180000, "PG17 required");
  const database = await clients[0].query("select current_database() db");
  check(database.rows[0].db === "cx_f3c_signup_lead_test", "dedicated synthetic database required");
  await clients[0].query("begin");
  await clients[0].query(query(8));
  let finished = false;
  const competing = clients[1].query(query(9)).then(result => { finished = true; return result; });
  await new Promise(resolve => setTimeout(resolve, 200));
  check(!finished, "different-account competitor must wait on company lock");
  await clients[0].query("commit");
  check((await competing).rows[0].result.match === "conflict", "duplicate physical identity must not create another lead");
  const count = await clients[0].query("select count(*)::int n from business_permit_leads where company_id=$1 and business_number='1234567899'", [company]);
  check(count.rows[0].n === 1, "concurrent duplicate lead");
  await clients[0].query("begin");
  await clients[0].query(query(10));
  const replay = clients[1].query(query(10));
  await clients[0].query("commit");
  check((await replay).rows[0].result.replayed === true, "same-account concurrent retry must replay");
  const rows = await clients[0].query("select count(*)::int n from store_signup_lead_finalizations where company_id=$1 and store_account_id=$2", [company, account(10)]);
  check(rows.rows[0].n === 1, "concurrent replay ledger duplicate");
  const registration = await clients[0].query("select business_number from business_permit_leads where matched_customer_id='20000000-0000-4000-8000-000000000010'");
  check(registration.rows[0]?.business_number === "1234567810", "signup account registration number omitted");
  const before = await clients[0].query("select (select count(*) from business_permit_leads)::int leads, (select count(*) from lead_actions)::int actions");
  await clients[0].query(readFileSync(new URL("../docs/sql-drafts/20261227-cx-f3c-store-signup-lead.down.sql", import.meta.url), "utf8"));
  const after = await clients[0].query("select (select count(*) from business_permit_leads)::int leads, (select count(*) from lead_actions)::int actions");
  check(JSON.stringify(before.rows) === JSON.stringify(after.rows), "down deleted signup history");
  const old = await clients[0].query("select to_regprocedure('finalize_store_signup_v1(uuid,uuid,text,uuid)') is not null ok");
  check(old.rows[0].ok, "down changed legacy v1");
  console.log("CX-F3c PG17 concurrent signup + replay + history-preserving down: PASS");
} finally { await Promise.all(clients.map(client => client.end())); }
