-- Shared Supabase project: foil-production (iejlvamdxbapveeiihoi).
-- This repo owns ONLY objects prefixed rr_. Never touch other tables from here.

create table public.rr_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null check (length(trim(first_name)) > 0),
  last_name text not null check (length(trim(last_name)) > 0),
  personnel_code text not null unique check (length(trim(personnel_code)) > 0),
  email text not null,
  role text not null default 'operator' check (role in ('operator','manager')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.rr_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.rr_profiles(id),
  report_date date not null,
  shift text not null check (shift in ('morning','evening','night')),
  machine text not null check (machine in ('Q2','Q3','Q4','Q5','D1','D2')),
  kind text not null default 'production' check (kind in ('production','stop')),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rr_mill_pass_required check (kind <> 'production' or machine not like 'Q%' or coalesce(data->>'pass','') in ('middle','final'))
);
create index rr_entries_date_idx on public.rr_entries(report_date, shift, machine);
create table public.rr_settings (
  id int primary key default 1 check (id = 1),
  shifts jsonb not null
);
insert into public.rr_settings(shifts) values ('{"morning":["07:00","15:00"],"evening":["15:00","23:00"],"night":["19:00","07:00"]}');

create function public.rr_my_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.rr_profiles where id = auth.uid() and active $$;

create function public.rr_register_profile(p_first text, p_last text, p_code text) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare r public.rr_profiles; uid uuid := auth.uid(); mail text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into r from public.rr_profiles where id = uid;
  if found then return r; end if;
  select email into mail from auth.users where id = uid;
  perform pg_advisory_xact_lock(421);
  insert into public.rr_profiles(id, first_name, last_name, personnel_code, email, role)
  values (uid, trim(p_first), trim(p_last), trim(p_code), mail,
    case when exists(select 1 from public.profiles) then 'operator' else 'manager' end)
  returning * into r;
  return r;
end $$;

create function public.rr_set_user(p_id uuid, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.rr_my_role() is distinct from 'manager' then raise exception 'forbidden'; end if;
  if p_id = auth.uid() then raise exception 'cannot change own access'; end if;
  update public.rr_profiles set role = p_role, active = p_active where id = p_id;
end $$;

create function public.rr_touch() returns trigger language plpgsql set search_path = '' as $$ begin new.updated_at = now(); return new; end $$;
create trigger rr_entries_touch before update on public.rr_entries for each row execute function public.rr_touch();

alter table public.rr_profiles enable row level security;
alter table public.rr_entries enable row level security;
alter table public.rr_settings enable row level security;

create policy rr_profiles_read on public.rr_profiles for select to authenticated
  using (id = auth.uid() or public.rr_my_role() = 'manager');
create policy rr_entries_read on public.rr_entries for select to authenticated
  using ((user_id = auth.uid() and public.rr_my_role() is not null) or public.rr_my_role() = 'manager');
create policy rr_entries_insert on public.rr_entries for insert to authenticated
  with check (user_id = auth.uid() and public.rr_my_role() is not null);
create policy rr_entries_update on public.rr_entries for update to authenticated
  using (user_id = auth.uid() and public.rr_my_role() is not null)
  with check (user_id = auth.uid());
create policy rr_entries_delete on public.rr_entries for delete to authenticated
  using ((user_id = auth.uid() and public.rr_my_role() is not null) or public.rr_my_role() = 'manager');
create policy rr_settings_read on public.rr_settings for select to authenticated using (public.rr_my_role() is not null);
create policy rr_settings_write on public.rr_settings for update to authenticated
  using (public.rr_my_role() = 'manager') with check (public.rr_my_role() = 'manager');

revoke all on public.rr_profiles, public.rr_entries, public.rr_settings from anon, authenticated;
grant select on public.rr_profiles to authenticated;
grant select, insert, update, delete on public.rr_entries to authenticated;
grant select, update on public.rr_settings to authenticated;
revoke execute on function public.rr_register_profile(text,text,text), public.rr_set_user(uuid,text,boolean), public.rr_my_role() from public, anon;
grant execute on function public.rr_register_profile(text,text,text), public.rr_set_user(uuid,text,boolean), public.rr_my_role() to authenticated;

comment on table public.rr_profiles is 'OWNER: GitHub samsakian4/rolling-report (NOT foil-production). Do not alter, truncate or drop from another app.';
comment on table public.rr_entries is 'OWNER: GitHub samsakian4/rolling-report (NOT foil-production). Do not alter, truncate or drop from another app.';
comment on table public.rr_settings is 'OWNER: GitHub samsakian4/rolling-report (NOT foil-production). Do not alter, truncate or drop from another app.';

-- 2026-12-30: registration now needs manager approval (public.foil_members belongs to foil-production-alborz)
create or replace function public.rr_register_profile(p_first text, p_last text, p_code text) returns public.rr_profiles
language plpgsql security definer set search_path = '' as $$
declare r public.rr_profiles; uid uuid := auth.uid(); mail text; boss boolean;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into r from public.rr_profiles where id = uid;
  if found then return r; end if;
  select email into mail from auth.users where id = uid;
  perform pg_advisory_xact_lock(421);
  boss := exists(select 1 from public.foil_members where user_id = uid)
          and not exists(select 1 from public.rr_profiles where role = 'manager');
  insert into public.rr_profiles(id, first_name, last_name, personnel_code, email, role, active)
  values (uid, trim(p_first), trim(p_last), trim(p_code), mail, case when boss then 'manager' else 'operator' end, boss)
  returning * into r;
  return r;
end $$;

-- 2026-12-30: manager invite codes (migration rr_manager_invites)
alter table public.rr_profiles add column is_owner boolean not null default false;
update public.rr_profiles set is_owner = true where id = (select id from public.rr_profiles where role = 'manager' order by created_at limit 1);
create table public.rr_invites (
  id uuid primary key default gen_random_uuid(),
  code_hash bytea not null unique,
  created_by uuid not null references public.rr_profiles(id),
  expires_at timestamptz not null default now() + interval '20 minutes',
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz
);
alter table public.rr_invites enable row level security;
revoke all on public.rr_invites from anon, authenticated;
comment on table public.rr_invites is 'OWNER: GitHub samsakian4/rolling-report (NOT foil-production). Do not alter, truncate or drop from another app.';

create function public.rr_create_invite() returns json language plpgsql security definer set search_path = '' as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)); exp timestamptz := now() + interval '20 minutes';
begin
  if not exists(select 1 from public.rr_profiles where id = auth.uid() and is_owner and active) then raise exception 'forbidden'; end if;
  delete from public.rr_invites where used_at is null;
  insert into public.rr_invites(code_hash, created_by, expires_at) values (sha256(convert_to(c, 'utf8')), auth.uid(), exp);
  return json_build_object('code', c, 'expires_at', exp);
end $$;

create function public.rr_register_manager(p_first text, p_last text, p_code text, p_invite text) returns public.rr_profiles
language plpgsql security definer set search_path = '' as $$
declare r public.rr_profiles; uid uuid := auth.uid(); mail text; inv uuid;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into r from public.rr_profiles where id = uid;
  if r.role = 'manager' then return r; end if;
  update public.rr_invites set used_by = uid, used_at = now()
    where code_hash = sha256(convert_to(upper(trim(p_invite)), 'utf8')) and used_at is null and expires_at > now()
    returning id into inv;
  if inv is null then raise exception 'invalid_invite'; end if;
  if r.id is not null then
    update public.rr_profiles set role = 'manager', active = true where id = uid returning * into r;
  else
    select email into mail from auth.users where id = uid;
    insert into public.rr_profiles(id, first_name, last_name, personnel_code, email, role, active)
    values (uid, trim(p_first), trim(p_last), trim(p_code), mail, 'manager', true) returning * into r;
  end if;
  return r;
end $$;

create or replace function public.rr_set_user(p_id uuid, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.rr_profiles; him public.rr_profiles;
begin
  select * into me from public.rr_profiles where id = auth.uid() and active;
  select * into him from public.rr_profiles where id = p_id;
  if me.role is distinct from 'manager' or him.id is null then raise exception 'forbidden'; end if;
  if him.id = me.id or him.is_owner then raise exception 'cannot change this account'; end if;
  if not me.is_owner and (him.role <> 'operator' or p_role <> 'operator') then raise exception 'forbidden'; end if;
  update public.rr_profiles set role = p_role, active = p_active where id = p_id;
end $$;

revoke execute on function public.rr_create_invite(), public.rr_register_manager(text,text,text,text) from public, anon;
grant execute on function public.rr_create_invite(), public.rr_register_manager(text,text,text,text) to authenticated;
