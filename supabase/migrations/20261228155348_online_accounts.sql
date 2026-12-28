-- Online accounts for Hindsight.
--
-- An account is a name with a password, which Supabase Auth looks after, and a set of documents that all devices of the
-- account share: games, reviews, results, options. The app decides what a document says. The database only keeps it, in the
-- order of the changes, so that a device can ask for everything that is new since it last looked.
--
-- All tables are in a schema of their own, which the web API does not show. The only ways in are the functions at the end.

create schema hindsight;
revoke all on schema hindsight from public;
grant usage on schema hindsight to authenticated, service_role;

-- How much fits. One row, to be changed by whoever runs the project: the numbers suit the free plan with its 500 MB.
create table hindsight.limits (
  one boolean primary key default true check (one),
  document_bytes integer not null default 256 * 1024,
  account_bytes bigint not null default 30 * 1024 * 1024,
  database_bytes bigint not null default 420 * 1024 * 1024,
  accounts_a_day integer not null default 200
);
insert into hindsight.limits default values;

create table hindsight.accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  -- As it was typed, and as it is compared: "Sam Lee" and "sam lee" are the same name.
  name text not null check (char_length(name) between 1 and 24),
  key text not null unique check (char_length(key) between 1 and 96),
  -- SHA-256 of the recovery code. The code itself stays with the reader.
  recovery bytea not null check (octet_length(recovery) = 32),
  -- Counts the changes. Every changed document gets the next number.
  rev bigint not null default 0,
  bytes bigint not null default 0,
  made timestamptz not null default now()
);

create table hindsight.documents (
  account uuid not null references hindsight.accounts (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z]{2,12}$'),
  id text not null check (char_length(id) between 1 and 100),
  rev bigint not null,
  -- Null once the document was deleted: other devices still have to hear about it.
  data bytea,
  primary key (account, kind, id)
);
create unique index documents_in_order on hindsight.documents (account, rev);
-- The app compresses what it sends, so another try would be a waste of time.
alter table hindsight.documents alter column data set storage external;

-- How often something was tried in a stretch of time: new accounts and recovery codes. `who` is a hash.
create table hindsight.tries (
  what text not null,
  who text not null,
  since timestamptz not null,
  times integer not null default 1,
  primary key (what, who, since)
);

-- A second lock on the door: even for somebody who got into the schema, no row would show.
alter table hindsight.limits enable row level security;
alter table hindsight.accounts enable row level security;
alter table hindsight.documents enable row level security;
alter table hindsight.tries enable row level security;
revoke all on all tables in schema hindsight from public, anon, authenticated, service_role;

-- What a document takes: its data, and a guess at what the row and its index entries need.
create function hindsight.weight(data bytea) returns bigint language sql immutable set search_path = ''
as $$ select 160 + coalesce(octet_length(data), 0)::bigint $$;

-- Null when all is well. Otherwise 'gone' for an account that is no more, or 'ended' for a session that was signed out: its
-- pass stays valid for up to an hour, so the pass alone proves nothing.
create function hindsight.trouble() returns text language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select from hindsight.accounts a where a.id = auth.uid()) then 'gone'
    when not exists (select from auth.sessions s where s.id::text = auth.jwt() ->> 'session_id' and s.user_id = auth.uid()) then 'ended'
  end
$$;

-- Everything that changed after `p_since`, in order and in portions: `rev` says how far this one goes, `head` how far there
-- is to go. Reviews are large and seldom all needed at once, so they are only announced, and `fetch` brings them.
create function hindsight.pull(p_since bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_trouble text := hindsight.trouble();
  v_me hindsight.accounts;
  v_doc record;
  v_docs jsonb[] := '{}';
  v_size bigint;
  v_total bigint := 0;
  v_rev bigint;
begin
  if v_trouble is not null then return jsonb_build_object('error', v_trouble); end if;
  select * into v_me from hindsight.accounts a where a.id = auth.uid();
  v_rev := v_me.rev;
  for v_doc in
    select * from hindsight.documents d
    -- A device that starts from nothing has no use for deletions.
    where d.account = v_me.id and d.rev > p_since and (p_since > 0 or d.data is not null)
    order by d.rev
  loop
    v_size := case when v_doc.kind = 'review' then 0 else coalesce(octet_length(v_doc.data), 0) end;
    if cardinality(v_docs) = 1000 or (cardinality(v_docs) > 0 and v_total + v_size > 700000) then
      v_rev := (v_docs[cardinality(v_docs)] ->> 'r')::bigint;
      exit;
    end if;
    v_total := v_total + v_size;
    v_docs := v_docs || (jsonb_build_object('k', v_doc.kind, 'i', v_doc.id, 'r', v_doc.rev) || case
      when v_doc.data is null then '{"d": null}'::jsonb
      when v_doc.kind = 'review' then jsonb_build_object('n', octet_length(v_doc.data))
      else jsonb_build_object('d', translate(encode(v_doc.data, 'base64'), E'\n', ''))
    end);
  end loop;
  return jsonb_build_object(
    'docs', to_jsonb(v_docs), 'rev', v_rev, 'head', v_me.rev,
    'name', v_me.name, 'bytes', v_me.bytes, 'most', (select l.account_bytes from hindsight.limits l)
  );
end $$;

-- The data of particular documents, as many as fit into one answer. For the rest the device asks again.
create function hindsight.fetch(p_kind text, p_ids text[]) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_trouble text := hindsight.trouble();
begin
  if v_trouble is not null then return jsonb_build_object('error', v_trouble); end if;
  if cardinality(p_ids) > 100 then raise exception 'Too many at once' using errcode = '22023'; end if;
  return jsonb_build_object('docs', (
    select coalesce(jsonb_agg(jsonb_build_object('i', s.id, 'r', s.rev, 'd', translate(encode(s.data, 'base64'), E'\n', '')) order by s.place), '[]')
    from (
      select d.id, d.rev, d.data, w.place, sum(octet_length(d.data)) over (order by w.place) as so_far, row_number() over (order by w.place) as nr
      from unnest(p_ids) with ordinality w (id, place)
      join hindsight.documents d on d.account = auth.uid() and d.kind = p_kind and d.id = w.id and d.data is not null
    ) s
    where s.so_far <= 700000 or s.nr = 1
  ));
end $$;

-- Takes changes from a device that knows everything up to `p_since`. One that does not has to look first: nothing is written.
create function hindsight.push(p_since bigint, p_changes jsonb) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_trouble text := hindsight.trouble();
  v_me hindsight.accounts;
  v_limits hindsight.limits;
  v_change record;
  v_data bytea;
  v_old bigint;
  v_more bigint;
  v_crowded boolean;
  v_why text;
  v_refused jsonb := '[]';
begin
  if v_trouble is not null then return jsonb_build_object('error', v_trouble); end if;
  -- One device at a time, or two of them could both believe that they were up to date.
  select * into v_me from hindsight.accounts a where a.id = auth.uid() for update;
  if not found then return '{"error": "gone"}'; end if;
  if v_me.rev is distinct from p_since then return jsonb_build_object('error', 'behind', 'head', v_me.rev); end if;
  if jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 500 then
    raise exception 'Not a list of at most 500 changes' using errcode = '22023';
  end if;
  select * into v_limits from hindsight.limits;
  v_crowded := pg_database_size(current_database()) > v_limits.database_bytes;
  for v_change in select c ->> 'k' as kind, c ->> 'i' as id, c ->> 'd' as data from jsonb_array_elements(p_changes) c loop
    v_data := decode(v_change.data, 'base64');
    select hindsight.weight(d.data) into v_old from hindsight.documents d where d.account = v_me.id and d.kind = v_change.kind and d.id = v_change.id;
    -- Nobody else has heard of it, so nobody has to forget it.
    if v_data is null and v_old is null then continue; end if;
    v_more := hindsight.weight(v_data) - coalesce(v_old, 0);
    v_why := case
      when octet_length(v_data) > v_limits.document_bytes then 'large'
      when v_more > 0 and v_me.bytes + v_more > v_limits.account_bytes then 'full'
      when v_more > 0 and v_crowded then 'crowded'
    end;
    if v_why is not null then
      v_refused := v_refused || jsonb_build_object('k', v_change.kind, 'i', v_change.id, 'why', v_why);
      continue;
    end if;
    v_me.rev := v_me.rev + 1;
    v_me.bytes := v_me.bytes + v_more;
    insert into hindsight.documents (account, kind, id, rev, data) values (v_me.id, v_change.kind, v_change.id, v_me.rev, v_data)
    on conflict (account, kind, id) do update set rev = excluded.rev, data = excluded.data;
  end loop;
  update hindsight.accounts a set rev = v_me.rev, bytes = v_me.bytes where a.id = v_me.id;
  return jsonb_build_object('rev', v_me.rev, 'bytes', v_me.bytes, 'refused', v_refused);
end $$;

-- Whether the password was typed within the last ten minutes. A device that was left open must not be enough to take an account over.
create function hindsight.just_signed_in() returns boolean language sql stable set search_path = '' as $$
  select exists (
    select from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]' end) m
    where m ->> 'method' = 'password' and (m ->> 'timestamp')::numeric > extract(epoch from now()) - 600
  )
$$;

-- Another recovery code, of which only the hash comes here.
create function hindsight.change_recovery(p_recovery text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_trouble text := hindsight.trouble();
begin
  if v_trouble is not null then return jsonb_build_object('error', v_trouble); end if;
  if not hindsight.just_signed_in() then return '{"error": "password"}'; end if;
  update hindsight.accounts a set recovery = decode(p_recovery, 'hex') where a.id = auth.uid();
  return '{}';
end $$;

-- From here on for the server function "account" alone, which has a key of its own.

create function hindsight.open_account(p_id uuid, p_name text, p_key text, p_recovery text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  insert into hindsight.accounts (id, name, key, recovery) values (p_id, p_name, p_key, decode(p_recovery, 'hex'));
  return '{}';
exception when unique_violation then return '{"error": "taken"}';
end $$;

-- Who holds a name, and whether another account fits in today.
create function hindsight.look_up(p_key text, p_address text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', (select a.id from hindsight.accounts a where a.key = p_key),
    'recovery', (select encode(a.recovery, 'hex') from hindsight.accounts a where a.key = p_key),
    -- Somebody whose account was never finished, because the server function stopped half way. It would block the name for good.
    'stray', (select u.id from auth.users u where u.email = p_address and u.created_at < now() - interval '2 minutes' and not exists (select from hindsight.accounts a where a.id = u.id)),
    'room', (select count(*) from hindsight.accounts a where a.made > now() - interval '1 day') < (select l.accounts_a_day from hindsight.limits l)
      and pg_database_size(current_database()) < (select l.database_bytes from hindsight.limits l)
  )
$$;

-- Answers with the name it was, so that the function can take the change back.
create function hindsight.rename_account(p_id uuid, p_name text, p_key text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_was hindsight.accounts;
begin
  select * into v_was from hindsight.accounts a where a.id = p_id for update;
  if not found then return '{"error": "gone"}'; end if;
  update hindsight.accounts a set name = p_name, key = p_key where a.id = p_id;
  return jsonb_build_object('name', v_was.name, 'key', v_was.key);
exception when unique_violation then return '{"error": "taken"}';
end $$;

-- What an account is called by now. A device that was signed out knows its id, and perhaps an older name.
create function hindsight.name_of(p_id uuid) returns text language sql stable security definer set search_path = ''
as $$ select a.name from hindsight.accounts a where a.id = p_id $$;

create function hindsight.recover_account(p_id uuid, p_recovery text) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  update hindsight.accounts a set recovery = decode(p_recovery, 'hex') where a.id = p_id;
  return '{}';
end $$;

-- Counts one more try. False once there were more than `p_most` in the same stretch of time.
create function hindsight.allow(p_what text, p_who text, p_seconds integer, p_most integer) returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_times integer;
begin
  delete from hindsight.tries t where t.since < now() - interval '3 days';
  insert into hindsight.tries as t (what, who, since) values (p_what, p_who, to_timestamp(floor(extract(epoch from now()) / p_seconds) * p_seconds))
  on conflict (what, who, since) do update set times = t.times + 1
  returning t.times into v_times;
  return v_times <= p_most;
end $$;

-- The web API shows the functions of the schema "public". These only pass on: they run with the rights of the caller, so
-- whoever may not use the function behind them gets nowhere.
create function public.hindsight_pull(since bigint) returns jsonb language sql stable security invoker set search_path = ''
as $$ select hindsight.pull(since) $$;
create function public.hindsight_fetch(kind text, ids text[]) returns jsonb language sql stable security invoker set search_path = ''
as $$ select hindsight.fetch(kind, ids) $$;
create function public.hindsight_push(since bigint, changes jsonb) returns jsonb language sql volatile security invoker set search_path = ''
as $$ select hindsight.push(since, changes) $$;
create function public.hindsight_recovery(recovery text) returns jsonb language sql volatile security invoker set search_path = ''
as $$ select hindsight.change_recovery(recovery) $$;

create function public.hindsight_open(id uuid, name text, key text, recovery text) returns jsonb language sql volatile security invoker set search_path = ''
as $$ select hindsight.open_account(id, name, key, recovery) $$;
create function public.hindsight_look_up(key text, address text) returns jsonb language sql stable security invoker set search_path = ''
as $$ select hindsight.look_up(key, address) $$;
create function public.hindsight_rename(id uuid, name text, key text) returns jsonb language sql volatile security invoker set search_path = ''
as $$ select hindsight.rename_account(id, name, key) $$;
create function public.hindsight_name_of(id uuid) returns text language sql stable security invoker set search_path = ''
as $$ select hindsight.name_of(id) $$;
create function public.hindsight_recover(id uuid, recovery text) returns jsonb language sql volatile security invoker set search_path = ''
as $$ select hindsight.recover_account(id, recovery) $$;
create function public.hindsight_allow(what text, who text, seconds integer, most integer) returns boolean language sql volatile security invoker set search_path = ''
as $$ select hindsight.allow(what, who, seconds, most) $$;

-- Postgres lets everybody call a new function, and Supabase adds its own roles to that. All of it is taken back first.
revoke all on all functions in schema hindsight from public, anon, authenticated, service_role;
revoke all on function
  public.hindsight_pull(bigint), public.hindsight_fetch(text, text[]), public.hindsight_push(bigint, jsonb), public.hindsight_recovery(text),
  public.hindsight_open(uuid, text, text, text), public.hindsight_look_up(text, text), public.hindsight_rename(uuid, text, text),
  public.hindsight_name_of(uuid), public.hindsight_recover(uuid, text), public.hindsight_allow(text, text, integer, integer)
from public, anon, authenticated, service_role;

grant execute on function
  hindsight.pull(bigint), hindsight.fetch(text, text[]), hindsight.push(bigint, jsonb), hindsight.change_recovery(text),
  public.hindsight_pull(bigint), public.hindsight_fetch(text, text[]), public.hindsight_push(bigint, jsonb), public.hindsight_recovery(text)
to authenticated;
grant execute on function
  hindsight.open_account(uuid, text, text, text), hindsight.look_up(text, text), hindsight.rename_account(uuid, text, text),
  hindsight.name_of(uuid), hindsight.recover_account(uuid, text), hindsight.allow(text, text, integer, integer),
  public.hindsight_open(uuid, text, text, text), public.hindsight_look_up(text, text), public.hindsight_rename(uuid, text, text),
  public.hindsight_name_of(uuid), public.hindsight_recover(uuid, text), public.hindsight_allow(text, text, integer, integer)
to service_role;
