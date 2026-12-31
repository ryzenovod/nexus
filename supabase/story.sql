begin;
create table if not exists public.nexus_story_cards (
  pair_id uuid not null,
  collection text not null check (collection in ('cover','deck','replay')),
  position smallint not null check (position between 0 and 99),
  label text not null check (length(label) between 1 and 300),
  picture text not null check (length(picture) between 10 and 350000
    and picture ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'),
  since date,
  primary key (pair_id, collection, position)
);
alter table public.nexus_story_cards enable row level security;
revoke all on public.nexus_story_cards from public, anon, authenticated;
grant select on public.nexus_story_cards to authenticated;
drop policy if exists story_pair_read on public.nexus_story_cards;
create policy story_pair_read on public.nexus_story_cards for select to authenticated
  using (pair_id in (select p.pair_id from public.nexus_savings_pair_members p
    where p.user_id = (select auth.uid())));
notify pgrst, 'reload schema';
commit;
