-- R35 결정 3 초안(미적용). 운영 DB에 실행하지 않는다 — 대표 승인 후에만.
-- 회사별 결제 조건 선택지 + 거래처는 선택지 id 저장. 화면 표시·선택용이며 입금·원장 계산에는 쓰지 않는다.
begin;

create table public.company_payment_terms (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  label text not null check (label = btrim(label) and char_length(label) between 1 and 40),
  sort_order integer not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  unique (company_id, label),
  unique (company_id, id)
);
comment on table public.company_payment_terms is '회사별 결제 조건 선택지. 지우지 않고 hidden으로 숨긴다.';

alter table public.company_payment_terms enable row level security;
revoke all on public.company_payment_terms from public, anon, authenticated, service_role;
grant select, insert, update on public.company_payment_terms to service_role;

-- (company_id, id) 복합 참조라서 다른 회사의 선택지는 저장할 수 없다.
alter table public.normalized_customers
  add column payment_term_id uuid,
  add constraint normalized_customers_payment_term_fk
    foreign key (company_id, payment_term_id) references public.company_payment_terms (company_id, id);

create function public.seed_company_payment_terms()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.company_payment_terms (company_id, label, sort_order)
  values (new.id, '선불', 1), (new.id, '주말 결제', 2), (new.id, '월말 결제', 3);
  return new;
end $$;
revoke all on function public.seed_company_payment_terms() from public, anon, authenticated;
create trigger seed_company_payment_terms after insert on public.companies
  for each row execute function public.seed_company_payment_terms();

insert into public.company_payment_terms (company_id, label, sort_order)
select c.id, d.label, d.sort_order
from public.companies c
cross join (values ('선불', 1), ('주말 결제', 2), ('월말 결제', 3)) as d(label, sort_order);

commit;
