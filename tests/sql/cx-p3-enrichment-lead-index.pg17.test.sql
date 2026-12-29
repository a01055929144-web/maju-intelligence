\set ON_ERROR_STOP on

do $$
begin
  if current_database() <> 'cx_p3_enrichment_test'
    or current_setting('server_version_num')::int / 10000 <> 17 then
    raise exception 'disposable_cx_p3_pg17_database_required';
  end if;
end
$$;

-- Reuse the existing cadence, filter and privilege fixture, then restore the live definition.
-- Run from docs/sql-drafts because the existing fixture uses relative \i commands.
\ir ../../docs/sql-drafts/20261114-CC-46-enrichment-targets.pg17.test.sql
\ir ../../docs/sql-drafts/20261114-CC-46-enrichment-targets.sql

-- Match the relevant existing production indexes before measuring the candidate.
create index business_permit_leads_company_status_idx
  on public.business_permit_leads (company_id, status);
create index lead_enrichment_events_company_lead_attempted_idx
  on public.lead_enrichment_events (company_id, lead_id, attempted_at desc);

create temporary table synthetic_leads as
select n, ('30000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid as id,
  case when n <= 26000 then '00000000-0000-4000-8000-000000000001'::uuid
       else '00000000-0000-4000-8000-000000000002'::uuid end as company_id
from generate_series(1, 30741) as n;

insert into public.business_permit_leads
  (id, company_id, status, phone, address, kakao_place_url, industry_primary, permit_status,
   open_date, permit_date, created_at)
select id, company_id,
  case when n % 31 = 0 then '제외' when n % 33 = 0 then '폐업' else '신규' end,
  case when n % 17 = 0 then null else 'fixture-phone' end,
  case when n % 71 = 0 then null else repeat('x', 1400) end,
  case when n % (case when n <= 26000 then 11 else 2 end) = 0 then null else 'fixture-place' end,
  case when n % 67 = 0 then '기타' else '한식' end,
  case when n % 73 = 0 then '취소' else null end,
  case when n % 5 > 1 then (now() at time zone 'Asia/Seoul')::date - n % 360 end,
  case when n % 5 = 1 then (now() at time zone 'Asia/Seoul')::date - n % 360 end,
  now() - (n % 360) * interval '1 day' - n * interval '1 millisecond'
from synthetic_leads;

insert into public.lead_enrichment_events (company_id, lead_id, source, attempted_at, metadata)
select lead.company_id, lead.id,
  case when event.n % 4 = 0 then 'manual' else 'cron' end,
  now() - (8 + event.n % 150) * interval '1 day',
  jsonb_build_object(
    'event_type', case when event.n % 5 = 0 then 'fixture_other' else 'external_info_enrichment' end,
    'result_code', case when event.n % 9 = 0 then 'error' else 'complete' end
  )
from generate_series(1, 7251) as event(n)
join synthetic_leads lead on lead.n = 1 + ((event.n * 37) % 30741);

-- An event attributed to the other tenant must never count toward this lead's retry limit.
insert into public.business_permit_leads (id, company_id, open_date, created_at)
values ('30000000-0000-4000-8000-000000090001', '00000000-0000-4000-8000-000000000001',
        (now() at time zone 'Asia/Seoul')::date - 179, now() - interval '400 days');
insert into public.lead_enrichment_events (company_id, lead_id, source, attempted_at, metadata)
select '00000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000090001',
  'cron', now() - attempt * interval '1 day', '{"event_type":"external_info_enrichment"}'
from generate_series(0, 5) as attempt;

analyze public.business_permit_leads;
analyze public.lead_enrichment_events;

create temporary table expected_due as
select tenant.company_id, limits.max_rows,
  array(select lead_id from public.list_leads_due_for_enrichment(tenant.company_id, limits.max_rows)) as ids
from (values ('00000000-0000-4000-8000-000000000001'::uuid),
             ('00000000-0000-4000-8000-000000000002'::uuid)) as tenant(company_id)
cross join (values (1), (30), (500)) as limits(max_rows);

select count(*) as fixture_leads, pg_relation_size('public.business_permit_leads') as lead_heap_bytes
from public.business_permit_leads;
select count(*) as fixture_events, pg_relation_size('public.lead_enrichment_events') as event_heap_bytes
from public.lead_enrichment_events;

-- The function has SET search_path, so EXPLAIN of its call alone hides the inner plan.
-- Explain its exact installed body with fixed synthetic arguments. Compare buffers
-- as well as timing because building the index can warm the heap cache.
\echo CX-P3 baseline inner plans
select 'explain (analyze, buffers, timing off) ' ||
  replace(replace(p.prosrc, 'p_company_id', quote_literal(f.company_id::text) || '::uuid'), 'p_limit', '30')
from pg_proc p cross join
  (select company_id from expected_due where max_rows = 30 order by company_id) f
where p.oid = 'public.list_leads_due_for_enrichment(uuid,integer)'::regprocedure
\gexec

\ir ../../docs/sql-drafts/20261221-cx-p3-enrichment-lead-index.sql
analyze public.business_permit_leads;

\echo CX-P3 candidate inner plans
select 'explain (analyze, buffers, timing off) ' ||
  replace(replace(p.prosrc, 'p_company_id', quote_literal(f.company_id::text) || '::uuid'), 'p_limit', '30')
from pg_proc p cross join
  (select company_id from expected_due where max_rows = 30 order by company_id) f
where p.oid = 'public.list_leads_due_for_enrichment(uuid,integer)'::regprocedure
\gexec
select pg_relation_size('public.business_permit_leads_company_enrichment_date_idx') as candidate_bytes;

do $$
begin
  if exists (
    select 1 from expected_due e
    where cardinality(e.ids) <> e.max_rows
      or e.ids is distinct from array(
          select lead_id from public.list_leads_due_for_enrichment(e.company_id, e.max_rows))
  ) then raise exception 'candidate_changed_ordered_results'; end if;

  if exists (
    select 1 from expected_due e cross join lateral unnest(e.ids) as picked(id)
    join public.business_permit_leads lead on lead.id = picked.id
    where lead.company_id <> e.company_id
  ) then raise exception 'candidate_crossed_tenant_scope'; end if;

  if not exists (
    select 1 from expected_due
    where company_id = '00000000-0000-4000-8000-000000000001' and max_rows = 1
      and '30000000-0000-4000-8000-000000090001'::uuid = any(ids)
  ) then raise exception 'other_company_retry_history_counted'; end if;
end
$$;

-- Dispatch both readers before collecting either result. Keep both read-only
-- transactions open to assert overlapping table locks, then compare both batches.
-- The selection RPC has no claiming behavior. Identical selections are expected.
create extension dblink;
grant select on public.business_permit_leads, public.lead_enrichment_events to service_role;
\getenv fixture_password PGPASSWORD
create temporary table reader_sessions (connection text, pid integer);
select dblink_connect(reader, format('host=127.0.0.1 port=%s dbname=%s user=%s password=%s',
  current_setting('port'), current_database(), current_user, :'fixture_password'))
from unnest(array['p3_reader_a', 'p3_reader_b']) as reader;
insert into reader_sessions
select reader, db.pid from unnest(array['p3_reader_a', 'p3_reader_b']) as reader
cross join lateral dblink(reader, 'select pg_backend_pid()') as db(pid integer);
select dblink_exec(connection, 'begin read only') from reader_sessions;
select dblink_exec(connection, 'set local role service_role') from reader_sessions;
select dblink_send_query(connection,
  $$select array(select lead_id from public.list_leads_due_for_enrichment('00000000-0000-4000-8000-000000000001', 30))$$)
from reader_sessions;

create temporary table concurrent_results as
select s.connection, outcome.ids from reader_sessions s
cross join lateral dblink_get_result(s.connection) as outcome(ids uuid[]);
-- Drain completed async results before issuing the next command on those connections.
select count(*) from reader_sessions s
cross join lateral dblink_get_result(s.connection) as outcome(ids uuid[]);

do $$
begin
  if (select count(*) from concurrent_results) <> 2 or exists (
    select 1 from concurrent_results r
    where r.ids is distinct from (
      select ids from expected_due where company_id = '00000000-0000-4000-8000-000000000001' and max_rows = 30)
  ) then raise exception 'concurrent_candidate_results_changed'; end if;
  if (
    select count(distinct locks.pid)
    from pg_locks locks join reader_sessions s on s.pid = locks.pid
    where locks.relation = 'public.business_permit_leads'::regclass
      and locks.mode = 'AccessShareLock' and locks.granted
  ) <> 2 then raise exception 'concurrent_read_locks_not_observed'; end if;
end
$$;
select dblink_exec(connection, 'commit') from reader_sessions;
select dblink_disconnect(connection) from reader_sessions;

\ir ../../docs/sql-drafts/20261221-cx-p3-enrichment-lead-index.down.sql
do $$
begin
  if to_regclass('public.business_permit_leads_company_enrichment_date_idx') is not null
    or to_regclass('public.lead_enrichment_events_company_lead_attempted_idx') is null then
    raise exception 'down_removed_wrong_index';
  end if;
end
$$;
select 'CX-P3 PG17 candidate/results/concurrent readers/down ok' as result;
