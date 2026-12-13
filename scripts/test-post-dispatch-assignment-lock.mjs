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
function mutation(table,mode){
 if(table==="confirmations")return mode==="INSERT"
  ? ["insert into "+schema+".confirmations values(1,$1,'2026-12-14',$2::jsonb)",[c,JSON.stringify([customer])]]
  : ["update "+schema+".confirmations set customer_ids=$1::jsonb where id=1",[JSON.stringify([customer])]];
 return mode==="INSERT"
  ? ["insert into "+schema+"."+table+"(id,company_id,customer_id,route_date) values(1,$1,$2,'2026-12-14')",[c,customer]]
  : ["update "+schema+"."+table+" set customer_id=$1 where id=1",[customer]];
}
try{
 await observer.connect();await a.connect();await b.connect();
 assert.equal(Math.floor(Number((await observer.query("show server_version_num")).rows[0].server_version_num)/10000),17,"PostgreSQL 17 required");
 assert.equal((await observer.query("select to_regnamespace($1) existing",[schema])).rows[0].existing,null,"fixture schema must not exist");
 await observer.query(await readFile(new URL("../tests/sql/post-dispatch-assignment-lock.pg17.fixture.sql",import.meta.url),"utf8"));installed=true;
 const pid=(await b.query("select pg_backend_pid() pid")).rows[0].pid;
 for(const table of ["stops","assignments","confirmations"])for(const mode of ["INSERT","UPDATE"])for(const first of ["cancel","assign"]){
  await reset();
  if(mode==="UPDATE"){
   if(table==="confirmations")await observer.query("insert into "+schema+".confirmations values(1,$1,'2026-12-14',$2::jsonb)",[c,JSON.stringify([other])]);
   else await observer.query("insert into "+schema+"."+table+"(id,company_id,customer_id,route_date) values(1,$1,$2,'2026-12-14')",[c,other]);
  }
  const [sql,args]=mutation(table,mode);
  await a.query("begin");await b.query("begin");
  const reverse="select "+schema+".reverse_order($1)";
  await execute(a,first==="cancel"?reverse:sql,first==="cancel"?[order]:args);
  // Catch immediately so a blocked query rejection never becomes an unhandled rejection.
  const pending=execute(b,first==="cancel"?sql:reverse,first==="cancel"?args:[order]).then(()=>({ok:true}),e=>({ok:false,error:e.message}));
  await waiting(pid);await a.query("commit");
  const outcome=await pending;
  assert.equal(outcome.ok,false);
  assert(outcome.error.includes(first==="cancel"?"fixture_cancelled_assignment":"fixture_assigned_conflict"));
  await b.query("rollback");
  const state=(await observer.query("select status,revision from "+schema+".orders where id=$1",[order])).rows[0];
  assert.equal(state.status,first==="cancel"?"cancelled":"in_delivery");
  assert.equal(state.revision,first==="cancel"?2:1);
  const present=table==="confirmations"
   ? await observer.query("select count(*)::int n from "+schema+"."+table+" where customer_ids ? $1",[customer])
   : await observer.query("select count(*)::int n from "+schema+"."+table+" where customer_id=$1",[customer]);
  assert.equal(present.rows[0].n,first==="cancel"?0:1);
  passed++;console.log("PASS",table,mode,first+"-first");
 }
 console.log("assignment-lock synthetic cases passed:",passed);
}finally{
 await a.query("rollback").catch(()=>{});await b.query("rollback").catch(()=>{});
 if(installed)await observer.query("drop schema "+schema+" cascade");
 await Promise.allSettled([a.end(),b.end(),observer.end()]);
}
