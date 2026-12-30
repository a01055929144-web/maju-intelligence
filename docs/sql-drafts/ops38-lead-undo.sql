-- OPS-38: 검토용 초안. 승인 전 운영 적용 금지. 합치기와 같은 트랜잭션의 행만 복원.
begin;
create function public.review_lead_merges(p_company uuid, p_batch uuid default null)
returns table(batch_id uuid, applied_at timestamptz, state text, lead_count bigint, move_count bigint)
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare
  b public.lead_merge_batches%rowtype;
  m public.lead_merge_move_logs%rowtype;
  version xid;
  affected integer;
  expected integer;
  restored integer := 0;
begin
  if p_batch is not null then
    select t.* into b from public.lead_merge_batches t
      where t.company_id=p_company and t.id=p_batch and t.status='applied' and t.rolled_back_at is null
      for update nowait;
    select xmin into version from public.lead_merge_batches where company_id=p_company and id=b.id;
    if not found or b.applied_at is null or version::text::bigint < 3 then raise exception 'unsafe batch'; end if;

    perform 1 from public.lead_merge_plan_items where company_id=p_company and merge_batch_id=p_batch for update nowait;
    perform 1 from public.business_permit_leads t where t.company_id=p_company and t.id in (
      select unnest(array[p.representative_lead_id,p.losing_lead_id]) from public.lead_merge_plan_items p
      where p.company_id=p_company and p.merge_batch_id=p_batch and p.execution_status='applied'
    ) order by t.id for update nowait;
    select count(*) into expected from public.lead_merge_plan_items
      where company_id=p_company and merge_batch_id=p_batch and execution_status='applied';
    if expected=0 or exists (
      select 1 from public.business_permit_leads t where t.company_id=p_company and t.merge_batch_id=p_batch
        and not exists (select 1 from public.lead_merge_plan_items p where p.company_id=p_company
          and p.merge_batch_id=p_batch and p.execution_status='applied' and p.losing_lead_id=t.id)
    ) or exists (
      select 1 from public.lead_merge_plan_items p
      left join public.business_permit_leads l on l.company_id=p.company_id and l.id=p.losing_lead_id
      left join public.business_permit_leads r on r.company_id=p.company_id and r.id=p.representative_lead_id
      where p.company_id=p_company and p.merge_batch_id=p_batch and p.execution_status='applied'
      and (p.xmin<>version or l.xmin is distinct from version or l.merge_batch_id is distinct from p_batch
        or l.merged_into_lead_id is distinct from p.representative_lead_id or r.id is null
        or r.merged_into_lead_id is not null or r.merge_batch_id is not null or r.updated_at is distinct from p.representative_updated_at or r.xmin=version)
    ) then raise exception 'changed plan'; end if;

    for m in select t.* from public.lead_merge_move_logs t where t.company_id=p_company and t.merge_batch_id=p_batch
      order by t.table_name,t.row_id for update nowait loop
      if m.rolled_back_at is not null or m.table_name not in ('lead_actions','lead_enrichment_events','lead_business_hour_intervals','sales_quotes','business_permit_lead_source_records')
        or not exists (select 1 from public.lead_merge_plan_items p where p.company_id=p_company and p.merge_batch_id=p_batch
          and p.execution_status='applied' and p.losing_lead_id=m.original_lead_id and p.representative_lead_id=m.representative_lead_id)
        or not exists (select 1 from public.lead_merge_move_logs t where t.id=m.id and t.xmin=version)
      then raise exception 'invalid movement'; end if;
      execute format('update public.%I set lead_id=$1 where company_id=$2 and id=$3 and lead_id=$4 and xmin=$5',m.table_name)
        using m.original_lead_id,p_company,m.row_id,m.representative_lead_id,version;
      get diagnostics affected = row_count;
      if affected<>1 then raise exception 'changed movement'; end if;
      restored := restored+1;
    end loop;
    if restored=0 then raise exception 'no movement'; end if;
    update public.business_permit_leads set merged_into_lead_id=null,merged_at=null,merge_reason=null,merge_batch_id=null
      where company_id=p_company and merge_batch_id=p_batch and xmin=version and merged_into_lead_id is not null;
    get diagnostics affected = row_count;
    if affected<>expected then raise exception 'lead count mismatch'; end if;
    update public.lead_merge_move_logs set rolled_back_at=now() where company_id=p_company and merge_batch_id=p_batch;
    update public.lead_merge_plan_items set execution_status='rolled_back' where company_id=p_company and merge_batch_id=p_batch and execution_status='applied';
    update public.lead_merge_batches set status='rolled_back',rolled_back_at=now() where company_id=p_company and id=p_batch;
  end if;

  return query select t.id,t.applied_at,t.status,
    (select count(*) from public.lead_merge_plan_items p where p.company_id=p_company and p.merge_batch_id=t.id and p.execution_status in ('applied','rolled_back')),
    (select count(*) from public.lead_merge_move_logs l where l.company_id=p_company and l.merge_batch_id=t.id)
    from public.lead_merge_batches t where t.company_id=p_company and t.status in ('applied','rolled_back')
    order by t.applied_at desc nulls last,t.id limit 50;
end $$;
revoke all on function public.review_lead_merges(uuid,uuid) from public,anon,authenticated;
grant execute on function public.review_lead_merges(uuid,uuid) to service_role;
commit;
