-- rolling-report only (rr_ objects). Applied to foil-production as migration rr_security_hardening.
create table public.rr_secrets (id int primary key default 1 check (id = 1), join_code text not null);
insert into public.rr_secrets(join_code) values (upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)));
alter table public.rr_secrets enable row level security;
revoke all on public.rr_secrets from anon, authenticated;
comment on table public.rr_secrets is 'OWNER: GitHub samsakian4/rolling-report (NOT foil-production). Company sign-up code. Do not alter or drop from another app.';

create function public.rr_join_code(p_new boolean default false) returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not exists(select 1 from public.rr_profiles where id = auth.uid() and is_owner and active) then raise exception 'forbidden'; end if;
  if p_new then update public.rr_secrets set join_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)) where id = 1; end if;
  select join_code into c from public.rr_secrets where id = 1;
  return c;
end $$;
revoke execute on function public.rr_join_code(boolean) from public, anon;
grant execute on function public.rr_join_code(boolean) to authenticated;

drop function public.rr_register_profile(text, text, text);
create function public.rr_register_profile(p_first text, p_last text, p_code text, p_join text) returns public.rr_profiles
language plpgsql security definer set search_path = '' as $$
declare r public.rr_profiles; uid uuid := auth.uid(); mail text;
begin
  if uid is null then raise exception 'not authenticated'; end if;
  select * into r from public.rr_profiles where id = uid;
  if found then return r; end if;
  if not exists(select 1 from public.rr_secrets where join_code = upper(trim(p_join))) then raise exception 'invalid_join'; end if;
  select email into mail from auth.users where id = uid;
  insert into public.rr_profiles(id, first_name, last_name, personnel_code, email, role, active)
  values (uid, trim(p_first), trim(p_last), trim(p_code), mail, 'operator', true) returning * into r;
  return r;
end $$;
revoke execute on function public.rr_register_profile(text, text, text, text) from public, anon;
grant execute on function public.rr_register_profile(text, text, text, text) to authenticated;

alter table public.rr_profiles add constraint rr_profiles_len check (length(first_name) <= 60 and length(last_name) <= 60 and length(personnel_code) <= 30);
alter table public.rr_entries add column received_at timestamptz not null default now();
alter table public.rr_entries add constraint rr_data_shape check (jsonb_typeof(data) = 'object' and pg_column_size(data) < 8000);
alter table public.rr_entries add constraint rr_thickness_order check (
  case when data->>'in_thickness' ~ '^[0-9]+(\.[0-9]+)?$' and data->>'out_thickness' ~ '^[0-9]+(\.[0-9]+)?$'
  then (data->>'in_thickness')::numeric >= (data->>'out_thickness')::numeric else true end);

drop policy rr_settings_write on public.rr_settings;
revoke update on public.rr_settings from authenticated;

create or replace function public.rr_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare b record; t timestamptz; deadline timestamptz; boss boolean := auth.uid() is null or public.rr_my_role() = 'manager';
begin
  if tg_op = 'INSERT' then
    new.received_at := now();
    if boss then return new; end if;
    -- a re-sync of an existing own record is judged by the update rules
    if exists(select 1 from public.rr_entries where id = new.id and user_id = auth.uid()) then return new; end if;
    select * into b from public.rr_shift_bounds(new.report_date, new.shift);
    if b.starts is null or new.created_at < b.starts - interval '10 minutes' or new.created_at > b.ends + interval '20 minutes'
       or new.created_at > now() + interval '10 minutes' or new.created_at < now() - interval '72 hours' then raise exception 'rr_window'; end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id; new.created_at := old.created_at; new.received_at := old.received_at;
    if boss then new.updated_at := now(); return new; end if;
  elsif boss then return old;
  end if;
  select * into b from public.rr_shift_bounds(old.report_date, old.shift);
  deadline := least(old.created_at + interval '6 hours', b.ends + interval '20 minutes');
  if tg_op = 'DELETE' then
    if now() > deadline then raise exception 'rr_window'; end if;
    return old;
  end if;
  if (new.report_date, new.shift, new.machine, new.kind, new.data) is not distinct from (old.report_date, old.shift, old.machine, old.kind, old.data) then
    new.updated_at := old.updated_at; return new;
  end if;
  t := case when new.updated_at is distinct from old.updated_at then new.updated_at else now() end;
  -- never overwrite a newer correction (for example by a manager)
  if t < old.updated_at then raise exception 'rr_stale'; end if;
  if new.report_date <> old.report_date or new.shift <> old.shift or t < old.created_at or t > deadline
     or t > now() + interval '10 minutes' or now() > deadline + interval '72 hours' then raise exception 'rr_window'; end if;
  new.updated_at := t;
  return new;
end $$;

-- migration rr_data_values: report values must be plain text or numbers
alter table public.rr_entries add constraint rr_data_scalar check (not jsonb_path_exists(data, 'strict $.* ? (@.type() != "string" && @.type() != "number")'));
revoke execute on function public.rr_touch() from public, anon, authenticated;
