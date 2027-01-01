import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, ExternalLink, Heart, LockKeyhole, Pencil, Plus, RefreshCw, Search, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAccount } from '@/components/settings/AccountWorkspace';
import { useNexusStore } from '@/store/useNexusStore';
import { safeExternalUrl } from '@/lib/safeExternalUrl';
import { memberOf } from '@/services/member';
import { choices, decision, fetchWishes, type Choice, type Wish } from './wishes';
import { WishEditor, type Draft, type Fields } from './WishEditor';

const money = (value: number) => (value / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽';
const filters = ['Все', 'Избранное', 'Мой ход', 'Оба за', 'Куплено'] as const;
const iconButton = 'size-11 rounded-full text-zinc-400';
type Account = NonNullable<ReturnType<typeof useAccount>>;

export function AccountWishlist({ account }: { account: Account }) {
  const { client, user: { id: userId } } = account;
  const member = memberOf(account);
  const partner = member === 'egor' ? 'Аня' : member === 'anya' ? 'Егор' : 'Партнёр';
  const { wishlist, deleteWishlistItem, addTask } = useNexusStore();
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof fetchWishes>>>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shared, setShared] = useState(false);
  const [filter, setFilter] = useState<typeof filters[number]>('Все');
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const request = useRef<AbortController | undefined>(undefined);
  const saving = useRef(false);

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const next = await fetchWishes(client, userId, controller.signal);
      if (!controller.signal.aborted) {
        setSnapshot(next);
        setFailed(false);
      }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (request.current === controller) request.current = undefined;
    }
  }, [client, userId]);

  useEffect(() => {
    const resume = () => {
      if (!document.hidden && !saving.current && !request.current) void refresh();
    };
    void refresh();
    const timer = window.setInterval(resume, 8000);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', resume);
    return () => {
      request.current?.abort();
      clearInterval(timer);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [refresh]);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timeout);
  }, [notice]);

  function switchList(next: boolean) {
    setShared(next);
    setFilter('Все');
    setQuery('');
    setNotice('');
    setError('');
  }

  async function mutate(action: () => Promise<void>) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (reason) {
      const code = (reason as { code?: string })?.code;
      setError(code === 'PGRST116' || code === 'P0001'
        ? 'Карточка изменилась. Откройте её заново.'
        : code === '23505' ? 'Такое желание уже перенесено. Проверьте личный список.'
        : 'Не удалось подтвердить сохранение. Проверьте соединение и список.');
    } finally {
      await refresh();
      saving.current = false;
      setBusy(false);
    }
  }

  async function update(item: Wish, patch: Partial<Fields> & { favorite?: boolean; purchased?: boolean }) {
    const { error } = await client.from('nexus_wishes').update(patch)
      .eq('id', item.id).eq('revision', item.revision).select('id').single();
    if (error) throw error;
  }

  function save(id: string, fields: Fields) {
    if (!draft) return;
    const { edit, pairId, legacy } = draft;
    void mutate(async () => {
      if (edit) await update(edit, fields);
      else {
        const favorite = member === 'egor' ? legacy?.egorVote === 'yes' : legacy?.anyaVote === 'yes';
        const { error } = await client.from('nexus_wishes').insert({
          ...fields, id, pair_id: pairId, legacy_id: legacy?.id ?? null, favorite
        }).select('id').single();
        if (error) throw error;
        if (legacy) deleteWishlistItem(legacy.id);
        switchList(!!pairId);
      }
      setDraft(undefined);
    });
  }

  function remove(item: Wish) {
    if (!window.confirm(item.pair_id ? 'Удалить общее желание и оба голоса?' : 'Удалить личное желание?')) return;
    void mutate(async () => {
      const { error } = await client.from('nexus_wishes').delete()
        .eq('id', item.id).eq('revision', item.revision).select('id').single();
      if (error) throw error;
    });
  }

  function vote(item: Wish, choice: Choice | null) {
    void mutate(async () => {
      const { error } = await client.rpc('nexus_set_wish_vote', {
        p_wish: item.id, p_ballot: item.ballot, p_choice: choice
      });
      if (error) throw error;
    });
  }

  function toTask(item: Wish) {
    addTask({ title: 'Купить ' + item.title, notes: item.notes, completed: false, bracketColor: 'active',
      category: 'Покупки', room: 'Все', assignee: member ?? 'together', date: 'inbox',
      price: item.price_kopeks == null ? undefined : item.price_kopeks / 100,
      link: safeExternalUrl(item.link) ?? undefined });
    setNotice('Задача добавлена на этом устройстве');
  }

  const pairId = snapshot?.pairId ?? null;
  const items = snapshot?.items ?? [];
  const local = wishlist.filter(w => !items.some(i => i.legacy_id === w.id));
  const list = items.filter(i => shared ? !!pairId && i.pair_id === pairId : !i.pair_id);
  const active = list.filter(i => !i.purchased);
  const priced = active.filter(i => i.price_kopeks != null);
  const visible = list.filter(item => {
    if (item.purchased !== (filter === 'Куплено')) return false;
    if (filter === 'Избранное' && !item.favorite) return false;
    if (filter === 'Мой ход' && item.nexus_wish_votes.some(v => v.voter_id === userId)) return false;
    if (filter === 'Оба за' && decision(item.nexus_wish_votes) !== 'Оба за') return false;
    return [item.title, item.category, item.notes].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  });
  const open = (draft: Draft) => { setError(''); setDraft(draft); };
  return <section aria-label="Вишлист" className="space-y-4 min-w-0 text-zinc-100">
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-2xl font-semibold tracking-tight">Вишлист</h2>
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon" className={iconButton} aria-label="Обновить вишлист" onClick={refresh}><RefreshCw /></Button>
        {!!list.length && <Button className="rounded-full h-11 px-3 text-xs" aria-label="Добавить желание" disabled={busy || failed}
          onClick={() => open({ pairId: shared ? pairId : null })}><Plus />Добавить</Button>}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-1 rounded-full bg-white/[.06] p-1 sm:max-w-sm">
      {[false, true].map(mode => <Button key={String(mode)} aria-pressed={mode === shared}
        className="h-11 rounded-full px-2" variant={mode === shared ? 'default' : 'ghost'}
        onClick={() => switchList(mode)}>{mode ? <><Users />Общий</> : <><LockKeyhole />Личный</>}</Button>)}
    </div>
    {failed && <p role="alert" className="text-sm text-amber-300">Нет связи с вишлистом. {snapshot && 'Данные могли измениться.'} Повторим автоматически.</p>}
    {!snapshot && !failed && <p role="status">Загружаем желания…</p>}
    {snapshot && (shared && !pairId ? <p>Пара ещё не подключена.</p> : <>
      <div className="nexus-surface px-4 py-3 sm:p-5 space-y-3">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h3 className="font-semibold">{shared ? 'Вы и ' + partner : 'Только для вас'}</h3>
            <p className="text-xs leading-relaxed text-zinc-400">{shared ? 'Два «За» — покупка одобрена. Повторное нажатие снимает голос.' : 'Партнёр не видит этот список.'}</p>
          </div>
          {!list.length && <Button className="rounded-full h-11 shrink-0" disabled={busy || failed} onClick={() => open({ pairId: shared ? pairId : null })}><Plus />Добавить желание</Button>}
        </div>
        {!!active.length && <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-white/10 pt-3 text-xs text-zinc-400">
          <span>В списке · {active.length}</span>
          {shared && <span className="text-emerald-300">Оба за · {active.filter(i => decision(i.nexus_wish_votes) === 'Оба за').length}</span>}
          {!!priced.length && <span className="text-zinc-200 sm:ml-auto">На {money(priced.reduce((n, i) => n + (i.price_kopeks ?? 0), 0))}</span>}
        </div>}
      </div>
      {!shared && !!local.length && <details className="rounded-2xl border p-4 text-sm">
        <summary className="cursor-pointer">На этом устройстве · {local.length}</summary>
        {local.map(w => <div key={w.id} className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <span className="[overflow-wrap:anywhere]">{w.title}</span>
          <Button variant="secondary" disabled={busy} onClick={() => open({ pairId: null, legacy: w })}>Перенести в личный</Button>
        </div>)}
      </details>}
      {(list.length > 0 || query || filter !== 'Все') && <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap gap-1">
          {filters.filter(f => shared ? f !== 'Избранное' : !['Мой ход', 'Оба за'].includes(f)).map(f =>
            <Button key={f} variant={filter === f ? 'secondary' : 'ghost'} aria-pressed={filter === f}
              className="h-10 rounded-full px-2.5 text-xs" onClick={() => setFilter(f)}>{f}</Button>)}
        </div>
        {(list.length > 3 || query) && <label className="relative block md:w-64"><Search className="absolute left-3 top-3 size-4 text-zinc-500" />
          <Input className="h-10 rounded-full pl-9 text-base" aria-label="Поиск желаний" placeholder="Название или категория" value={query} onChange={e => setQuery(e.target.value)} />
        </label>}
      </div>}
      {!draft && error && <p role="alert" className="text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
      {!visible.length && <div className="py-8 text-center text-sm text-zinc-400">
        <Heart className="mx-auto mb-3 size-6 text-rose-300" />
        {query || filter !== 'Все' ? 'Здесь пока пусто' : shared ? 'Предложите первую идею для двоих' : 'Сохраните то, о чём мечтаете'}
      </div>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {visible.map(item => {
          const owner = item.owner_id === userId;
          const link = safeExternalUrl(item.link);
          const votes = item.nexus_wish_votes;
          const mine = votes.find(v => v.voter_id === userId)?.choice;
          const theirs = votes.find(v => v.voter_id !== userId)?.choice;
          const status = decision(votes);
          return <article key={item.id} className="nexus-surface min-w-0 flex flex-col gap-3 p-4 sm:p-5 [overflow-wrap:anywhere]">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-xs text-zinc-400">{[shared ? (owner ? 'От вас' : partner) : '', item.category].filter(Boolean).join(' · ')}</p>
                <h4 className="mt-1 text-lg font-semibold">{item.title}</h4>
                {item.price_kopeks != null && <p className="text-base tabular-nums text-zinc-300">{money(item.price_kopeks)}</p>}
              </div>
              {!shared && <Button variant="ghost" size="icon" aria-label="В избранное" aria-pressed={item.favorite}
                className={iconButton + ' aria-pressed:text-rose-400'} disabled={busy}
                onClick={() => mutate(() => update(item, { favorite: !item.favorite }))}><Heart fill={item.favorite ? 'currentColor' : 'none'} /></Button>}
            </div>
            {item.notes && <p className="whitespace-pre-wrap text-sm text-zinc-300">{item.notes}</p>}
            {link && <a className="inline-flex items-center gap-2 self-start text-sm text-sky-300" href={link} target="_blank" rel="noopener noreferrer">Открыть ссылку <ExternalLink className="size-4" /></a>}
            {shared && <div className="space-y-3 rounded-2xl bg-white/[.04] p-3">
              <p className={'text-sm font-medium ' + (status === 'Оба за' ? 'text-emerald-300' : status === 'Есть возражение' ? 'text-rose-300' : '')}>{status}</p>
              <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-zinc-300">
                <span>Вы · {mine ? choices[mine] : '—'}</span><span>{partner} · {theirs ? choices[theirs] : '—'}</span>
              </div>
              {!item.purchased && <div role="group" aria-label="Ваш голос" className="grid grid-cols-[1fr_1.5fr_1.2fr] gap-1">
                {(Object.keys(choices) as Choice[]).map(c => <Button key={c} variant={mine === c ? 'default' : 'secondary'} className="h-11 rounded-xl px-1 text-xs"
                  aria-pressed={mine === c} disabled={busy} onClick={() => vote(item, mine === c ? null : c)}>{choices[c]}</Button>)}
              </div>}
            </div>}
            <div className="mt-auto flex flex-wrap items-center gap-1 border-t border-white/[.07] pt-2">
              {!shared && pairId && !item.purchased && <Button className="h-11 rounded-full px-3 text-xs" variant="secondary" disabled={busy} onClick={() => open({ pairId, copy: item })}>В общий список</Button>}
              {!item.purchased && <Button className="h-11 rounded-full px-3 text-xs" variant="ghost" onClick={() => toTask(item)}>В задачи <ArrowUpRight /></Button>}
              {owner && <>
                <Button className="h-11 rounded-full px-3 text-xs" variant="secondary" disabled={busy}
                  onClick={() => mutate(() => update(item, { purchased: !item.purchased }))}><Check />{item.purchased ? 'Вернуть' : 'Куплено'}</Button>
                <div className="ml-auto flex">
                  {!item.purchased && <Button className={iconButton} size="icon" variant="ghost" aria-label="Изменить желание" disabled={busy} onClick={() => open({ pairId: item.pair_id, edit: item })}><Pencil /></Button>}
                  <Button className={iconButton} size="icon" variant="ghost" aria-label="Удалить желание" disabled={busy} onClick={() => remove(item)}><Trash2 /></Button>
                </div>
              </>}
            </div>
          </article>;
        })}
      </div>
    </>)}
    {draft && <WishEditor draft={draft} busy={busy} save={save} error={error} close={() => { setDraft(undefined); setError(''); }} />}
  </section>;
}
