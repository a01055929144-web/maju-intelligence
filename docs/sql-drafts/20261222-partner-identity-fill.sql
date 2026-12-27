-- 12/22 이카운트 거래처등록 파일로 매출처·매입처의 빈 사업자번호·대표자·전화를 채운다.
-- * 비어 있는 칸만 채운다. 이미 값이 있으면 바꾸지 않는다. 새 거래처를 만들거나 지우지 않는다.
-- * 저장소가 공개라 실제 값은 넣지 않는다. 실행할 때 :rows 자리에 JSON을 넣는다.
--   [{"kind":"customer|supplier","id":"uuid","name":"MAJU 이름","biz":"10자리","owner":"","phone":""}]
-- * 하나라도 회사·이름·번호가 맞지 않거나 개수가 다르면 전체를 취소한다. 바꾸기 전 값은 백업 표에 남긴다.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';
create table if not exists public.partner_identity_backup_20261222 (
  kind text not null check (kind in ('customer','supplier')),
  row_id uuid not null,
  company_id uuid not null,
  before_row jsonb not null,
  after_row jsonb not null,
  backed_up_at timestamptz not null default now(),
  primary key (kind, row_id)
);
alter table public.partner_identity_backup_20261222 enable row level security;
revoke all on public.partner_identity_backup_20261222 from public, anon, authenticated;
grant select, insert, delete on public.partner_identity_backup_20261222 to service_role;

create temp table partner_fill on commit drop as
select kind, id, name, biz, nullif(btrim(owner), '') as owner, nullif(btrim(phone), '') as phone
  from jsonb_to_recordset(:'rows'::jsonb) as r(kind text, id uuid, name text, biz text, owner text, phone text);

do $fill$
declare v_company constant uuid := '04ebb7bb-8da0-4723-8211-f2a947939344'; v_expected bigint; v_done bigint; v_part bigint;
begin
  if exists (select 1 from public.partner_identity_backup_20261222) then raise exception 'partner_fill_already_applied'; end if;
  perform 1 from public.companies where id = v_company for update;
  if not found then raise exception 'company_not_found'; end if;
  select count(*) into v_expected from partner_fill;
  if v_expected = 0 or exists (select 1 from partner_fill where biz !~ '^[0-9]{10}$' or kind not in ('customer','supplier'))
     or exists (select 1 from partner_fill group by kind, id having count(*) > 1)
     or exists (select 1 from partner_fill group by kind, biz having count(*) > 1) then raise exception 'partner_fill_invalid_rows'; end if;

  insert into public.partner_identity_backup_20261222(kind, row_id, company_id, before_row, after_row)
  select 'customer', c.id, c.company_id,
         jsonb_build_object('biz', c.business_registration_number, 'owner', c.representative_name, 'phone', c.phone),
         jsonb_build_object('biz', f.biz, 'owner', coalesce(nullif(c.representative_name, ''), f.owner), 'phone', coalesce(nullif(c.phone, ''), f.phone))
    from partner_fill f join public.normalized_customers c on c.id = f.id and c.company_id = v_company and c.customer_name = f.name
     and coalesce(c.business_registration_number, '') = '' and c.duplicate_of is null
   where f.kind = 'customer'
     and not exists (select 1 from public.normalized_customers x where x.company_id = v_company and x.business_registration_number = f.biz)
  union all
  select 'supplier', s.id, s.company_id,
         jsonb_build_object('biz', s.business_number, 'owner', s.representative_name, 'phone', s.contact_phone),
         jsonb_build_object('biz', f.biz, 'owner', coalesce(nullif(s.representative_name, ''), f.owner), 'phone', coalesce(nullif(s.contact_phone, ''), f.phone))
    from partner_fill f join public.product_suppliers s on s.id = f.id and s.company_id = v_company and s.name = f.name
     and coalesce(s.business_number, '') = ''
   where f.kind = 'supplier'
     and not exists (select 1 from public.product_suppliers x where x.company_id = v_company and x.business_number = f.biz);
  get diagnostics v_done = row_count;
  if v_done <> v_expected then raise exception 'partner_fill_changed: expected %, found %', v_expected, v_done; end if;

  update public.normalized_customers c set business_registration_number = b.after_row->>'biz', representative_name = b.after_row->>'owner', phone = b.after_row->>'phone'
    from public.partner_identity_backup_20261222 b where b.kind = 'customer' and b.row_id = c.id and c.company_id = v_company;
  get diagnostics v_done = row_count;
  update public.product_suppliers s set business_number = b.after_row->>'biz', representative_name = b.after_row->>'owner', contact_phone = b.after_row->>'phone', updated_at = now()
    from public.partner_identity_backup_20261222 b where b.kind = 'supplier' and b.row_id = s.id and s.company_id = v_company;
  get diagnostics v_part = row_count;
  if v_done + v_part <> v_expected then raise exception 'partner_fill_update_mismatch'; end if;
end $fill$;
commit;
