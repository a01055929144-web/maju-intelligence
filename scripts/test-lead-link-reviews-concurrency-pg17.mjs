import pg from "pg";

const config = {
  host: process.env.PGHOST || "127.0.0.1",
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || "postgres",
  password: process.env.PGPASSWORD || undefined,
  database: process.env.PGDATABASE || "cx_l2_lead_link_reviews_test",
};
const setup = new pg.Client(config);
await setup.connect();
await setup.query(`
  insert into normalized_customers(id,company_id,customer_name) values
    ('10000000-0000-4000-8000-000000000006','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','동시요청매장');
  insert into business_permit_leads(id,company_id,business_name,status) values
    ('40000000-0000-4000-8000-000000000007','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','동시요청후보1','상담'),
    ('40000000-0000-4000-8000-000000000008','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','동시요청후보2','상담');
  insert into lead_actions(company_id,lead_id,action_type,result,memo,actor_name,created_at) values
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000007','customer_link_review','확인 필요','거래처 연결 확인 필요 · 거래처: 동시요청매장 · 후보: x','시스템','2026-12-27 05:00+00'),
    ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000008','customer_link_review','확인 필요','거래처 연결 확인 필요 · 거래처: 동시요청매장 · 후보: x','시스템','2026-12-27 05:00+00');
`);

const clients = [new pg.Client(config), new pg.Client(config)];
await Promise.all(clients.map((client) => client.connect()));
const sql = `select * from resolve_lead_link_review_v1(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '40000000-0000-4000-8000-000000000007',
  '10000000-0000-4000-8000-000000000006',null,'동시요청자')`;
const outcomes = await Promise.allSettled(clients.map((client) => client.query(sql)));
const successCount = outcomes.filter((result) => result.status === "fulfilled").length;
const failureCount = outcomes.filter((result) => result.status === "rejected" && String(result.reason).includes("lead_link_review_not_found")).length;
if (successCount !== 1 || failureCount !== 1) throw new Error(`concurrency result mismatch: success=${successCount}, rejected=${failureCount}`);
const evidence = await setup.query(`select
  (select count(*)::int from admin_audit_logs where action='lead_link_review_resolved' and target_id='40000000-0000-4000-8000-000000000007') audits,
  (select count(*)::int from lead_actions where action_type='customer_link_review' and lead_id in ('40000000-0000-4000-8000-000000000007','40000000-0000-4000-8000-000000000008') and voided_at is null) unresolved`);
if (evidence.rows[0].audits !== 1 || evidence.rows[0].unresolved !== 0) throw new Error(`idempotency evidence mismatch: ${JSON.stringify(evidence.rows[0])}`);
await Promise.all(clients.map((client) => client.end()));
await setup.end();
console.log("CX-L2 lead link reviews concurrency PASS (3 checks: one winner, one rejection, one audit)");
