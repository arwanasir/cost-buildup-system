-- Run in Supabase > SQL Editor. Safe: it creates one probe table and one role,
-- and the last block removes both. Expected results are in the comments.

-- 1. Does the default "postgres" role bypass row-level security?
select rolname, rolsuper, rolbypassrls from pg_roles where rolname = 'postgres';

-- 2. Create a probe table with forced RLS and a low-privilege role.
create table rls_probe (
  id serial primary key,
  tenant_id uuid not null default current_setting('app.tenant_id')::uuid,
  name text not null
);
alter table rls_probe enable row level security;
alter table rls_probe force row level security;
create policy iso on rls_probe
  using (tenant_id = current_setting('app.tenant_id', true)::uuid)
  with check (tenant_id = current_setting('app.tenant_id', true)::uuid);

create role rls_probe_app nologin nosuperuser nobypassrls;
grant select, insert on rls_probe to rls_probe_app;
grant usage on all sequences in schema public to rls_probe_app;
grant rls_probe_app to postgres;  -- lets us SET ROLE to it for the test

-- 3. Act as the low-privilege role, as tenant A, then tenant B.
begin;
set local role rls_probe_app;
select set_config('app.tenant_id', '00000000-0000-0000-0000-00000000000a', true);
insert into rls_probe (name) values ('A-row');
commit;

begin;
set local role rls_probe_app;
select set_config('app.tenant_id', '00000000-0000-0000-0000-00000000000b', true);
insert into rls_probe (name) values ('B-row');
select name from rls_probe;   -- EXPECT exactly one row: B-row
commit;

-- 4. Clean up.
drop table rls_probe;
drop role rls_probe_app;
