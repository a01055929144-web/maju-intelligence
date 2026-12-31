insert into companies values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
do $$
declare a uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'; b uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
begin
  insert into partner_memberships(company_id,category,region,created_by,actor) values
    (a,'general','합성도 합성시','sample','sample'),(a,'ads','*','sample','sample'),(b,'oil','합성도 합성시','sample','sample');
  begin
    insert into partner_memberships(company_id,category,region,created_by,actor) values (b,'general','합성도 합성시','sample','sample');
    raise exception 'region duplicate';
  exception when unique_violation then null; end;
  begin
    insert into partner_memberships(company_id,category,region,created_by,actor) values (b,'ads','*','sample','sample');
    raise exception 'ads duplicate';
  exception when unique_violation then null; end;
  update partner_memberships set status='paused' where category='general';
  insert into partner_memberships(company_id,category,region,created_by,actor) values (b,'general','합성도 합성시','sample','sample');
  update partner_memberships set status='ended',ends_on=starts_on where status='paused';
  if (select count(*) from partner_membership_audit)<>6 then raise exception 'audit'; end if;
end $$;
