-- Apply after security_migration.sql. Pair membership and auth identities are read-only here.
begin;

create table public.nexus_wishes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  pair_id uuid,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  price_kopeks bigint check (price_kopeks between 0 and 99999999999),
  category text not null default '' check (char_length(category) <= 64),
  link text not null default '' check (link = '' or (char_length(link) <= 2048 and link ~* '^https?://[^[:space:]]+$')),
  notes text not null default '' check (char_length(notes) <= 1200),
  favorite boolean not null default false,
  purchased boolean not null default false,
  revision integer not null default 0,
  ballot integer not null default 0,
  legacy_id text check (char_length(legacy_id) between 1 and 200),
  created_at timestamptz not null default now(),
  unique (owner_id, legacy_id),
  check (pair_id is null or (not favorite and legacy_id is null)),
  foreign key (owner_id,pair_id) references public.nexus_savings_pair_members(user_id,pair_id)
);
create index nexus_wishes_pair on public.nexus_wishes(pair_id) where pair_id is not null;

create table public.nexus_wish_votes (
  wish_id uuid not null references public.nexus_wishes(id) on delete cascade,
  ballot integer not null,
  voter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  choice text not null check (choice in ('yes','discuss','no')),
  primary key (wish_id,ballot,voter_id)
);

alter table public.nexus_wishes enable row level security;
alter table public.nexus_wish_votes enable row level security;
revoke all on public.nexus_wishes, public.nexus_wish_votes from public, anon, authenticated;
grant select, delete on public.nexus_wishes, public.nexus_wish_votes to authenticated;
grant insert (id,pair_id,title,price_kopeks,category,link,notes,favorite,legacy_id),
      update (title,price_kopeks,category,link,notes,favorite,purchased) on public.nexus_wishes to authenticated;
grant insert (wish_id,ballot,choice), update (choice) on public.nexus_wish_votes to authenticated;

create policy wishes_read on public.nexus_wishes for select to authenticated using (
  exists (select from public.nexus_members where user_id = (select auth.uid()))
  and ((pair_id is null and owner_id = (select auth.uid()))
       or pair_id in (select pair_id from public.nexus_savings_pair_members))
);
create policy wishes_owner on public.nexus_wishes for all to authenticated using (
  owner_id = (select auth.uid())
  and exists (select from public.nexus_members where user_id = (select auth.uid()))
  and (pair_id is null or pair_id in (select pair_id from public.nexus_savings_pair_members))
) with check (
  owner_id = (select auth.uid())
  and exists (select from public.nexus_members where user_id = (select auth.uid()))
  and (pair_id is null or pair_id in (select pair_id from public.nexus_savings_pair_members))
);

-- A changed offer starts a new ballot. Old votes are invisible and cannot be replayed.
create function public.nexus_wish_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  if (new.title,new.price_kopeks,new.category,new.link,new.notes)
      is distinct from (old.title,old.price_kopeks,old.category,old.link,old.notes) then
    new.ballot := old.ballot + 1;
  end if;
  return new;
end;
$$;
revoke all on function public.nexus_wish_revision() from public, anon, authenticated;
create trigger wish_revision before update on public.nexus_wishes
  for each row execute function public.nexus_wish_revision();

create policy votes_read on public.nexus_wish_votes for select to authenticated using (
  exists (select from public.nexus_wishes w where w.id = wish_id and w.pair_id is not null
    and w.ballot = nexus_wish_votes.ballot)
);
create policy votes_own on public.nexus_wish_votes for all to authenticated using (
  voter_id = (select auth.uid()) and exists (
    select from public.nexus_wishes w where w.id = wish_id and w.pair_id is not null
      and not w.purchased and w.ballot = nexus_wish_votes.ballot
  )
) with check (
  voter_id = (select auth.uid()) and exists (
    select from public.nexus_wishes w where w.id = wish_id and w.pair_id is not null
      and not w.purchased and w.ballot = nexus_wish_votes.ballot
  )
);

-- No caller-supplied voter. Use the same column grants and RLS as the REST client.
create function public.nexus_set_wish_vote(p_wish uuid, p_ballot integer, p_choice text)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if not exists (select from public.nexus_wishes where id=p_wish and pair_id is not null
    and ballot=p_ballot and not purchased) then
    raise exception 'Wish unavailable or changed' using errcode = 'P0001';
  end if;
  if p_choice is null then
    delete from public.nexus_wish_votes where wish_id=p_wish and ballot=p_ballot and voter_id=auth.uid();
  else
    insert into public.nexus_wish_votes (wish_id,ballot,choice) values (p_wish,p_ballot,p_choice)
      on conflict (wish_id,ballot,voter_id) do update set choice=excluded.choice;
  end if;
end;
$$;
revoke all on function public.nexus_set_wish_vote(uuid,integer,text) from public,anon;
grant execute on function public.nexus_set_wish_vote(uuid,integer,text) to authenticated;
notify pgrst,'reload schema';
commit;
