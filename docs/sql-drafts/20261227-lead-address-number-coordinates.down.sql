-- Down for 20261227-lead-address-number-coordinates.sql: 백업한 좌표를 되돌린다(그 뒤 다른 좌표가 들어간 행은 건드리지 않음).
begin;
set local lock_timeout = '5s';
update public.business_permit_leads lead
   set latitude = backup.latitude, longitude = backup.longitude
  from public.business_permit_leads_coord_backup_20261227 backup
 where backup.id = lead.id
   and lead.latitude is null and lead.longitude is null;
drop table if exists public.business_permit_leads_coord_backup_20261227;
commit;
