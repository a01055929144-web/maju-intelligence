-- CX-P3 candidate rollback. Run alone, outside a transaction block.
drop index concurrently if exists public.business_permit_leads_company_enrichment_date_idx;
