-- 오늘 받은 하루: 계정과 동기화 스키마.
-- Supabase 대시보드 SQL Editor에 통째로 붙여 넣고 한 번 실행한다. 다시 실행해도 안전하다.
--
-- 항목(entry) 하나 = 하루(d:YYYY-MM-DD), 이달 목표(m:YYYY-MM), 올해 목표(y:YYYY), 이번 주 목표(w:월요일 YYYY-MM-DD), 설정(s).
-- data = { "v": {칸: 값 | null}, "t": {칸: 밀리초} }. 칸마다 더 늦게 고친 쪽이 이기고, null은 지운 칸이다.
-- 서버는 칸 이름과 시각만 비교하고 값은 해석하지 않는다(나중에 값을 암호화해도 그대로 동작).

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own" on public.profiles for select to authenticated using ((select auth.uid()) = id);
-- 요금제는 사용자가 바꿀 수 없다. 쓰기 정책을 두지 않고 권한도 거둔다(나중에 결제 웹훅이 service role로 바꾼다).
revoke insert, update, delete on public.profiles from anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.is_pro() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = (select auth.uid()) and plan = 'pro')
$$;

create table if not exists public.entries (
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (key ~ '^(d:\d{4}-\d{2}-\d{2}|m:\d{4}-\d{2}|y:\d{4}|w:\d{4}-\d{2}-\d{2}|s)$'),
  data jsonb not null default '{"v": {}, "t": {}}',
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_id, key),
  check (octet_length(data::text) < 20000)
);
create index if not exists entries_user_updated on public.entries (user_id, updated_at);
alter table public.entries enable row level security;
drop policy if exists "entries: read own (pro)" on public.entries;
create policy "entries: read own (pro)" on public.entries for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_pro()));
-- 쓰기는 merge_entries로만 한다.
revoke insert, update, delete on public.entries from anon, authenticated;

-- items = [{ "key": "...", "v": {...}, "t": {...} }, ...]
-- 칸마다 들어온 시각이 더 늦을 때만 바꾼다. 바뀐 항목만 updated_at을 새로 찍는다.
create or replace function public.merge_entries(items jsonb) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  stamp timestamptz := clock_timestamp();
  it jsonb;
  k text;
  cur jsonb;
  f text;
  inc_t bigint;
  changed boolean;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  if not public.is_pro() then
    raise exception 'sync requires the pro plan' using errcode = '42501';
  end if;
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items) > 500 then
    raise exception 'items must be an array of at most 500 entries' using errcode = '22023';
  end if;

  for it in select value from jsonb_array_elements(items) loop
    k := it ->> 'key';
    if k is null or k !~ '^(d:\d{4}-\d{2}-\d{2}|m:\d{4}-\d{2}|y:\d{4}|w:\d{4}-\d{2}-\d{2}|s)$'
       or jsonb_typeof(it -> 't') is distinct from 'object'
       or jsonb_typeof(it -> 'v') is distinct from 'object' then
      raise exception 'bad entry %', left(coalesce(k, '?'), 40) using errcode = '22023';
    end if;

    -- 같은 항목을 두 기기가 동시에 올려도 하나씩 차례로 합쳐지게 줄을 먼저 만들고 잠근다.
    insert into public.entries (user_id, key) values (uid, k) on conflict (user_id, key) do nothing;
    select data into cur from public.entries where user_id = uid and key = k for update;

    changed := false;
    for f in select jsonb_object_keys(it -> 't') loop
      if jsonb_typeof(it -> 't' -> f) is distinct from 'number' then
        raise exception 'bad stamp for %', left(f, 40) using errcode = '22023';
      end if;
      inc_t := (it -> 't' ->> f)::bigint;
      if inc_t > coalesce((cur -> 't' ->> f)::bigint, -1) then
        cur := jsonb_set(cur, array['v', f], coalesce(it -> 'v' -> f, 'null'::jsonb));
        cur := jsonb_set(cur, array['t', f], to_jsonb(inc_t));
        changed := true;
      end if;
    end loop;

    if changed then
      update public.entries set data = cur, updated_at = stamp where user_id = uid and key = k;
    end if;
  end loop;
  return stamp;
end $$;
revoke all on function public.merge_entries(jsonb) from public, anon;
grant execute on function public.merge_entries(jsonb) to authenticated;
revoke all on function public.is_pro() from public, anon;
grant execute on function public.is_pro() to authenticated;

-- 앱의 "계정 삭제". 로그인한 본인 계정을 지운다. profiles와 entries는 on delete cascade로 함께 지워진다.
-- 스토어 정책(앱에서 만든 계정은 앱에서 지울 수 있어야 함) 때문에 둔다. 2026-12-08 추가.
create or replace function public.delete_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  delete from auth.users where id = (select auth.uid());
end $$;
revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
