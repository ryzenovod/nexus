begin;

create table if not exists public.nexus_life_chapters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  slug text not null check (slug ~ '^[a-z][a-z0-9-]{0,59}$'),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  goal text not null check (char_length(btrim(goal)) between 1 and 180),
  status text not null check (char_length(btrim(status)) between 1 and 100),
  next_step text not null check (char_length(btrim(next_step)) between 1 and 500),
  cover_webp text check (char_length(cover_webp) <= 360000 and cover_webp ~ '^[A-Za-z0-9+/]+={0,2}$'),
  milestones jsonb not null default '[]' check (jsonb_typeof(milestones) = 'array'),
  sources jsonb not null default '[]' check (jsonb_typeof(sources) = 'array'),
  revision integer not null default 0,
  unique (owner_id, slug)
);

alter table public.nexus_life_chapters enable row level security;
revoke all on public.nexus_life_chapters from public, anon, authenticated;
grant select on public.nexus_life_chapters to authenticated;
grant update (goal, status, next_step) on public.nexus_life_chapters to authenticated;

drop policy if exists nexus_life_chapter_read on public.nexus_life_chapters;
create policy nexus_life_chapter_read on public.nexus_life_chapters
  for select to authenticated using (
    owner_id = (select auth.uid())
    and exists (select 1 from public.nexus_members m where m.user_id = (select auth.uid()))
  );

drop policy if exists nexus_life_chapter_edit on public.nexus_life_chapters;
create policy nexus_life_chapter_edit on public.nexus_life_chapters
  for update to authenticated using (
    owner_id = (select auth.uid())
    and exists (select 1 from public.nexus_members m where m.user_id = (select auth.uid()))
  ) with check (
    owner_id = (select auth.uid())
    and exists (select 1 from public.nexus_members m where m.user_id = (select auth.uid()))
  );

create or replace function public.nexus_touch_life_chapter()
returns trigger
language plpgsql
set search_path = pg_catalog
as $$
begin
  new.revision := old.revision + 1;
  return new;
end;
$$;

drop trigger if exists nexus_life_chapter_revision on public.nexus_life_chapters;
create trigger nexus_life_chapter_revision
  before update on public.nexus_life_chapters
  for each row execute function public.nexus_touch_life_chapter();

commit;
