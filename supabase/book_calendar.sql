-- Apply after security_migration.sql and life_book.sql.
begin;

-- A pair alone grants no cycle access. Both identities must be explicitly configured.
create table if not exists public.nexus_cycle_access (
  pair_id uuid primary key,
  owner_id uuid not null unique references public.nexus_members(user_id),
  reader_id uuid not null unique references public.nexus_members(user_id),
  check (owner_id <> reader_id),
  foreign key (owner_id, pair_id) references public.nexus_savings_pair_members(user_id, pair_id),
  foreign key (reader_id, pair_id) references public.nexus_savings_pair_members(user_id, pair_id),
  unique (pair_id, owner_id, reader_id)
);

-- Keep a recipient binding even when hidden, so changing a pair cannot re-share its history.
create table if not exists public.nexus_cycle_starts (
  id uuid primary key default gen_random_uuid(),
  pair_id uuid not null,
  owner_id uuid not null default auth.uid(),
  reader_id uuid not null,
  started_on date not null check (started_on between date '1900-01-01' and date '9999-12-31'),
  shared boolean not null default false,
  unique (owner_id, started_on),
  foreign key (pair_id, owner_id, reader_id)
    references public.nexus_cycle_access(pair_id, owner_id, reader_id)
);

alter table public.nexus_cycle_access enable row level security;
alter table public.nexus_cycle_starts enable row level security;
revoke all on public.nexus_cycle_access, public.nexus_cycle_starts from public, anon, authenticated;
grant select on public.nexus_cycle_access, public.nexus_cycle_starts to authenticated;
grant insert (pair_id, reader_id, started_on), update (shared), delete on public.nexus_cycle_starts to authenticated;

drop policy if exists cycle_assignment on public.nexus_cycle_access;
create policy cycle_assignment on public.nexus_cycle_access for select to authenticated using (
  (select auth.uid()) in (owner_id, reader_id)
  and pair_id in (select p.pair_id from public.nexus_savings_pair_members p)
);
drop policy if exists cycle_visibility on public.nexus_cycle_starts;
create policy cycle_visibility on public.nexus_cycle_starts for select to authenticated using (
  (owner_id = (select auth.uid()) or (shared and reader_id = (select auth.uid())))
  and pair_id in (select p.pair_id from public.nexus_cycle_access p)
);
drop policy if exists cycle_owner on public.nexus_cycle_starts;
create policy cycle_owner on public.nexus_cycle_starts for all to authenticated
  using (owner_id = (select auth.uid()) and pair_id in (select p.pair_id from public.nexus_cycle_access p))
  with check (owner_id = (select auth.uid()) and pair_id in (
    select p.pair_id from public.nexus_cycle_access p where p.owner_id = (select auth.uid())
  ));
drop policy if exists cycle_private_first on public.nexus_cycle_starts;
create policy cycle_private_first on public.nexus_cycle_starts as restrictive for insert to authenticated
  with check (not shared and started_on <= (now() at time zone 'Pacific/Kiritimati')::date);

-- A journal entry can never be shared. Only plans and milestones have a joint scope.
create table if not exists public.nexus_book_entries (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pair_id uuid,
  kind text not null check (kind in ('plan','milestone','note','decision','review','quarter','health','idea')),
  day date not null check (day between date '1900-01-01' and date '9999-12-31'),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  detail text not null default '' check (char_length(detail) <= 1500),
  done boolean not null default false,
  revision integer not null default 0,
  check (pair_id is null or kind in ('plan','milestone')),
  check (kind in ('plan','quarter') or not done),
  foreign key (owner_id,pair_id) references public.nexus_savings_pair_members(user_id,pair_id)
);
create index if not exists book_by_day on public.nexus_book_entries(owner_id, day);
create index if not exists book_pair_by_day on public.nexus_book_entries(pair_id, day) where pair_id is not null;
drop trigger if exists book_revision on public.nexus_book_entries;
create trigger book_revision before update on public.nexus_book_entries
  for each row execute function public.nexus_touch_life_chapter();
alter table public.nexus_book_entries enable row level security;
revoke all on public.nexus_book_entries from public, anon, authenticated;
grant select, delete on public.nexus_book_entries to authenticated;
grant insert (id, pair_id, kind, day, title, detail), update (day, title, detail, done)
  on public.nexus_book_entries to authenticated;
drop policy if exists book_owner on public.nexus_book_entries;
create policy book_owner on public.nexus_book_entries for all to authenticated using (
  owner_id = (select auth.uid()) and exists (select 1 from public.nexus_members)
) with check (
  owner_id = (select auth.uid()) and exists (select 1 from public.nexus_members)
  and (pair_id is null or pair_id in (select p.pair_id from public.nexus_savings_pair_members p))
);
drop policy if exists book_pair on public.nexus_book_entries;
create policy book_pair on public.nexus_book_entries for select to authenticated using (
  pair_id in (select p.pair_id from public.nexus_savings_pair_members p)
);

-- Each person sets their own monthly ceilings for the expenses visible in the account.
create table if not exists public.nexus_month_limits (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month_start date not null check (isfinite(month_start) and extract(day from month_start) = 1),
  scope text not null check (scope in ('private','shared')),
  limit_kopeks integer not null check (limit_kopeks between 1 and 1000000000),
  primary key (owner_id, month_start, scope)
);
alter table public.nexus_month_limits enable row level security;
revoke all on public.nexus_month_limits from public, anon, authenticated;
grant select, delete, insert (month_start, scope, limit_kopeks), update (limit_kopeks)
  on public.nexus_month_limits to authenticated;
drop policy if exists limit_owner on public.nexus_month_limits;
create policy limit_owner on public.nexus_month_limits for all to authenticated
  using (owner_id = (select auth.uid()) and exists (select 1 from public.nexus_members))
  with check (owner_id = (select auth.uid()) and exists (select 1 from public.nexus_members));

commit;
