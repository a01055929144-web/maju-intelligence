-- 12/29 대표: 지도 영업 동선·제휴 광고 지역을 시·군·구에서 동(행정동)까지 나눈다.
-- 리드·거래처·매장에 행정동 칸 1개씩. 값은 좌표 → 카카오 행정동(H)으로 서버가 채운다(이 SQL은 칸만, 값 변화 없음).
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '60s';

alter table public.business_permit_leads add column if not exists administrative_dong text
  check (administrative_dong is null or char_length(administrative_dong) between 2 and 60);
alter table public.normalized_customers add column if not exists administrative_dong text
  check (administrative_dong is null or char_length(administrative_dong) between 2 and 60);
alter table public.store_profiles add column if not exists administrative_dong text
  check (administrative_dong is null or char_length(administrative_dong) between 2 and 60);

-- 동별 목록·지도 필터용(회사 범위). 값 없는 행은 색인에서 뺀다.
create index if not exists business_permit_leads_company_dong_idx
  on public.business_permit_leads (company_id, administrative_dong) where administrative_dong is not null;
create index if not exists normalized_customers_company_dong_idx
  on public.normalized_customers (company_id, administrative_dong) where administrative_dong is not null;

commit;
