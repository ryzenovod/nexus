-- One private document per authenticated member. The shared feed stays sealed.
begin;
create table public.nexus_private_workspace (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  records jsonb not null check (
    jsonb_typeof(records) = 'object' and octet_length(records::text) <= 4194304
    and not jsonb_path_exists(records, '$.* ? (@.type() != "object" && @.type() != "null")')
  )
);
alter table public.nexus_private_workspace enable row level security;
revoke all on public.nexus_private_workspace from public, anon, authenticated;
grant select, insert(records), update(records) on public.nexus_private_workspace to authenticated;
create policy workspace_self on public.nexus_private_workspace for all to authenticated
using (owner_id = (select auth.uid()) and exists (
  select from public.nexus_members where user_id = (select auth.uid())
)) with check (owner_id = (select auth.uid()) and exists (
  select from public.nexus_members where user_id = (select auth.uid())
));

create function public.nexus_private_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.nexus_private_revision() from public, anon, authenticated;
create trigger workspace_revision before update on public.nexus_private_workspace
  for each row execute function public.nexus_private_revision();
-- Only an explicit encrypted export may enter the separate backup table.
create table public.nexus_ledger_backups (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  sealed jsonb not null check (
    jsonb_typeof(sealed) = 'object'
    and sealed ?& array['format','rounds','salt','iv','data','backup_format','exported_at']
    and sealed - array['format','rounds','salt','iv','data','backup_format','exported_at'] = '{}'::jsonb
    and sealed @> '{"format":"nexus-aes-gcm-v1","rounds":310000,"backup_format":"nexus-encrypted-finance-backup-v1"}'
    and jsonb_typeof(sealed->'data') = 'string'
    and jsonb_typeof(sealed->'salt') = 'string'
    and jsonb_typeof(sealed->'iv') = 'string'
    and jsonb_typeof(sealed->'exported_at') = 'string'
    and (sealed->>'exported_at') ~ '^[0-9T:Z.-]{24}$'
    and (sealed->>'salt') ~ '^[A-Za-z0-9+/]{22}==$'
    and (sealed->>'iv') ~ '^[A-Za-z0-9+/]{16}$'
    and char_length(sealed->>'data') between 24 and 15728640
    and (sealed->>'data') !~ '[^a-zA-Z0-9+/=]'
  )
);
alter table public.nexus_ledger_backups enable row level security;
revoke all on public.nexus_ledger_backups from public, anon, authenticated;
grant select, delete, insert(sealed), update(sealed) on public.nexus_ledger_backups to authenticated;
create policy backup_self on public.nexus_ledger_backups for all to authenticated
using (owner_id = (select auth.uid()) and exists (
  select from public.nexus_members where user_id = (select auth.uid())
)) with check (owner_id = (select auth.uid()) and exists (
  select from public.nexus_members where user_id = (select auth.uid())
));
create trigger backup_revision before update on public.nexus_ledger_backups
  for each row execute function public.nexus_private_revision();
notify pgrst,'reload schema';
commit;
