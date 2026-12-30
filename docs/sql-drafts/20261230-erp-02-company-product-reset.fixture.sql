-- Disposable only after ERP01 fixture and before ERP02 up.
alter table public.admin_audit_logs add column if not exists created_at timestamptz default clock_timestamp();
alter table public.product_catalog add column if not exists photo_url text;
alter table public.product_catalog add unique(company_id,id);
create table public.supplier_product_matches(company_id uuid,product_catalog_id uuid,foreign key(company_id,product_catalog_id) references public.product_catalog(company_id,id) on delete cascade);
create table public.product_unit_conversions(company_id uuid,product_catalog_id uuid,foreign key(company_id,product_catalog_id) references public.product_catalog(company_id,id) on delete cascade);
create table public.synthetic_reference(company_id uuid, product_id uuid,
 foreign key(company_id,product_id) references public.product_catalog(company_id,id) on delete cascade);
