begin;

create table if not exists public.nexus_savings_goals (
  id uuid primary key,
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pair_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 100),
  target_kopeks integer not null check (target_kopeks between 1 and 1000000000),
  created_at timestamptz not null default now(),
  foreign key (owner_id, pair_id) references public.nexus_savings_pair_members (user_id, pair_id)
);

create table if not exists public.nexus_savings_entries (
  id uuid primary key,
  goal_id uuid not null references public.nexus_savings_goals(id) on delete cascade,
  contributed_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  amount_kopeks integer not null check (amount_kopeks between 1 and 1000000000),
  created_at timestamptz not null default now()
);

create index if not exists nexus_savings_entries_goal_date
  on public.nexus_savings_entries (goal_id, created_at desc, id desc);

alter table public.nexus_savings_goals enable row level security;
alter table public.nexus_savings_entries enable row level security;

revoke all on public.nexus_savings_goals, public.nexus_savings_entries
  from public, anon, authenticated;
grant select on public.nexus_savings_goals to authenticated;
grant insert (id, pair_id, title, target_kopeks), update (title, target_kopeks)
  on public.nexus_savings_goals to authenticated;
grant select, delete on public.nexus_savings_entries to authenticated;
grant insert (id, goal_id, amount_kopeks) on public.nexus_savings_entries to authenticated;

drop policy if exists nexus_savings_goal_read on public.nexus_savings_goals;
create policy nexus_savings_goal_read on public.nexus_savings_goals
  for select to authenticated using (
    exists (select 1 from public.nexus_members m where m.user_id = (select auth.uid()))
    and (
      (pair_id is null and owner_id = (select auth.uid()))
      or pair_id in (select p.pair_id from public.nexus_savings_pair_members p)
    )
  );

drop policy if exists nexus_savings_goal_create on public.nexus_savings_goals;
create policy nexus_savings_goal_create on public.nexus_savings_goals
  for insert to authenticated with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.nexus_members m where m.user_id = (select auth.uid()))
    and (pair_id is null or pair_id in (select p.pair_id from public.nexus_savings_pair_members p))
  );

drop policy if exists nexus_savings_goal_edit on public.nexus_savings_goals;
create policy nexus_savings_goal_edit on public.nexus_savings_goals
  for update to authenticated using (
    owner_id = (select auth.uid())
    and exists (select 1 from public.nexus_members m where m.user_id = (select auth.uid()))
  ) with check (owner_id = (select auth.uid()));

drop policy if exists nexus_savings_entry_read on public.nexus_savings_entries;
create policy nexus_savings_entry_read on public.nexus_savings_entries
  for select to authenticated using (
    exists (select 1 from public.nexus_savings_goals g where g.id = goal_id)
  );

drop policy if exists nexus_savings_entry_add on public.nexus_savings_entries;
create policy nexus_savings_entry_add on public.nexus_savings_entries
  for insert to authenticated with check (
    contributed_by = (select auth.uid())
    and exists (select 1 from public.nexus_savings_goals g where g.id = goal_id)
  );

drop policy if exists nexus_savings_entry_remove on public.nexus_savings_entries;
create policy nexus_savings_entry_remove on public.nexus_savings_entries
  for delete to authenticated using (
    contributed_by = (select auth.uid())
    and exists (select 1 from public.nexus_savings_goals g where g.id = goal_id)
  );

create or replace view public.nexus_savings_summary with (security_invoker = true) as
  select g.id, g.owner_id, g.pair_id, g.title, g.target_kopeks, g.created_at,
         coalesce(sum(e.amount_kopeks), 0)::text as saved_kopeks
  from public.nexus_savings_goals g
  left join public.nexus_savings_entries e on e.goal_id = g.id
  group by g.id;

revoke all on public.nexus_savings_summary from public, anon, authenticated;
grant select on public.nexus_savings_summary to authenticated;

commit;
