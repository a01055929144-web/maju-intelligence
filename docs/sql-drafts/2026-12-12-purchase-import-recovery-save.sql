-- Draft. Apply after the approved pending-row table and the date replacement trigger.
begin;
set local lock_timeout = '3s';

-- Preserve the ordinary replacement and restore paths. Only the scoped recovery
-- RPC may opt its own completion out of full-file replacement.
do $$
declare
  definition text := pg_get_functiondef('public.purchase_cost_date_batch_replace_v2()'::regprocedure);
  anchor constant text := '    update public.purchase_receipt_lines r';
begin
  if (length(definition) - length(replace(definition, anchor, ''))) <> length(anchor) then
    raise exception 'purchase_date_replacement_definition_changed';
  end if;
  execute replace(definition, anchor,
    '    if current_setting(''maju.purchase_recovery_batch'', true) = new.company_id::text || '':'' || new.id::text then
      return new;
    end if;
' || anchor);
end $$;

create function public.save_purchase_cost_recovery_batch_v2(
  p_company uuid, p_batch uuid, p_default_receipt_date date, p_rows jsonb,
  p_actor_name text, p_source_file_name text
) returns jsonb
language plpgsql security invoker set search_path = pg_catalog, public
as $$
declare
  row_count integer;
  recovery_ids uuid[];
  matched integer;
  pending integer;
  prior_batch uuid;
  completed_batch public.purchase_cost_date_batches_v2%rowtype;
  saved jsonb;
  previous_mode text;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'invalid_purchase_recovery_rows';
  end if;
  row_count := jsonb_array_length(p_rows);
  select array_agg(distinct (item->>'recoveryId')::uuid)
    into recovery_ids from jsonb_array_elements(p_rows) item;
  if row_count not between 1 and 5000 or cardinality(recovery_ids) <> row_count
    or array_position(recovery_ids, null) is not null then
    raise exception 'invalid_purchase_recovery_rows';
  end if;
  -- Same lock and ordering as ordinary save/restore serializes fresh batch IDs.
  perform 1 from public.companies where id = p_company for update;
  if not found then raise exception 'company_not_found'; end if;
  perform 1 from public.purchase_cost_import_pending_rows
    where company_id = p_company and id = any(recovery_ids) for update;
  select count(*), count(*) filter (where status = 'pending'), min(resolved_batch_id::text)::uuid
    into matched, pending, prior_batch
    from public.purchase_cost_import_pending_rows
   where company_id = p_company and id = any(recovery_ids) and status in ('pending', 'resolved');
  if matched <> row_count then raise exception 'invalid_purchase_recovery_rows'; end if;
  if pending = 0 then
    select * into completed_batch from public.purchase_cost_date_batches_v2
      where company_id = p_company and id = prior_batch and status = 'completed';
    if not found or completed_batch.default_receipt_date <> p_default_receipt_date
      or completed_batch.rows is distinct from p_rows then
      raise exception 'purchase_recovery_already_saved';
    end if;
    return jsonb_build_object('batchId', prior_batch, 'replayedRequestBatchId', p_batch, 'status', 'completed',
      'rowCount', completed_batch.row_count, 'recalcRunId', completed_batch.recalc_run_id,
      'historyOnlyProductCount', completed_batch.history_only_product_count);
  end if;
  if pending <> row_count then raise exception 'purchase_recovery_already_saved'; end if;
  if exists (select 1 from public.purchase_cost_date_batches_v2 where company_id = p_company and id = p_batch) then
    raise exception 'purchase_cost_date_batch_conflict';
  end if;

  previous_mode := current_setting('maju.purchase_recovery_batch', true);
  perform set_config('maju.purchase_recovery_batch', p_company::text || ':' || p_batch::text, true);
  saved := public.save_purchase_cost_date_batch_v2(p_company, p_batch, p_default_receipt_date,
    (select jsonb_agg(item - 'recoveryId' order by ord)
       from jsonb_array_elements(p_rows) with ordinality as entries(item, ord)),
    p_actor_name, p_source_file_name);
  perform set_config('maju.purchase_recovery_batch', coalesce(previous_mode, ''), true);
  if saved->>'status' is distinct from 'completed'
    or (select count(*) from public.purchase_receipt_lines
         where company_id = p_company and purchase_cost_date_batch_id = p_batch) <> row_count then
    raise exception 'purchase_recovery_receipts_not_saved';
  end if;
  update public.purchase_cost_date_batches_v2 set rows = p_rows
    where company_id = p_company and id = p_batch;
  update public.purchase_cost_import_pending_rows
     set status = 'resolved', resolved_batch_id = p_batch, resolved_at = clock_timestamp(), updated_at = clock_timestamp()
   where company_id = p_company and id = any(recovery_ids) and status = 'pending';
  return saved;
end $$;

revoke all on function public.save_purchase_cost_recovery_batch_v2(uuid,uuid,date,jsonb,text,text)
  from public, anon, authenticated;
grant execute on function public.save_purchase_cost_recovery_batch_v2(uuid,uuid,date,jsonb,text,text) to service_role;

create function public.reopen_restored_purchase_recovery_rows() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public
as $$
begin
  update public.purchase_cost_import_pending_rows
     set status = 'pending', resolved_batch_id = null, resolved_at = null, updated_at = clock_timestamp()
   where company_id = new.company_id and resolved_batch_id = new.id and status = 'resolved';
  return new;
end $$;
revoke all on function public.reopen_restored_purchase_recovery_rows() from public, anon, authenticated;
create trigger purchase_recovery_batch_restored
  after update of status on public.purchase_cost_date_batches_v2
  for each row when (old.status = 'completed' and new.status = 'restored')
  execute function public.reopen_restored_purchase_recovery_rows();
commit;
