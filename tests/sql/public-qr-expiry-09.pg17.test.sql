\set ON_ERROR_STOP on
-- Included by public-document-entry-09.pg17.test.sql in its exact disposable PG17 database.
do $$ begin
  if current_database()<>'pricing_public_document_entry_test' or current_setting('server_version_num')::integer/10000<>17
    then raise exception 'isolated_exact_PG17_database_required'; end if;
end $$;
create temp table qr_guard_before as select oid,proowner,proacl,prosecdef,prosrc from pg_proc
  where oid='public.validate_pricing_document_share_link()'::regprocedure;
create function pg_temp.qr_reject(command text, expected text default 'share_context_immutable') returns void language plpgsql as $$
begin
  begin execute command; exception when raise_exception then
    if sqlerrm=expected then return; end if; raise;
  end;
  raise exception 'unexpectedly_allowed: %',command;
end $$;
-- Build old and latest immutable published versions using the existing real P1 contract.
create temp table qr_refs(kind text,document_id uuid,version_id uuid,latest_id uuid,link_id uuid);
do $$
declare c uuid:='00000000-0000-4000-8000-000000000001'; a text:=repeat('a',64);
  k text; d uuid; old_v uuid; latest_v uuid; l uuid; body jsonb; result jsonb;
begin
  foreach k in array array['quote','sheet'] loop
    d:=gen_random_uuid(); l:=gen_random_uuid();
    select version_content into body from integration_refs limit 1;
    body:=body || jsonb_build_object('kind',k,'title','synthetic QR renewal '||k,'validUntil','2098-12-31');
    perform pricing_p1(c,a,true,'save',jsonb_build_object('id',d,'expected',0,'content',body));
    result:=pricing_p1(c,a,true,'publish',jsonb_build_object('id',d,'expected',1)); old_v:=(result->>'id')::uuid;
    insert into pricing_document_share_links(id,company_id,document_id,document_version_id,lead_id,idempotency_key,created_by_key,token_nonce,token_hash)
      values(l,c,d,old_v,null,gen_random_uuid(),a,repeat('c',32),repeat('d',64));
    if not exists(select from pricing_document_share_links where id=l
      and expires_at=('2098-12-31'::date+366)::timestamp at time zone 'Asia/Seoul') then raise exception 'first_QR_expiry_wrong'; end if;
    body:=body || jsonb_build_object('validUntil','2099-12-31');
    perform pricing_p1(c,a,true,'save',jsonb_build_object('id',d,'expected',1,'content',body));
    result:=pricing_p1(c,a,true,'publish',jsonb_build_object('id',d,'expected',2)); latest_v:=(result->>'id')::uuid;
    insert into qr_refs values(k,d,old_v,latest_v,l);
  end loop;
end $$;
create temp table qr_links_before as select to_jsonb(l) body from pricing_document_share_links l where id in(select link_id from qr_refs);
create temp table qr_history_before as select
  (select jsonb_agg(to_jsonb(v) order by id) from pricing_document_versions v) versions,
  (select jsonb_agg(to_jsonb(s) order by id) from pricing_document_sends s) sends,
  (select jsonb_agg(to_jsonb(l) order by id) from storefront_links l) order_links,
  (select jsonb_agg(to_jsonb(o) order by id) from store_orders o) orders;
\ir ../../docs/sql-drafts/2026-12-11-P1-public-qr-expiry.sql
-- The pre-existing lead link still refuses any retention change.
select pg_temp.qr_reject($q$update pricing_document_share_links set expires_at=expires_at+interval '1 day' where lead_id is not null$q$);
do $$
declare r record; l pricing_document_share_links%rowtype; target timestamptz:=('2099-12-31'::date+366)::timestamp at time zone 'Asia/Seoul';
  column_name text; value text;
begin
  for r in select * from qr_refs loop
    select * into l from pricing_document_share_links where id=r.link_id;
    perform pg_temp.qr_reject(format('update pricing_document_share_links set expires_at=expires_at-interval ''1 day'' where id=%L',l.id));
    perform pg_temp.qr_reject(format('update pricing_document_share_links set expires_at=expires_at+interval ''1 day'' where id=%L',l.id));
    perform pg_temp.qr_reject(format('update pricing_document_share_links set expires_at=%L where id=%L',target+interval '1 second',l.id));
    -- Even a valid target cannot accompany a token/company/document/version mutation.
    for column_name,value in select * from (values
      ('company_id','00000000-0000-4000-8000-000000000002'),
      ('document_id','10000000-0000-4000-8000-000000000001'),
      ('document_version_id',r.latest_id::text),('token_nonce',repeat('e',32)),('token_hash',repeat('f',64)),
      ('created_by_key',repeat('b',64)),('idempotency_key',gen_random_uuid()::text)) changes loop
      perform pg_temp.qr_reject(format('update pricing_document_share_links set expires_at=%L,%I=%L where id=%L',target,column_name,value,l.id));
    end loop;
    update pricing_document_share_links set expires_at=target where id=l.id;
    -- A replay changes no state and must remain safe.
    update pricing_document_share_links set expires_at=target where id=l.id;
    if not exists(select from pricing_document_share_links current join qr_links_before b on b.body->>'id'=current.id::text
      where current.id=l.id and to_jsonb(current)-'expires_at'=b.body-'expires_at' and current.expires_at=target)
      then raise exception 'QR_context_or_retention_changed'; end if;
  end loop;
end $$;
do $$ begin
  if not exists(select from qr_guard_before b join pg_proc p on p.oid=b.oid and p.proowner=b.proowner
    and p.proacl is not distinct from b.proacl and p.prosecdef=b.prosecdef and not p.prosecdef)
    then raise exception 'guard_owner_ACL_or_security_changed'; end if;
  if not exists(select from qr_history_before b where b.versions is not distinct from (select jsonb_agg(to_jsonb(v) order by id) from pricing_document_versions v)
    and b.sends is not distinct from (select jsonb_agg(to_jsonb(s) order by id) from pricing_document_sends s)
    and b.order_links is not distinct from (select jsonb_agg(to_jsonb(l) order by id) from storefront_links l)
    and b.orders is not distinct from (select jsonb_agg(to_jsonb(o) order by id) from store_orders o))
    then raise exception 'published_price_or_order_history_changed'; end if;
end $$;
-- A newly published longer period still cannot revive a revoked QR.
do $$ declare r record; body jsonb; result jsonb; a text:=repeat('a',64); begin
  for r in select * from qr_refs loop
    update pricing_document_share_links set revoked_at=clock_timestamp() where id=r.link_id;
    select content || jsonb_build_object('validUntil','2100-12-31') into body from pricing_document_versions where id=r.latest_id;
    perform pricing_p1('00000000-0000-4000-8000-000000000001',a,true,'save',jsonb_build_object('id',r.document_id,'expected',2,'content',body));
    result:=pricing_p1('00000000-0000-4000-8000-000000000001',a,true,'publish',jsonb_build_object('id',r.document_id,'expected',3));
    perform pg_temp.qr_reject(format('update pricing_document_share_links set expires_at=%L where id=%L',('2100-12-31'::date+366)::timestamp at time zone 'Asia/Seoul',r.link_id));
  end loop;
end $$;
create temp table qr_down_rows as select jsonb_agg(to_jsonb(l) order by id) body from pricing_document_share_links l;
\ir ../../docs/sql-drafts/2026-12-11-P1-public-qr-expiry.down.sql
do $$ begin
  if not exists(select from qr_guard_before b join pg_proc p on p.oid=b.oid and replace(p.prosrc,chr(13),'')=replace(b.prosrc,chr(13),'')
    and p.proowner=b.proowner and p.proacl is not distinct from b.proacl) then raise exception 'down_guard_not_restored'; end if;
  if not exists(select from qr_down_rows b where b.body is not distinct from
    (select jsonb_agg(to_jsonb(l) order by id) from pricing_document_share_links l)) then raise exception 'down_changed_links'; end if;
end $$;
select 'public_QR_quote_sheet_renewal_PG17_pass';
