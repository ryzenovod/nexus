-- =========================================================
-- NEXUS COUPLE LIFE OS // DATABASE MIGRATION SCRIPT
-- Egor & Anya Moscow Life OS (Offline-First + Supabase Sync)
-- Run this script in your Supabase Project -> SQL Editor
-- =========================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Tasks Table (Command Center & Inbox)
CREATE TABLE IF NOT EXISTS nexus_tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT,
  completed BOOLEAN DEFAULT FALSE,
  bracket_color TEXT NOT NULL DEFAULT 'active',
  category TEXT NOT NULL DEFAULT '📦 Для дома!',
  room TEXT DEFAULT 'Все',
  assignee TEXT NOT NULL DEFAULT 'together',
  date TEXT NOT NULL DEFAULT 'inbox',
  is_overdue BOOLEAN DEFAULT FALSE,
  is_regular BOOLEAN DEFAULT FALSE,
  regular_period TEXT,
  is_hub BOOLEAN DEFAULT FALSE,
  subtask_count INTEGER DEFAULT 0,
  price NUMERIC,
  link TEXT,
  tags TEXT[],
  "order" INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Wishlist & Household Purchases Table («Берем или нет?»)
CREATE TABLE IF NOT EXISTS nexus_wishlist (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  estimated_price NUMERIC DEFAULT 0,
  link TEXT,
  notes TEXT,
  egor_vote TEXT,
  anya_vote TEXT,
  status TEXT DEFAULT 'pending',
  added_by TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Finance Transactions
CREATE TABLE IF NOT EXISTS nexus_finances (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  title TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  type TEXT NOT NULL DEFAULT 'expense',
  category TEXT NOT NULL,
  paid_by TEXT NOT NULL,
  split_ratio TEXT NOT NULL DEFAULT '50/50',
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Study & Work Items (HSE, RUDN, Ya-Profi)
CREATE TABLE IF NOT EXISTS nexus_study_work (
  id TEXT PRIMARY KEY,
  space TEXT NOT NULL,
  "user" TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  course_or_project TEXT,
  status TEXT NOT NULL DEFAULT 'backlog',
  priority TEXT NOT NULL DEFAULT 'medium',
  deadline TEXT,
  timezone_note TEXT,
  tags TEXT[],
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Account isolation and expense register
-- NEXUS account isolation and explicit pairs for shared expenses and savings.
begin;

create table if not exists public.nexus_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.nexus_members enable row level security;

-- Legacy mixed-scope rows have no verified owner. Keep them available to the
-- database administrator for explicit review, never to the browser API.
do $nexus$
declare t text;
declare p record;
begin
  foreach t in array array['nexus_members','nexus_tasks','nexus_wishlist','nexus_finances','nexus_study_work','nexus_sync']
  loop
    if to_regclass(format('public.%I', t)) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    for p in select attname from pg_attribute
      where attrelid = to_regclass(format('public.%I', t)) and attnum > 0 and not attisdropped
    loop
      execute format('revoke all (%I) on public.%I from public, anon, authenticated', p.attname, t);
    end loop;
  end loop;
end
$nexus$;

grant select on public.nexus_members to authenticated;
create policy nexus_members_self_read on public.nexus_members
  for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.nexus_savings_pair_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  pair_id uuid not null,
  seat smallint not null check (seat in (1, 2)),
  unique (pair_id, seat),
  unique (user_id, pair_id)
);

alter table public.nexus_savings_pair_members enable row level security;
revoke all on public.nexus_savings_pair_members from public, anon, authenticated;
grant select on public.nexus_savings_pair_members to authenticated;

drop policy if exists nexus_savings_pair_self on public.nexus_savings_pair_members;
create policy nexus_savings_pair_self on public.nexus_savings_pair_members
  for select to authenticated using (
    user_id = (select auth.uid())
    and exists (select 1 from public.nexus_members m where m.user_id = (select auth.uid()))
  );

create table if not exists public.nexus_expenses (
  id uuid primary key,
  -- First scenario: the member who paid creates the record.
  paid_by uuid not null default auth.uid() references auth.users(id),
  scope text not null default 'private' check (scope in ('private', 'shared')),
  spent_on date not null check (isfinite(spent_on)),
  amount_kopeks integer not null check (amount_kopeks between 1 and 1000000000),
  category text not null check (category in ('Продукты', 'Дом', 'Транспорт', 'Другое')),
  description text not null check (char_length(btrim(description)) between 1 and 120)
);

-- Existing shared expenses have no confirmed pair. Do not assign them retrospectively.
alter table public.nexus_expenses add column if not exists pair_id uuid;
create or replace function public.nexus_expense_pair()
returns trigger language plpgsql set search_path = pg_catalog as $$
begin
  if new.scope = 'shared' then
    select p.pair_id into new.pair_id from public.nexus_savings_pair_members p
      where p.user_id = auth.uid();
  else
    new.pair_id := null;
  end if;
  return new;
end;
$$;
drop trigger if exists nexus_expense_assign_pair on public.nexus_expenses;
create trigger nexus_expense_assign_pair before insert on public.nexus_expenses
  for each row execute function public.nexus_expense_pair();

alter table public.nexus_expenses enable row level security;
revoke all on public.nexus_expenses from public, anon, authenticated;
grant select, delete on public.nexus_expenses to authenticated;
grant insert (id, scope, spent_on, amount_kopeks, category, description) on public.nexus_expenses to authenticated;
grant update (spent_on, amount_kopeks, category, description) on public.nexus_expenses to authenticated;

drop policy if exists nexus_expense_read on public.nexus_expenses;
create policy nexus_expense_read on public.nexus_expenses for select to authenticated
  using (
    exists (select 1 from public.nexus_members where user_id = (select auth.uid()))
    and (paid_by = (select auth.uid()) or (
      scope = 'shared' and pair_id in (select p.pair_id from public.nexus_savings_pair_members p)
    ))
  );

drop policy if exists nexus_expense_create on public.nexus_expenses;
create policy nexus_expense_create on public.nexus_expenses for insert to authenticated
  with check (
    exists (select 1 from public.nexus_members where user_id = (select auth.uid()))
    and paid_by = (select auth.uid())
    and (scope = 'private' or pair_id in (select p.pair_id from public.nexus_savings_pair_members p))
  );

drop policy if exists nexus_expense_edit on public.nexus_expenses;
create policy nexus_expense_edit on public.nexus_expenses for update to authenticated
  using (
    exists (select 1 from public.nexus_members where user_id = (select auth.uid()))
    and paid_by = (select auth.uid())
  )
  with check (
    exists (select 1 from public.nexus_members where user_id = (select auth.uid()))
    and paid_by = (select auth.uid())
  );

drop policy if exists nexus_expense_remove on public.nexus_expenses;
create policy nexus_expense_remove on public.nexus_expenses for delete to authenticated
  using (
    exists (select 1 from public.nexus_members where user_id = (select auth.uid()))
    and paid_by = (select auth.uid())
  );

commit;
