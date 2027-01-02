begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
create or replace function public.create_store_inquiry_v1(
  p_company uuid, p_source_code text, p_store_name text, p_phone text, p_phone_hash text,
  p_device_hash text, p_preferred_time text, p_interest text, p_consent boolean
) returns table(id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare existing_id uuid;
begin
  if p_consent is distinct from true then raise exception 'store_inquiry_consent_required' using errcode='22023'; end if;
  p_phone := regexp_replace(p_phone, '[^0-9]', '', 'g');
  if p_phone is null or p_phone !~ '^01[016789][0-9]{7,8}$' then
    raise exception 'invalid_phone' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || ':open:' || p_phone, 0));
  select i.id into existing_id from public.store_inquiries i
    where i.company_id=p_company and i.phone=p_phone and i.status in ('new','contacted')
    order by i.created_at desc,i.id limit 1 for update;
  if found then
    insert into public.admin_audit_logs(company_id,action,target_type,target_id,metadata)
    values(p_company,'store_inquiry_repeated','store_inquiry',existing_id,
      jsonb_build_object('actor',session_user,'reason','open_inquiry'));
    return query select existing_id;
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || ':phone:' || p_phone_hash, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_company::text || ':device:' || p_device_hash, 0));
  if exists (
    select 1 from public.store_inquiries i where i.company_id=p_company
      and i.created_at >= clock_timestamp() - interval '30 minutes'
      and (i.phone_hash=p_phone_hash or i.device_hash=p_device_hash)
  ) or (select count(*) from public.store_inquiries i where i.company_id=p_company
      and i.created_at >= clock_timestamp() - interval '24 hours'
      and (i.phone_hash=p_phone_hash or i.device_hash=p_device_hash)) >= 3
  then raise exception 'store_inquiry_rate_limited' using errcode='P0001'; end if;

  return query insert into public.store_inquiries(
    company_id,source_code,store_name,phone,phone_hash,device_hash,preferred_time,interest,consent_at
  ) values (
    p_company,p_source_code,p_store_name,p_phone,p_phone_hash,p_device_hash,p_preferred_time,p_interest,clock_timestamp()
  ) returning store_inquiries.id;
end $$;

insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values('db_migration_applied','function',null,jsonb_build_object('actor',session_user,'reason','BUG-1','file','20270102-bug1-inquiry.sql'));
commit;
