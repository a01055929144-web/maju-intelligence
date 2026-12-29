-- down: 20261229-jungang-pyeongtaek-territory.sql (중앙식자재 평택 권역만 되돌림)
begin;
set local lock_timeout = '3s';
update public.normalized_customers set delivery_territory_id = null
where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b' and delivery_territory_id = '0b880a86-4000-4000-8000-000000000001';
delete from public.store_order_territory_rules where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b' and territory_id = '0b880a86-4000-4000-8000-000000000001';
delete from public.delivery_territory_areas where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b' and territory_id = '0b880a86-4000-4000-8000-000000000001';
delete from public.delivery_territories where id = '0b880a86-4000-4000-8000-000000000001' and company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
-- store_order_settings 행은 이 적용으로 새로 생겼을 때만 지움(적용 기록의 사전 0건 확인 기준)
delete from public.store_order_settings where company_id = 'b880a864-621f-4b9c-8b1d-5dab71cae51b';
commit;
