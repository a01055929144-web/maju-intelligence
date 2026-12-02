import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pg from "pg";

const database = process.env.PGDATABASE || "";
if (!database.endsWith("_test")) throw new Error("cc29_13b_requires_disposable_test_database");

const root = new URL("../../", import.meta.url);
const up = await readFile(new URL("docs/sql-drafts/2026-12-02-CC29-13b-geofence-radius.sql", root), "utf8");
const down = await readFile(new URL("docs/sql-drafts/2026-12-02-CC29-13b-geofence-radius.down.sql", root), "utf8");
const clients = [new pg.Client(), new pg.Client(), new pg.Client()];
await Promise.all(clients.map((client) => client.connect()));
const [setup, writer, rollback] = clients;

try {
  const version = Number((await setup.query("show server_version_num")).rows[0].server_version_num);
  assert.equal(Math.floor(version / 10000), 17);
  assert.equal((await setup.query("select to_regclass('public.companies') as relation")).rows[0].relation, null);
  await setup.query("create table public.companies(id uuid primary key, name text not null); insert into public.companies values('00000000-0000-4000-8000-000000000001','synthetic company')");

  await setup.query(up);
  assert.equal((await setup.query("select field_geofence_radius_m from public.companies")).rows[0].field_geofence_radius_m, 500);
  await setup.query("update public.companies set field_geofence_radius_m=300; update public.companies set field_geofence_radius_m=1000");
  await assert.rejects(setup.query("update public.companies set field_geofence_radius_m=700"), /companies_field_geofence_radius_m_check/);
  await setup.query("update public.companies set field_geofence_radius_m=300");
  await assert.rejects(setup.query(down), /cc29_13b_geofence_radius_in_use/);
  await setup.query("rollback");
  assert.equal((await setup.query("select field_geofence_radius_m from public.companies")).rows[0].field_geofence_radius_m, 300);

  await setup.query("update public.companies set field_geofence_radius_m=500");
  await writer.query("begin; update public.companies set field_geofence_radius_m=300");
  const contestedDown = rollback.query(down).then(
    () => ({ ok: true }),
    (error) => ({ error, ok: false }),
  );
  let waitingLock = false;
  for (let attempt = 0; attempt < 40 && !waitingLock; attempt += 1) {
    const locks = await setup.query("select granted from pg_locks where pid=$1 and relation='public.companies'::regclass and mode='ShareRowExclusiveLock'", [rollback.processID]);
    waitingLock = locks.rows.some((row) => row.granted === false);
    if (!waitingLock) await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.equal(waitingLock, true, "down must hold an ungranted relation lock behind the active settings writer");
  await writer.query("commit");
  const result = await contestedDown;
  assert.equal(result.ok, false);
  assert.match(String(result.error), /cc29_13b_geofence_radius_in_use/);
  await rollback.query("rollback");
  assert.equal((await setup.query("select field_geofence_radius_m from public.companies")).rows[0].field_geofence_radius_m, 300);

  await setup.query("update public.companies set field_geofence_radius_m=500");
  await setup.query(down);
  assert.equal((await setup.query("select column_name from information_schema.columns where table_schema='public' and table_name='companies' and column_name='field_geofence_radius_m'")).rowCount, 0);

  await setup.query("alter table public.companies add column field_geofence_radius_m text not null default '500'");
  await assert.rejects(setup.query(up), /cc29_13b_existing_radius_contract_mismatch/);
  await setup.query("rollback");
  assert.equal((await setup.query("select data_type from information_schema.columns where table_schema='public' and table_name='companies' and column_name='field_geofence_radius_m'")).rows[0].data_type, "text");
  await setup.query("alter table public.companies drop column field_geofence_radius_m; alter table public.companies add column field_geofence_radius_m integer not null default 1500");
  await assert.rejects(setup.query(up), /cc29_13b_existing_radius_contract_mismatch/);
  await setup.query("rollback");
  assert.equal((await setup.query("select column_default from information_schema.columns where table_schema='public' and table_name='companies' and column_name='field_geofence_radius_m'")).rows[0].column_default, "1500");
} finally {
  await Promise.all(clients.map((client) => client.end()));
}
