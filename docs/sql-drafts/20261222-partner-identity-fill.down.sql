-- 20261222-partner-identity-fill.sql 되돌리기. 그 뒤 사람이 바꾼 칸은 건드리지 않는다.
-- Draft only; do not run without DB approval.
begin;
set local lock_timeout = '5s';
update public.normalized_customers c set
  business_registration_number = case when c.business_registration_number is not distinct from b.after_row->>'biz' then b.before_row->>'biz' else c.business_registration_number end,
  representative_name = case when c.representative_name is not distinct from b.after_row->>'owner' then b.before_row->>'owner' else c.representative_name end,
  phone = case when c.phone is not distinct from b.after_row->>'phone' then b.before_row->>'phone' else c.phone end
  from public.partner_identity_backup_20261222 b where b.kind = 'customer' and b.row_id = c.id and b.company_id = c.company_id;
update public.product_suppliers s set
  business_number = case when s.business_number is not distinct from b.after_row->>'biz' then b.before_row->>'biz' else s.business_number end,
  representative_name = case when s.representative_name is not distinct from b.after_row->>'owner' then b.before_row->>'owner' else s.representative_name end,
  contact_phone = case when s.contact_phone is not distinct from b.after_row->>'phone' then b.before_row->>'phone' else s.contact_phone end
  from public.partner_identity_backup_20261222 b where b.kind = 'supplier' and b.row_id = s.id and b.company_id = s.company_id;
drop table public.partner_identity_backup_20261222;
commit;
