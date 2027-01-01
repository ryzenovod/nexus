-- Shared household only. Plans use the existing pair calendar, paid bills the expense ledger.
begin;
create table public.nexus_home_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  pair_id uuid not null,
  kind text not null check (kind in ('shopping','chore','bill')),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  detail text not null default '' check (char_length(detail) <= 400),
  assignee text not null default 'both' check (assignee in ('owner','partner','both')),
  due_on date check (due_on between date '1900-01-01' and date '9999-12-31'),
  cadence text not null default 'once' check (cadence in ('once','daily','weekly','monthly','yearly')),
  amount_kopeks integer check (amount_kopeks between 1 and 1000000000),
  anchor_day smallint,
  done boolean not null default false,
  revision integer not null default 0,
  history jsonb not null default '[]',
  command jsonb check (command is null),
  created_at timestamptz not null default now(),
  foreign key (owner_id,pair_id) references public.nexus_savings_pair_members(user_id,pair_id),
  check ((kind = 'bill') = (amount_kopeks is not null)),
  check (kind <> 'bill' or (due_on is not null and cadence <> 'daily')),
  check (kind <> 'shopping' or (cadence = 'once' and due_on is null)),
  check (cadence = 'once' or due_on is not null)
);
create index home_pair on public.nexus_home_items(pair_id);
alter table public.nexus_home_items enable row level security;
revoke all on public.nexus_home_items from public, anon, authenticated;
grant select, delete,
  insert(id,pair_id,kind,title,detail,assignee,due_on,cadence,amount_kopeks),
  update(title,detail,assignee,due_on,cadence,amount_kopeks,command)
  on public.nexus_home_items to authenticated;

create policy home_read on public.nexus_home_items for select to authenticated using (
  pair_id in (select pair_id from public.nexus_savings_pair_members)
);
create policy home_add on public.nexus_home_items for insert to authenticated with check (
  owner_id = (select auth.uid()) and pair_id in (select pair_id from public.nexus_savings_pair_members)
);
create policy home_change on public.nexus_home_items for update to authenticated using (
  pair_id in (select pair_id from public.nexus_savings_pair_members)
) with check (pair_id in (select pair_id from public.nexus_savings_pair_members));
create policy home_remove on public.nexus_home_items for delete to authenticated using (
  owner_id = (select auth.uid()) and pair_id in (select pair_id from public.nexus_savings_pair_members)
);

-- Serialize the checkmark, schedule and optional expense in the same row update.
-- Client grants intentionally exclude all derived fields and the actor's identity.
create function public.nexus_home_change() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare
  op text := new.command->>'op';
  actor uuid := auth.uid();
  latest jsonb;
  expense uuid;
  actual integer;
  paid date;
  next_month date;
begin
  if tg_op = 'INSERT' then
    new.anchor_day := extract(day from new.due_on);
    return new;
  end if;
  new.revision := old.revision + 1;
  if new.command is null then
    if actor is distinct from old.owner_id or old.done then
      raise exception 'Only author can edit an open item' using errcode = '42501';
    end if;
    if new.due_on is distinct from old.due_on or new.cadence <> old.cadence then
      new.anchor_day := extract(day from new.due_on);
    end if;
    return new;
  end if;
  if (new.title,new.detail,new.assignee,new.amount_kopeks,new.due_on,new.cadence)
      is distinct from (old.title,old.detail,old.assignee,old.amount_kopeks,old.due_on,old.cadence)
      or (new.command->>'revision')::integer is distinct from old.revision then
    raise exception 'Item changed';
  end if;
  if op in ('undo','undo_expense') then
    latest := old.history->0;
    if (latest->>'by')::uuid is distinct from actor
      or (latest->>'revision')::integer is distinct from old.revision then
      raise exception 'Only the last actor can undo an unchanged item';
    end if;
    expense := (latest->>'expense')::uuid;
    if expense is not null then
      if op <> 'undo_expense' then raise exception 'Confirm expense reversal'; end if;
      delete from public.nexus_expenses where id = expense and paid_by = actor and scope = 'shared'
        and pair_id = old.pair_id and description = old.title and category = 'Дом'
        and spent_on = (latest->>'paid')::date and amount_kopeks = (latest->>'amount')::integer;
      if not found and exists (select from public.nexus_expenses where id = expense) then
        raise exception 'Expense edited' using errcode = 'P0002';
      end if;
    end if;
    new.history := old.history - 0;
    new.due_on := (latest->>'due')::date;
    new.done := false;
  elsif op in ('mark','book') and not old.done then
    if old.kind = 'bill' then
      actual := (new.command->>'amount')::integer;
      paid := (new.command->>'paid')::date;
      if actual is null or actual not between 1 and 1000000000 or paid is null
          or paid not between date '1900-01-01' and date '9999-12-31' then
        raise exception 'Invalid payment';
      end if;
      if op = 'book' then
        expense := gen_random_uuid();
        insert into public.nexus_expenses(id,scope,spent_on,amount_kopeks,category,description)
          values(expense,'shared',paid,actual,'Дом',old.title);
      end if;
    elsif op = 'book' then raise exception 'Not a bill';
    end if;
    new.done := old.cadence = 'once';
    case old.cadence
      when 'daily' then new.due_on := old.due_on + 1;
      when 'weekly' then new.due_on := old.due_on + 7;
      when 'monthly', 'yearly' then
        next_month := (date_trunc('month', old.due_on::timestamp) +
          case old.cadence when 'monthly' then interval '1 month' else interval '1 year' end)::date;
        new.due_on := least(next_month + (old.anchor_day - 1), (next_month + interval '1 month - 1 day')::date);
      else null;
    end case;
    latest := jsonb_build_object('by',actor,'at',now(),'due',old.due_on,'title',old.title,
      'amount',actual,'paid',paid,'expense',expense,'revision',new.revision);
    -- Keep the last 60 actions per item. Booked expenses have independent lifetimes.
    new.history := jsonb_build_array(latest) || (old.history - 59);
  else
    raise exception 'Invalid household action';
  end if;
  new.command := null;
  return new;
end;
$$;
revoke all on function public.nexus_home_change() from public, anon, authenticated;
create trigger home_change before insert or update on public.nexus_home_items
  for each row execute function public.nexus_home_change();
notify pgrst,'reload schema';
commit;
