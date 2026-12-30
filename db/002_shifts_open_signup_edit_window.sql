-- rolling-report only (rr_ objects + is_foil_member, narrowed so open sign-up does not open the foil tables)
update public.rr_settings set shifts = '{"morning":["07:00","19:00"],"night":["19:00","07:00"]}' where id = 1;
update public.rr_profiles set active = true where not active;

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
  values (uid, trim(p_first), trim(p_last), trim(p_code), mail, case when boss then 'manager' else 'operator' end, true)
  returning * into r;
  return r;
end $$;

create or replace function public.is_foil_member() returns boolean language sql stable security definer set search_path = '' as
$$ select exists(select 1 from public.foil_members where user_id = auth.uid())
   or exists(select 1 from public.rr_profiles where id = auth.uid() and active and role = 'manager') $$;

-- author names for shift and coil history (no e-mail or personnel code)
create function public.rr_names() returns table(id uuid, first_name text, last_name text)
language sql stable security definer set search_path = '' as
$$ select p.id, p.first_name, p.last_name from public.rr_profiles p where public.rr_my_role() is not null $$;
revoke execute on function public.rr_names() from public, anon;
grant execute on function public.rr_names() to authenticated;

create function public.rr_shift_bounds(d date, s text, out starts timestamptz, out ends timestamptz)
language sql stable security definer set search_path = '' as
$$ select (d + (x.shifts->s->>0)::time) at time zone 'Asia/Tehran',
          (d + (x.shifts->s->>1)::time + case when (x.shifts->s->>1)::time <= (x.shifts->s->>0)::time then interval '1 day' else interval '0' end) at time zone 'Asia/Tehran'
   from public.rr_settings x where x.id = 1 $$;
revoke execute on function public.rr_shift_bounds(date, text) from public, anon, authenticated;

-- Operators: record during the shift (+20 min); change for 6 hours, never later than shift end + 20 min.
-- created_at / updated_at are the phone's clock, so offline records sync later with their real time.
create function public.rr_guard() returns trigger language plpgsql security definer set search_path = '' as $$
declare b record; t timestamptz; deadline timestamptz;
begin
  if auth.uid() is null or public.rr_my_role() = 'manager' then
    if tg_op = 'DELETE' then return old; end if;
    if tg_op = 'UPDATE' then new.user_id := old.user_id; new.created_at := old.created_at; new.updated_at := now(); end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    select * into b from public.rr_shift_bounds(new.report_date, new.shift);
    if b.starts is null or new.created_at < b.starts - interval '10 minutes' or new.created_at > b.ends + interval '20 minutes'
       or new.created_at > now() + interval '10 minutes' then raise exception 'rr_window'; end if;
    return new;
  end if;
  select * into b from public.rr_shift_bounds(old.report_date, old.shift);
  deadline := least(old.created_at + interval '6 hours', b.ends + interval '20 minutes');
  if tg_op = 'DELETE' then
    if now() > deadline then raise exception 'rr_window'; end if;
    return old;
  end if;
  new.user_id := old.user_id; new.created_at := old.created_at;
  -- a repeated sync of an unchanged record is always accepted
  if (new.report_date, new.shift, new.machine, new.kind, new.data) is not distinct from (old.report_date, old.shift, old.machine, old.kind, old.data) then
    new.updated_at := old.updated_at; return new;
  end if;
  t := case when new.updated_at is distinct from old.updated_at then new.updated_at else now() end;
  if new.report_date <> old.report_date or new.shift <> old.shift or t > deadline or t > now() + interval '10 minutes' then raise exception 'rr_window'; end if;
  new.updated_at := t;
  return new;
end $$;
revoke execute on function public.rr_guard() from public, anon, authenticated;
drop trigger rr_entries_touch on public.rr_entries;
create trigger rr_entries_guard before insert or update or delete on public.rr_entries for each row execute function public.rr_guard();

drop policy rr_entries_read on public.rr_entries;
create policy rr_entries_read on public.rr_entries for select to authenticated using (public.rr_my_role() is not null);
create policy rr_entries_manager_update on public.rr_entries for update to authenticated
  using (public.rr_my_role() = 'manager') with check (public.rr_my_role() = 'manager');
create index rr_entries_coil_idx on public.rr_entries ((data->>'coil'));
