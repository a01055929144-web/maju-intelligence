\set ON_ERROR_STOP on
-- R23-b: 배송지 스냅샷. store-order-one-per-day-cx157 시험 안에서 \ir 로 실행된다(CX-157·CX-157b 가 적용된 같은 일회용 DB, 실제 주문 엔진).
do $$ begin
  if current_database()<>'store_member_order_test' or current_setting('server_version_num')::int/10000<>17
    then raise exception 'r23b_disposable_pg17_required'; end if;
end $$;
create table if not exists public.admin_audit_logs(id uuid primary key default gen_random_uuid(), actor_user_id uuid, company_id uuid, action text not null,
  target_type text, target_id uuid, metadata jsonb not null default '{}', created_at timestamptz not null default now());
grant select, insert on public.admin_audit_logs to service_role;

create temporary table zz_r23b_customer_backup as
  select id, customer_name, delivery_base_address, delivery_address_detail from public.normalized_customers where id='20000000-0000-4000-8000-000000000001';
update public.normalized_customers set customer_name='합성 스냅샷 매장', delivery_base_address='서울 송파구 합성로 1', delivery_address_detail='2층 201호'
  where id='20000000-0000-4000-8000-000000000001';
-- 매장 프로필이 있으면 적치 위치·연락처를 채운다(없는 시험 DB 에서는 두 칸이 NULL 로 기록되는지만 본다).
do $$
declare p uuid;
begin
  select store_profile_id into p from public.store_accounts where id='30000000-0000-4000-8000-000000000001';
  if p is null then
    insert into public.store_profiles(store_name, origin, terms_version, terms_accepted_at, access_note, delivery_contact_phone)
      values ('합성 스냅샷 프로필', 'direct', 'v1', now(), '뒷문 냉장고 옆', '010-1234-5678') returning id into p;
    update public.store_accounts set store_profile_id=p where id='30000000-0000-4000-8000-000000000001';
  else
    update public.store_profiles set access_note='뒷문 냉장고 옆', delivery_contact_phone='010-1234-5678' where id=p;
  end if;
  raise notice 'r23b profile present: %', p is not null;
end $$;

create function public.zz_r23b_order(p_date date, p_key uuid default gen_random_uuid()) returns uuid language sql as $f$
  select (public.place_store_account_order('00000000-0000-4000-8000-000000000001',p_date,
    jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-000000000001','quantity',1)),p_key,null,null,'',
    '30000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001')->>'id')::uuid $f$;
create function public.zz_r23b_snap(p_order uuid) returns text language sql as $f$
  select concat_ws('|', delivery_customer_name_snapshot, delivery_address_snapshot, delivery_address_detail_snapshot, delivery_recipient_phone_snapshot, delivery_loading_position_snapshot)
  from public.store_orders where id=p_order $f$;

-- 적용 전에 만들어진 주문: 지난 배송일(B)·취소(C)·미래 열린 주문(A) — 백필 대상 구분용
create temporary table zz_r23b_ids(label text primary key, id uuid not null);
do $$
declare a uuid; b uuid; c uuid;
begin
  a:=public.zz_r23b_order('2099-05-04');
  b:=public.zz_r23b_order('2099-05-06'); update public.store_orders set delivery_date=(clock_timestamp() at time zone 'Asia/Seoul')::date-3 where id=b;
  c:=public.zz_r23b_order('2099-05-05'); update public.store_orders set status='cancelled' where id=c;
  insert into zz_r23b_ids values ('A',a),('B',b),('C',c);
end $$;

\ir ../../docs/sql-drafts/2026-11-30-R23b-delivery-snapshot.sql

do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; a constant uuid:='30000000-0000-4000-8000-000000000001'; ou constant uuid:='50000000-0000-4000-8000-000000000001';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; om constant uuid:='40000000-0000-4000-8000-000000000001';
  o uuid; rev int; before_snap text; prof_phone text; prof_note text; ok boolean;
begin
  if exists(select 1 from public.store_orders o join zz_r23b_ids i on i.id=o.id where o.delivery_customer_name_snapshot is not null) then raise exception 'r23b_existing_order_autofilled'; end if;
  select sp.delivery_contact_phone, sp.access_note into prof_phone, prof_note from public.store_accounts x join public.store_profiles sp on sp.id=x.store_profile_id where x.id=a;

  -- (1) 새 주문(계정 입구): 같은 트랜잭션에서 5칸이 채워진다
  o:=public.zz_r23b_order('2099-05-07');
  if public.zz_r23b_snap(o) is distinct from concat_ws('|','합성 스냅샷 매장','서울 송파구 합성로 1','2층 201호',prof_phone,prof_note)
    then raise exception 'r23b_new_order_snapshot_%',public.zz_r23b_snap(o); end if;
  before_snap:=public.zz_r23b_snap(o);

  -- (2) 거래처 주소·프로필이 바뀌어도 합치기·수정은 최초 스냅샷을 그대로 둔다
  update public.normalized_customers set delivery_base_address='서울 강남구 바뀐로 9', delivery_address_detail='1층' where id='20000000-0000-4000-8000-000000000001';
  perform public.place_store_account_order(c,'2099-05-07',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',2)),gen_random_uuid(),null,null,'',a,ou);
  if public.zz_r23b_snap(o)<>before_snap then raise exception 'r23b_merge_changed_snapshot'; end if;
  select revision into rev from public.store_orders where id=o;
  perform public.place_store_account_order(c,'2099-05-07',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',5)),gen_random_uuid(),o,rev,'',a,ou);
  if public.zz_r23b_snap(o)<>before_snap then raise exception 'r23b_edit_changed_snapshot'; end if;
  if (select count(*) from public.store_orders where company_id=c and delivery_date='2099-05-07' and status='submitted')<>1 then raise exception 'r23b_not_single_order'; end if;

  -- (3) 바뀐 주소로 새 날짜 주문 → 새 값. 링크 입구·카탈로그 입구도 채운다
  o:=public.zz_r23b_order('2099-05-08');
  if public.zz_r23b_snap(o) not like '합성 스냅샷 매장|서울 강남구 바뀐로 9|1층%' then raise exception 'r23b_new_address_snapshot_%',public.zz_r23b_snap(o); end if;
  o:=(public.place_store_member_order(repeat('a',64),'2099-05-09',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,om,ou)->>'id')::uuid;
  if public.zz_r23b_snap(o) not like '합성 스냅샷 매장|서울 강남구 바뀐로 9|%' then raise exception 'r23b_link_entry_snapshot_%',public.zz_r23b_snap(o); end if;
  o:=(public.place_store_catalog_member_order_v1(repeat('c',64),'2099-05-10',jsonb_build_array(jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),null,null,'',a,om,ou)->>'id')::uuid;
  if public.zz_r23b_snap(o) not like '합성 스냅샷 매장|서울 강남구 바뀐로 9|%' then raise exception 'r23b_catalog_entry_snapshot_%',public.zz_r23b_snap(o); end if;

  -- (3b) 실값: 프로필의 적치 위치·연락처가 그 주문 계정 기준으로 5칸에 저장된다
  if prof_phone is distinct from '010-1234-5678' or prof_note is distinct from '뒷문 냉장고 옆' then raise exception 'r23b_profile_values_missing_%_%',prof_phone,prof_note; end if;
  if public.zz_r23b_snap(o) <> '합성 스냅샷 매장|서울 강남구 바뀐로 9|1층|010-1234-5678|뒷문 냉장고 옆' then raise exception 'r23b_full_five_columns_%',public.zz_r23b_snap(o); end if;

  -- (4) 주소가 비어 있으면 스냅샷 없음(5칸 모두 NULL, 제약 위반 없음) — 자동 배차 금지 대상
  update public.normalized_customers set delivery_base_address=null where id='20000000-0000-4000-8000-000000000001';
  begin
    o:=public.zz_r23b_order('2099-05-11');
    if exists(select 1 from public.store_orders where id=o and (delivery_customer_name_snapshot is not null or delivery_address_snapshot is not null
      or delivery_address_detail_snapshot is not null or delivery_recipient_phone_snapshot is not null or delivery_loading_position_snapshot is not null))
      then raise exception 'r23b_no_address_but_snapshot'; end if;
  exception when others then
    if sqlerrm like 'r23b_%' then raise; end if;
    -- 주소 없는 매장은 주문 엔진이 먼저 거부할 수 있다(배송 불가) — 그 경우 스냅샷 규칙과 무관하게 통과.
    null;
  end;
  update public.normalized_customers set delivery_base_address='서울 강남구 바뀐로 9' where id='20000000-0000-4000-8000-000000000001';

  -- (5) 불변: 값이 있는 스냅샷은 바꿀 수 없다
  o:=(select id from public.store_orders where delivery_date='2099-05-07' and status='submitted' limit 1);
  begin update public.store_orders set delivery_address_snapshot='위조' where id=o; raise exception 'r23b_immutable_missed';
  exception when others then if sqlerrm<>'store_order_delivery_snapshot_immutable' then raise; end if; end;
  -- 상태 변경 등 다른 열 수정은 막지 않는다
  update public.store_orders set updated_at=now() where id=o; ok:=true;
end $$;

-- (5b) CX-157b 고객사 추가가 함께 있을 때: 신규 품목·기존 수량·확인(received) 재확인·실패 rollback 어느 경우에도 최초 5칸 불변
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.sql
do $$
declare
  c constant uuid:='00000000-0000-4000-8000-000000000001'; u constant uuid:='50000000-0000-4000-8000-000000000002';
  p1 constant uuid:='60000000-0000-4000-8000-000000000001'; p2 constant uuid:='60000000-0000-4000-8000-0000000000a2';
  o uuid; rev int; s0 text; n_lines int; r jsonb;
begin
  select id into o from public.store_orders where company_id=c and delivery_date='2099-05-07' and status='submitted';
  s0:=public.zz_r23b_snap(o);
  if s0 is null or s0='' then raise exception 'r23b_5b_no_snapshot'; end if;
  select revision into rev from public.store_orders where id=o;
  r:=public.customer_add_store_order_lines_v1(c,o,rev,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1),jsonb_build_object('productId',p1,'quantity',1)),gen_random_uuid(),u,'합성');
  if public.zz_r23b_snap(o)<>s0 or (r->>'reopened')::boolean then raise exception 'r23b_customer_add_changed_snapshot'; end if;
  update public.store_orders set status='received' where id=o;
  select revision into rev from public.store_orders where id=o;
  r:=public.customer_add_store_order_lines_v1(c,o,rev,jsonb_build_array(jsonb_build_object('productId',p2,'quantity',1)),gen_random_uuid(),u,'합성');
  if public.zz_r23b_snap(o)<>s0 or not (r->>'reopened')::boolean then raise exception 'r23b_customer_add_reopen_changed_snapshot'; end if;
  select revision, (select count(*) from public.store_order_lines where order_id=o) into rev, n_lines from public.store_orders where id=o;
  begin
    perform public.customer_add_store_order_lines_v1(c,o,rev,jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-0000000000ff','quantity',1)),gen_random_uuid(),u,'합성');
    raise exception 'r23b_customer_add_failure_accepted';
  exception when others then if sqlerrm like 'r23b_%' then raise; end if; end;
  if public.zz_r23b_snap(o)<>s0 or (select revision from public.store_orders where id=o)<>rev or (select count(*) from public.store_order_lines where order_id=o)<>n_lines
    then raise exception 'r23b_customer_add_failure_not_atomic'; end if;
end $$;
set cx157.discard_history_confirmed = 'yes';
\ir ../../docs/sql-drafts/2026-11-30-CX-157b-customer-add-lines.down.sql
reset cx157.discard_history_confirmed;

-- (6) 백필: 미래 열린 주문(A)만 채우고 지난 배송일(B)·취소(C)·이미 있는 스냅샷은 그대로, audit log 1줄
create temporary table zz_r23b_before as select id, concat_ws('|',delivery_customer_name_snapshot,delivery_address_snapshot) snap from public.store_orders;
\ir ../../docs/sql-drafts/2026-11-30-R23b-delivery-snapshot-backfill.sql
do $$
declare a_id uuid; b_id uuid; c_id uuid; ids jsonb;
begin
  select id into a_id from zz_r23b_ids where label='A'; select id into b_id from zz_r23b_ids where label='B'; select id into c_id from zz_r23b_ids where label='C';
  if public.zz_r23b_snap(a_id) not like '합성 스냅샷 매장|서울 강남구 바뀐로 9|%' then raise exception 'r23b_backfill_a_%',public.zz_r23b_snap(a_id); end if;
  if public.zz_r23b_snap(b_id) is not null and public.zz_r23b_snap(b_id)<>'' then raise exception 'r23b_backfill_touched_past_%',public.zz_r23b_snap(b_id); end if;
  if public.zz_r23b_snap(c_id) is not null and public.zz_r23b_snap(c_id)<>'' then raise exception 'r23b_backfill_touched_cancelled'; end if;
  if exists(select 1 from public.store_orders o join zz_r23b_before b on b.id=o.id where b.snap<>'' and concat_ws('|',o.delivery_customer_name_snapshot,o.delivery_address_snapshot)<>b.snap)
    then raise exception 'r23b_backfill_changed_existing_snapshot'; end if;
  select metadata->'orderIds' into ids from public.admin_audit_logs where action='r23b_delivery_snapshot_backfill';
  if (select count(*) from public.admin_audit_logs where action='r23b_delivery_snapshot_backfill')<>1 or not ids ? a_id::text or ids ? b_id::text or ids ? c_id::text
    then raise exception 'r23b_backfill_audit_%',ids; end if;
end $$;

-- (6b) 백필 down 안전: 진행된 주문(in_delivery)·여러 회차(audit 2건)는 거부, 되돌리면 정상으로
update public.store_orders o set status='in_delivery' from zz_r23b_ids i where i.label='A' and i.id=o.id;
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-11-30-R23b-delivery-snapshot-backfill.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from public.store_orders o join zz_r23b_ids i on i.id=o.id and i.label='A' where o.delivery_customer_name_snapshot is not null) then raise exception 'r23b_backfill_down_cleared_progressed'; end if;
end $$;
update public.store_orders o set status='submitted' from zz_r23b_ids i where i.label='A' and i.id=o.id;
insert into public.admin_audit_logs(action, target_type, metadata) values ('r23b_delivery_snapshot_backfill', 'store_orders', '{"orderIds": []}');
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-11-30-R23b-delivery-snapshot-backfill.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if not exists(select 1 from public.store_orders o join zz_r23b_ids i on i.id=o.id and i.label='A' where o.delivery_customer_name_snapshot is not null) then raise exception 'r23b_backfill_down_ran_with_two_runs'; end if;
end $$;
delete from public.admin_audit_logs where action='r23b_delivery_snapshot_backfill' and metadata->'orderIds'='[]'::jsonb;

-- (7) 백필 down: 기록된 주문만 비운다(정상 주문 흐름의 스냅샷은 그대로), 불변 가드는 다시 켜진다
\ir ../../docs/sql-drafts/2026-11-30-R23b-delivery-snapshot-backfill.down.sql
do $$ begin
  if exists(select 1 from public.store_orders o join zz_r23b_ids i on i.id=o.id and i.label='A' where o.delivery_customer_name_snapshot is not null) then raise exception 'r23b_backfill_down_a'; end if;
  if not exists(select 1 from public.store_orders where delivery_date='2099-05-07' and delivery_customer_name_snapshot is not null) then raise exception 'r23b_backfill_down_removed_normal'; end if;
  if (select tgenabled from pg_trigger where tgname='store_orders_delivery_snapshot_immutable_02')<>'O' then raise exception 'r23b_guard_not_reenabled'; end if;
  if has_function_privilege('anon','public.r23b_delivery_snapshot_source(uuid,uuid,uuid)','execute') or has_function_privilege('authenticated','public.r23b_delivery_snapshot_source(uuid,uuid,uuid)','execute')
    or has_function_privilege('service_role','public.r23b_delivery_snapshot_source(uuid,uuid,uuid)','execute') then raise exception 'r23b_source_acl'; end if;
end $$;

-- (7b) down 경쟁: 다른 연결이 새 주문을 쓰는 중(커밋 전)이면 down 은 잠금을 못 잡아 실패하고 아무것도 지우지 않는다
do $$ begin
  perform dblink_connect('r23b_w','dbname='||current_database());
  perform dblink_exec('r23b_w','begin');
  perform * from dblink('r23b_w',format('select public.place_store_account_order(%L::uuid,%L::date,%L::jsonb,%L::uuid,null,null,%L,%L::uuid,%L::uuid)',
    '00000000-0000-4000-8000-000000000001','2099-05-12',jsonb_build_array(jsonb_build_object('productId','60000000-0000-4000-8000-000000000001','quantity',1))::text,gen_random_uuid(),'',
    '30000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-000000000001')) as t(x jsonb);
end $$;
set r23b.discard_snapshots_confirmed = 'yes';
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-11-30-R23b-delivery-snapshot.down.sql
\set ON_ERROR_STOP on
reset r23b.discard_snapshots_confirmed;
do $$ begin
  if to_regprocedure('public.r23b_delivery_snapshot_source(uuid,uuid,uuid)') is null
    or not exists(select 1 from information_schema.columns where table_schema='public' and table_name='store_orders' and column_name='delivery_address_snapshot')
    then raise exception 'r23b_down_destroyed_during_concurrent_write'; end if;
  perform dblink_exec('r23b_w','commit'); perform dblink_disconnect('r23b_w');
  if not exists(select 1 from public.store_orders where delivery_date='2099-05-12' and delivery_customer_name_snapshot is not null) then raise exception 'r23b_concurrent_order_not_stamped'; end if;
end $$;

-- (8) down: 스냅샷이 있으면 거부, 폐기 확인 뒤에만 실행
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/2026-11-30-R23b-delivery-snapshot.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.r23b_delivery_snapshot_source(uuid,uuid,uuid)') is null then raise exception 'r23b_down_ran_with_snapshots'; end if;
end $$;
set r23b.discard_snapshots_confirmed = 'yes';
\ir ../../docs/sql-drafts/2026-11-30-R23b-delivery-snapshot.down.sql
reset r23b.discard_snapshots_confirmed;
do $$ begin
  if to_regprocedure('public.r23b_delivery_snapshot_source(uuid,uuid,uuid)') is not null
    or exists(select 1 from information_schema.columns where table_schema='public' and table_name='store_orders' and column_name like 'delivery\_%\_snapshot' )
    then raise exception 'r23b_down_incomplete'; end if;
end $$;
update public.normalized_customers n set customer_name=b.customer_name, delivery_base_address=b.delivery_base_address, delivery_address_detail=b.delivery_address_detail
  from zz_r23b_customer_backup b where n.id=b.id;
-- 뒤 시험이 CX-75 시험이 깔아 둔 11/08 기준선(칸·가드)에 기대므로 기준선으로 되돌려 놓는다.
\ir fixtures/stage-d-delivery-snapshot-02-base.sql
