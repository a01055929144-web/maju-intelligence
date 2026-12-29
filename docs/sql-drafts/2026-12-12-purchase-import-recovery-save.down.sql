-- Disable recovery before rolling back. Keep the restore trigger for existing recovery batches.
begin;
set local lock_timeout = '3s';
drop function public.save_purchase_cost_recovery_batch_v2(uuid,uuid,date,jsonb,text,text);
do $$
declare
  definition text := pg_get_functiondef('public.purchase_cost_date_batch_replace_v2()'::regprocedure);
  added constant text := '    if current_setting(''maju.purchase_recovery_batch'', true) = new.company_id::text || '':'' || new.id::text then
      return new;
    end if;
';
begin
  if (length(definition) - length(replace(definition, added, ''))) <> length(added) then
    raise exception 'purchase_date_replacement_definition_changed';
  end if;
  execute replace(definition, added, '');
end $$;
commit;
