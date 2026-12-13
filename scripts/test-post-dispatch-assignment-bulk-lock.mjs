// Synthetic locking proof only; does not call MAJU APIs or production RPCs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import pg from "pg";
const raw = process.env.CX62_ISOLATED_PG17_URL;
assert(raw, "CX62_ISOLATED_PG17_URL is required");
const url = new URL(raw);
assert(["localhost","127.0.0.1","[::1]"].includes(url.hostname), "loopback database only");
assert(/^\/(test|isolated|stage_a)[a-z0-9_-]*$/i.test(url.pathname), "disposable test/isolated/stage_a database name required");
const observer=new pg.Client({connectionString:raw}),a=new pg.Client({connectionString:raw}),b=new pg.Client({connectionString:raw});
const schema="cx62_assignment_lock_fixture";
const c="00000000-0000-4000-8000-000000000001", customer="30000000-0000-4000-8000-000000000001",
 other="30000000-0000-4000-8000-000000000002",order="20000000-0000-4000-8000-000000000001";
let installed=false,passed=0;
const execute=(client,sql,args=[])=>client.query(sql,args);
async function waiting(pid){
 const until=Date.now()+5000;
 while(Date.now()<until){
  const r=await observer.query("select wait_event_type from pg_stat_activity where pid=$1",[pid]);
  if(r.rows[0]?.wait_event_type==="Lock")return;
  await new Promise(resolve=>setTimeout(resolve,20));
 }
 throw new Error("second connection never reached lock wait");
}
async function reset(){
 await observer.query("truncate "+schema+".stops,"+schema+".assignments,"+schema+".confirmations,"+schema+".orders");
 await observer.query("insert into "+schema+".orders(id,company_id,customer_id,delivery_date) values($1,$2,$3,'2026-12-14')",[order,c,customer]);
}
const c2="00000000-0000-4000-8000-000000000002";
const customerB="30000000-0000-4000-8000-000000000003";
async function seedBulk(table){
 await reset();
 await observer.query("insert into "+schema+".orders(id,company_id,customer_id,delivery_date) values ('20000000-0000-4000-8000-000000000002',$1,$2,'2026-12-15')",[c2,other]);
 // Both source scopes have no target order A. Row 1 moves company/date/customer into A.
 if(table==="confirmations")await observer.query("insert into "+schema+"."+table+" values(1,$1,'2026-12-15',$2::jsonb),(2,$3,'2026-12-16',$4::jsonb)",[c2,JSON.stringify([other,customerB]),c,JSON.stringify([other])]);
 else await observer.query("insert into "+schema+"."+table+"(id,company_id,customer_id,route_date) values(1,$1,$2,'2026-12-15'),(2,$3,$2,'2026-12-16')",[c2,other,c]);
 const rows=(await observer.query("select to_jsonb(t) r from "+schema+"."+table+" t order by id")).rows.map(x=>x.r);
 return rows.map((r,i)=>({expected:r,next:{...r,company_id:i===0?c:c2,route_date:i===0?"2026-12-14":"2026-12-17",
  ...(table==="confirmations"?{customer_ids:i===0?[customer,customerB]:[other,customerB]}:{customer_id:i===0?customer:other})}}));
}
try{
 await observer.connect();await a.connect();await b.connect();
 assert.equal(Math.floor(Number((await observer.query("show server_version_num")).rows[0].server_version_num)/10000),17);
 assert.equal((await observer.query("select to_regnamespace($1) existing",[schema])).rows[0].existing,null);
 await observer.query(await readFile(new URL("../tests/sql/post-dispatch-assignment-lock.pg17.fixture.sql",import.meta.url),"utf8"));installed=true;
 await observer.query(await readFile(new URL("../tests/sql/post-dispatch-assignment-bulk-lock.pg17.fixture.sql",import.meta.url),"utf8"));
 const pid=(await b.query("select pg_backend_pid() pid")).rows[0].pid;
 for(const table of ["stops","assignments","confirmations"])for(const first of ["bulk-vs-reversed-bulk","bulk-first","cancel-first"]){
  const changes=await seedBulk(table);
  const before=(await observer.query("select to_jsonb(t) r from "+schema+"."+table+" t order by id")).rows;
  await a.query("begin");await b.query("begin");
  const bulk="select "+schema+".bulk_update($1,$2::jsonb)",reverse="select "+schema+".reverse_order($1)";
  await execute(a,first==="cancel-first"?reverse:bulk,first==="cancel-first"?[order]:[table,JSON.stringify(changes)]);
  const pending=execute(b,first==="bulk-first"?reverse:bulk,first==="bulk-first"?[order]:[table,JSON.stringify([...changes].reverse())])
   .then(()=>({ok:true}),e=>({ok:false,error:e.message}));
  await waiting(pid);await a.query("commit");
  const outcome=await pending;assert.equal(outcome.ok,false);
  assert(outcome.error.includes(first==="bulk-first"?"fixture_assigned_conflict":first==="cancel-first"?"fixture_cancelled_assignment":"fixture_bulk_state_conflict"),outcome.error);
  await b.query("rollback");
  const actual=(await observer.query("select to_jsonb(t) r from "+schema+"."+table+" t order by id")).rows;
  assert.deepEqual(actual,first==="cancel-first"?before:changes.map(x=>({r:x.next})));
  const state=(await observer.query("select status,revision from "+schema+".orders where id=$1",[order])).rows[0];
  assert.deepEqual(state,{status:first==="cancel-first"?"cancelled":"in_delivery",revision:first==="cancel-first"?2:1});
  passed++;console.log("PASS bulk",table,first,"OLD/NEW company-date-customer move");
 }
 console.log("bulk assignment-lock synthetic cases passed:",passed);
}finally{
 await a.query("rollback").catch(()=>{});await b.query("rollback").catch(()=>{});
 if(installed)await observer.query("drop schema "+schema+" cascade");
 await Promise.allSettled([a.end(),b.end(),observer.end()]);
}
