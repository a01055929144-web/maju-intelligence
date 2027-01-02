-- CX-00 only. Preload pg_temp.bug6_review with independently verified pairs.
-- Leave empty when cause or evidence is unknown. ticket is an opaque approval UUID.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
create temporary table if not exists bug6_review(
  company_id uuid not null, order_id uuid primary key, document_id uuid unique not null,
  ticket uuid not null, cause_verified boolean not null, evidence_verified boolean not null
);
do $$ begin
  if (select count(*) from pg_temp.bug6_review)>8 then raise exception 'BUG6 scope exceeded'; end if;
end $$;

with changed as (
  update public.store_orders o set sale_document_id=d.id,updated_at=clock_timestamp()
  from pg_temp.bug6_review r join public.business_documents d on d.id=r.document_id
  where r.cause_verified and r.evidence_verified
    and o.id=r.order_id and o.company_id=r.company_id and o.status='delivered'
    and o.sale_document_id is null
    and d.company_id=o.company_id and d.customer_id=o.customer_id
    and d.document_type='sale' and d.source_type='order' and d.status='confirmed'
    and d.source_id=o.id and d.source_key='order:'||o.id
    and not exists (select 1 from public.business_documents other
      where other.company_id=o.company_id and other.source_type='order'
        and other.source_id=o.id and other.document_type='sale' and other.id<>d.id)
    and not exists (select 1 from public.store_orders sibling
      where sibling.sale_document_id=d.id and sibling.id<>o.id)
  returning o.company_id,o.id,o.xmin::text as version,d.id as doc,r.ticket
)
insert into public.admin_audit_logs(company_id,action,target_type,target_id,metadata)
select company_id,'bug6_linked','store_order',id,
  jsonb_build_object('actor',session_user,'ticket',ticket,'document',doc,'version',version,
    'before',null::uuid,'after',doc,'reason','BUG6 verified delivery')
from changed;
commit;
