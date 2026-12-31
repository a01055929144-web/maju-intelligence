insert into companies values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
do $$
declare a uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; b uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
begin
  insert into partner_memberships(company_id,category,region,created_by,actor) values
    (a,'general','서울특별시 중구','sample','sample'),(a,'ads','*','sample','sample'),(b,'oil','서울특별시 중구','sample','sample');
  begin
    insert into partner_memberships(company_id,category,region,created_by,actor) values (b,'general','서울특별시 중구','sample','sample');
    raise exception 'region duplicate';
  exception when unique_violation then null; end;
  begin
    insert into partner_memberships(company_id,category,region,created_by,actor) values (b,'ads','*','sample','sample');
    raise exception 'ads duplicate';
  exception when unique_violation then null; end;
  insert into partner_memberships(company_id,category,region,created_by,actor) values (b,'general','부산광역시 중구','sample','sample');
  begin
    insert into partner_memberships(company_id,category,region,created_by,actor) values (b,'general','중구','sample','sample');
    raise exception 'district only';
  exception when check_violation then null; end;
  update partner_memberships set status='paused' where category='general' and region='서울특별시 중구';
  insert into partner_memberships(company_id,category,region,created_by,actor) values (b,'general','서울특별시 중구','sample','sample');
  update partner_memberships set status='ended',ends_on=starts_on where status='paused';
  if (select count(*) from partner_membership_audit)<>7 then raise exception 'audit'; end if;
end $$;
