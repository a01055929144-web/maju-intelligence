-- Disposable PG17 only. 기존 CX-148c 시험 위에서 지정 우선 패치를 두 가지 기준 정의(배지 패치 전·후)에 적용한다.
\set ON_ERROR_STOP on
\ir 2026-12-04-CX-148c-promotion-badge.pg17.test.sql
alter table public.customer_pricing_document_links add column assigned_by_staff boolean not null default false;

-- 지정한 단가표(3300, 11/01 발행)와 나중에 보낸 문서(9900, 11/20 발행)
insert into public.pricing_document_versions
select v.id::uuid, '10000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-00000000000d',
  jsonb_build_object('kind','sheet','showPrice',true,'validUntil','2026-12-31','lines',jsonb_build_array(
    jsonb_build_object('productId','30000000-0000-4000-8000-000000000005','unit','EA','visible',true,'price',v.price,'taxType','exempt'))),
  v.published_at::timestamptz
from (values ('50000000-0000-4000-8000-00000000f0f1',3300,'2026-11-01'),
             ('50000000-0000-4000-8000-00000000f0f2',9900,'2026-11-20')) v(id,price,published_at);
insert into public.customer_pricing_document_links
  (id,company_id,customer_id,document_id,document_version_id,active,linked_at,assigned_by_staff)
values ('60000000-0000-4000-8000-00000000f0f1','10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-00000000000d','50000000-0000-4000-8000-00000000f0f1',true,now(),true);
insert into public.pricing_document_sends (company_id,customer_id,document_version_id,acceptance_status)
values ('10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','50000000-0000-4000-8000-00000000f0f2','sent');

create function pg_temp.expect_price(p_expected bigint, p_step text) returns void language plpgsql as $$
declare r record; begin
  select * into r from public.self_order_price_v2('10000000-0000-4000-8000-000000000001',
    '20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000005','2026-11-25',true);
  if r.price is distinct from p_expected then raise exception '%: %', p_step, row_to_json(r); end if;
end $$;

select pg_temp.expect_price(9900, 'before_patch');
\ir 2026-12-07-R35-assigned-sheet-priority.sql
select pg_temp.expect_price(3300, 'assigned_sheet_must_win');
update public.customer_pricing_document_links set assigned_by_staff = false;
select pg_temp.expect_price(9900, 'accepted_link_keeps_old_rule');
update public.customer_pricing_document_links set assigned_by_staff = true where id = '60000000-0000-4000-8000-00000000f0f1';
-- 지정 단가표가 만료되면 다음 가격으로 넘어간다
update public.pricing_document_versions set content = jsonb_set(content,'{validUntil}','"2026-11-01"')
  where id = '50000000-0000-4000-8000-00000000f0f1';
select pg_temp.expect_price(9900, 'expired_assignment_falls_back');
update public.pricing_document_versions set content = jsonb_set(content,'{validUntil}','"2026-12-31"')
  where id = '50000000-0000-4000-8000-00000000f0f1';
\ir 2026-12-07-R35-assigned-sheet-priority.down.sql
select pg_temp.expect_price(9900, 'down_not_restored');

\ir 2026-12-04-CX-148c-promotion-badge.sql
\ir 2026-12-07-R35-assigned-sheet-priority.sql
select pg_temp.expect_price(3300, 'assigned_sheet_must_win_after_badge_patch');
