-- What a new Supabase project brings along, as far as supabase/migrations builds on it. For tests only.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create role owner_of_all createrole bypassrls;
grant anon, authenticated, service_role to owner_of_all;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text unique,
  created_at timestamptz not null default now(),
  raw_user_meta_data jsonb
);
create table auth.sessions (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade
);
create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('request.jwt.claims', true), '')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
grant usage on schema auth to anon, authenticated, service_role, owner_of_all;
grant select, insert, update, delete, references on all tables in schema auth to owner_of_all;

grant usage on schema public to anon, authenticated, service_role;
grant create on schema public to owner_of_all;
do $$ begin execute format('grant create, connect on database %I to owner_of_all', current_database()); end $$;
alter default privileges for role owner_of_all in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges for role owner_of_all in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role owner_of_all in schema public grant all on sequences to anon, authenticated, service_role;
