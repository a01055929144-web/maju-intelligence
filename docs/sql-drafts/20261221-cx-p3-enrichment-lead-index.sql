-- CX-P3 performance candidate. Requires separate operations approval.
-- Run this one statement alone, outside a transaction block.
-- The rolling date cutoff remains in the unchanged query.
create index concurrently business_permit_leads_company_enrichment_date_idx
  on public.business_permit_leads (
    company_id,
    (coalesce(open_date, permit_date, (created_at at time zone 'Asia/Seoul')::date))
  )
  where status <> '제외'
    and not (coalesce(status, '') ~ '^폐업' or coalesce(permit_status, '') ~ '폐업|말소|취소')
    and (
      phone is null
      or address is null
      or kakao_place_url is null
      or industry_primary is null
      or industry_primary in ('기타', '미분류')
    );
