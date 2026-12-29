-- Refuse no data: the column and rows predate this draft. Remove only the draft RPC.
drop function if exists public.save_store_fixed_order_board_v1(uuid, uuid, uuid[]);
