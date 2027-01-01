begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';
drop function if exists public.collect_partner_receipts_v1(uuid);
drop trigger if exists p3_first_trade on public.partner_referrals;
drop function if exists public.p3_stamp_first_trade();
alter table public.partner_referrals drop column if exists first_trade_at;
insert into public.admin_audit_logs(action,target_type,target_id,metadata)
values ('db_migration_reverted','function',null,jsonb_build_object('file','20261231-p3-collect.down.sql','actor',session_user,
  'before',true,'after',false,'reason','P-3 manual collection'));
commit;
