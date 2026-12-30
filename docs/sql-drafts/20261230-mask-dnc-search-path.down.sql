-- 되돌리기: search_path 고정만 해제(본문 변화 없음).
begin;
set local lock_timeout = '3s';
alter function public.mask_dnc_value(text, text) reset search_path;
commit;
