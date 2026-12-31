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
