-- Remove the store line-request RPC and the memo_source marker (store-written memos stay as ordinary line memos).
begin;
set local lock_timeout='3s'; set local statement_timeout='30s';
drop function public.set_store_order_line_requests_v1(uuid,uuid,uuid,integer,jsonb);
alter table public.store_order_lines drop constraint store_order_lines_memo_source_check, drop column memo_source;
commit;
