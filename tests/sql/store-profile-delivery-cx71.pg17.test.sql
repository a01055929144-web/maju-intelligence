\set ON_ERROR_STOP on
do $$ begin if current_setting('server_version_num')::int/10000<>17 then raise exception 'cx71_pg17_required'; end if; end $$;
\ir ../../docs/sql-drafts/20261117-CX-71-store-profile-delivery.sql
create function public.read_store_access_password_v1(uuid,uuid,uuid,uuid) returns text language sql as 'select null::text';
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261117-CX-71-store-profile-delivery.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.update_store_profile_delivery_v1(uuid,uuid,jsonb,text)') is null
  then raise exception 'cx71_down_ignored_cx73_dependency'; end if;
end $$;
drop function public.read_store_access_password_v1(uuid,uuid,uuid,uuid);
do $$ declare account record; result jsonb; begin
  select sa.store_profile_id,m.auth_user_id into strict account from public.store_accounts sa join public.store_profile_members m
    on m.store_profile_id=sa.store_profile_id and m.role='owner' and m.status='active' where sa.status='active' order by sa.id limit 1;
  result:=public.update_store_profile_delivery_v1(account.store_profile_id,account.auth_user_id,
    '{"taxInvoiceEmail":"owner@example.com","receiveMethod":"dawn","accessPassword":"7391"}','cx71-save');
  if result->'changedFields' ? 'accessPassword' or result::text like '%7391%' then raise exception 'cx71_password_leaked_in_result'; end if;
  if not exists(select 1 from public.store_profiles where id=account.store_profile_id and access_password='7391' and access_password_updated_at is not null)
  then raise exception 'cx71_plaintext_not_stored'; end if;
  begin perform public.update_store_profile_delivery_v1(account.store_profile_id,account.auth_user_id,jsonb_build_object('accessPassword',repeat('1',101)),'cx71-long');
    raise exception 'cx71_long_password_accepted';
  exception when raise_exception then if sqlerrm<>'store_profile_access_password_invalid' then raise; end if; end;
  if exists(select 1 from public.store_profile_change_events where store_profile_id=account.store_profile_id and (before_values::text like '%7391%' or after_values::text like '%7391%'))
    or exists(select 1 from public.company_notifications where before_values::text like '%7391%' or after_values::text like '%7391%')
  then raise exception 'cx71_password_leaked_in_log'; end if;
  result:=public.update_store_profile_delivery_v1(account.store_profile_id,account.auth_user_id,'{"accessPassword":"9999"}','cx71-save');
  if (result->>'alreadyApplied')<>'true' or exists(select 1 from public.store_profiles where id=account.store_profile_id and access_password='9999')
  then raise exception 'cx71_idempotency_failed'; end if;
  begin perform public.update_store_profile_delivery_v1(account.store_profile_id,gen_random_uuid(),'{}','cx71-wrong-owner'); raise exception 'cx71_wrong_owner_accepted';
  exception when raise_exception then if sqlerrm<>'store_profile_owner_required' then raise; end if; end;
  insert into public.store_profile_attachments(store_profile_id,kind,storage_path) values(account.store_profile_id,'cold','store-profiles/test/cold');
  begin insert into public.store_profile_attachments(store_profile_id,kind,storage_path) values(account.store_profile_id,'cold','store-profiles/test/other'); raise exception 'cx71_duplicate_kind_accepted';
  exception when unique_violation then null; end;
end $$;
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261117-CX-71-store-profile-delivery.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regprocedure('public.update_store_profile_delivery_v1(uuid,uuid,jsonb,text)') is null
    or to_regclass('public.store_profile_attachments') is null
  then raise exception 'cx71_guarded_down_removed_live_data'; end if;
end $$;

delete from public.store_profile_attachments;
delete from public.store_profile_delivery_requests;
update public.store_profiles set tax_invoice_email=null,receive_method=null,access_password=null,access_password_updated_at=null;
create extension if not exists dblink;
select dblink_connect('cx71_writer','dbname='||current_database());
select pid as cx71_writer_pid from dblink('cx71_writer','select pg_backend_pid()') as t(pid int) \gset
select dblink_send_query('cx71_writer',$q$
  with inserted as (
    insert into public.store_profile_attachments(store_profile_id,kind,storage_path)
    select store_profile_id,'cold','store-profiles/test/concurrent'
      from public.store_accounts where status='active' and store_profile_id is not null order by id limit 1
    returning 1
  ) select count(*) from inserted,lateral(select pg_sleep(5)) wait
$q$);
select set_config('cx71.writer_pid',:'cx71_writer_pid',false);
do $$ declare i int := 0; begin
  -- 쓰기 세션이 락을 잡을 때까지 최대 4초 기다린다(고정 sleep은 느린 러너에서 경합).
  while i < 80 and not exists(select 1 from pg_locks where pid=current_setting('cx71.writer_pid')::int and granted
    and relation in ('public.store_profiles'::regclass,'public.store_profile_attachments'::regclass))
  loop perform pg_sleep(0.05); i := i + 1; end loop;
  if i >= 80 then raise exception 'cx71_writer_lock_not_observed'; end if;
end $$;
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261117-CX-71-store-profile-delivery.down.sql
\set ON_ERROR_STOP on
select * from dblink_get_result('cx71_writer') as t(inserted bigint);
select dblink_disconnect('cx71_writer');
do $$ begin
  if to_regclass('public.store_profile_attachments') is null
    or not exists(select 1 from public.store_profile_attachments where storage_path='store-profiles/test/concurrent')
  then raise exception 'cx71_concurrent_commit_lost'; end if;
end $$;
\set ON_ERROR_STOP off
\ir ../../docs/sql-drafts/20261117-CX-71-store-profile-delivery.down.sql
\set ON_ERROR_STOP on
do $$ begin
  if to_regclass('public.store_profile_attachments') is null
  then raise exception 'cx71_committed_evidence_not_rejected'; end if;
end $$;
delete from public.store_profile_attachments where storage_path='store-profiles/test/concurrent';
\ir ../../docs/sql-drafts/20261117-CX-71-store-profile-delivery.down.sql
do $$ begin
  if to_regprocedure('public.update_store_profile_delivery_v1(uuid,uuid,jsonb,text)') is not null
    or to_regclass('public.store_profile_attachments') is not null
  then raise exception 'cx71_clean_down_failed'; end if;
end $$;
select 'CX-71 store profile delivery PG17 passed' result;
