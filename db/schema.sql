create table public.profiles (
  id uuid primary key references neon_auth."user"(id) on delete cascade,
  first_name text not null check (length(trim(first_name)) > 0),
  last_name text not null check (length(trim(last_name)) > 0),
  personnel_code text not null unique check (length(trim(personnel_code)) > 0),
  email text not null,
  role text not null default 'operator' check (role in ('operator','manager')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default (auth.user_id()::uuid) references public.profiles(id),
  report_date date not null,
  shift text not null check (shift in ('morning','evening','night')),
  machine text not null check (machine in ('Q2','Q3','Q4','Q5','D1','D2')),
  kind text not null default 'production' check (kind in ('production','stop')),
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mill_pass_required check (kind <> 'production' or machine not like 'Q%' or coalesce(data->>'pass','') in ('middle','final'))
);
create index entries_date_idx on public.entries(report_date, shift, machine);
create table public.settings (
  id int primary key default 1 check (id = 1),
  shifts jsonb not null
);
insert into public.settings(shifts) values ('{"morning":["07:00","15:00"],"evening":["15:00","23:00"],"night":["19:00","07:00"]}');

create function public.my_role() returns text language sql stable security definer set search_path = '' as
$$ select role from public.profiles where id = auth.user_id()::uuid and active $$;

create function public.register_profile(p_first text, p_last text, p_code text) returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare r public.profiles; uid uuid := auth.user_id()::uuid; mail text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into r from public.profiles where id = uid;
  if found then return r; end if;
  select email into mail from neon_auth."user" where id = uid;
  perform pg_advisory_xact_lock(421);
  insert into public.profiles(id, first_name, last_name, personnel_code, email, role)
  values (uid, trim(p_first), trim(p_last), trim(p_code), mail,
    case when exists(select 1 from public.profiles) then 'operator' else 'manager' end)
  returning * into r;
  return r;
end $$;

create function public.set_user(p_id uuid, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.my_role() is distinct from 'manager' then raise exception 'forbidden'; end if;
  if p_id = auth.user_id()::uuid then raise exception 'cannot change own access'; end if;
  update public.profiles set role = p_role, active = p_active where id = p_id;
end $$;

create function public.touch() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
create trigger entries_touch before update on public.entries for each row execute function public.touch();

alter table public.profiles enable row level security;
alter table public.entries enable row level security;
alter table public.settings enable row level security;

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.user_id()::uuid or public.my_role() = 'manager');
create policy entries_read on public.entries for select to authenticated
  using ((user_id = auth.user_id()::uuid and public.my_role() is not null) or public.my_role() = 'manager');
create policy entries_insert on public.entries for insert to authenticated
  with check (user_id = auth.user_id()::uuid and public.my_role() is not null);
create policy entries_update on public.entries for update to authenticated
  using (user_id = auth.user_id()::uuid and public.my_role() is not null)
  with check (user_id = auth.user_id()::uuid);
create policy entries_delete on public.entries for delete to authenticated
  using ((user_id = auth.user_id()::uuid and public.my_role() is not null) or public.my_role() = 'manager');
create policy settings_read on public.settings for select to authenticated using (true);
create policy settings_write on public.settings for update to authenticated
  using (public.my_role() = 'manager') with check (public.my_role() = 'manager');

revoke all on public.profiles, public.entries, public.settings from anonymous, authenticated;
grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.entries to authenticated;
grant select, update on public.settings to authenticated;
revoke execute on function public.register_profile(text,text,text), public.set_user(uuid,text,boolean), public.my_role() from public;
grant execute on function public.register_profile(text,text,text), public.set_user(uuid,text,boolean), public.my_role() to authenticated;
