import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const pg = createRequire(import.meta.url)("pg");

// Run only against a disposable, loopback PostgreSQL 17 database.
if (process.env.PGHOST !== "127.0.0.1" || process.env.PGDATABASE !== "cc29_16_down_test")
  throw new Error("Disposable loopback CC29-16 database required");

const path = "docs/sql-drafts/";
const read = (name) => readFileSync(`${path}${name}`, "utf8");
const fixture = read("2026-12-02-CC29-16-field-contact.pg17.test.sql");
const schema = fixture.slice(0, fixture.indexOf("\\ir 2026-11-24-CX-135-field-records.sql"))
  .replace(/^\\set[^\n]*\n/, "");
const down = read("2026-12-02-CC29-16-field-contact.down.sql");
const connect = async () => {
  const client = new pg.Client();
  await client.connect();
  return client;
};
const writer = await connect();
const rollback = await connect();

try {
  assert.equal(Number((await writer.query("select current_setting('server_version_num')::integer / 10000 as major")).rows[0].major), 17);
  await writer.query(schema);
  await writer.query(read("2026-11-24-CX-135-field-records.sql"));
  await writer.query(read("2026-12-02-CC29-16-field-contact.sql"));

  await writer.query("begin");
  await writer.query(`insert into public.lead_contact_field_sources(company_id,lead_id,field_name,source_type,source_reference,captured_phone,recorded_by)
    values ('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000d1','phone','manual','field_record:synthetic','01012345678','00000000-0000-0000-0000-0000000000a1')`);
  const attempt = rollback.query(down).then(() => null, (error) => error);
  let blocked = false;
  for (let i = 0; i < 80; i += 1) {
    const state = await writer.query("select wait_event_type from pg_stat_activity where pid = $1", [rollback.processID]);
    if (state.rows[0]?.wait_event_type === "Lock") { blocked = true; break; }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  assert(blocked, "down must wait for the in-flight writer");
  await writer.query("commit");
  const error = await attempt;
  assert.match(error?.message ?? "", /field_contact_down_has_data/);
  await rollback.query("rollback");
  assert.equal((await writer.query("select captured_phone from public.lead_contact_field_sources")).rows[0].captured_phone, "01012345678");
  assert.equal((await writer.query("select to_regprocedure('public.create_field_contact_v1(uuid,uuid,uuid,text,uuid,text,timestamptz,numeric,numeric,numeric,text,text,text,text[],timestamptz,jsonb)') is not null as present")).rows[0].present, true);

  await writer.query("delete from public.lead_contact_field_sources");
  await rollback.query(down);
  assert.equal((await writer.query("select to_regprocedure('public.create_field_contact_v1(uuid,uuid,uuid,text,uuid,text,timestamptz,numeric,numeric,numeric,text,text,text,text[],timestamptz,jsonb)') is null as absent")).rows[0].absent, true);
  assert.equal((await writer.query("select count(*)::integer as n from information_schema.columns where table_name='lead_contact_field_sources' and column_name='captured_phone'")).rows[0].n, 0);
  assert.equal((await writer.query("select is_nullable from information_schema.columns where table_name='field_records' and column_name='latitude'")).rows[0].is_nullable, "NO");
  console.log("cc29_16_pg17_writer_down_preservation_live_guard_empty_down_pass");
} finally {
  await rollback.end();
  await writer.end();
}
