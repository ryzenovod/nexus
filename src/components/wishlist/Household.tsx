import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight, CalendarDays, Check, Circle, Heart, ListChecks, Pencil, Plus,
  ReceiptText, RefreshCw, Repeat2, ShoppingBasket, SlidersHorizontal, Trash2, Undo2 } from 'lucide-react';
import { useAccount } from '@/components/settings/AccountWorkspace';
import { BookEntryEditor } from '@/components/life-book/BookEntryEditor';
import { asDate, type Entry } from '@/components/life-book/calendarData';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { memberOf } from '@/services/member';
import { AccountWishlist } from './AccountWishlist';
import { BillDialog, HomeEditor } from './HomeEditor';
import { dayLabel, fetchHome, homeTable, money, responsible, rhythms, titles, today,
  type HomeData, type HomeFields, type HomeItem, type ItemKind, type Section } from './homeData';

type Account = NonNullable<ReturnType<typeof useAccount>>;
type Editor = { kind: ItemKind; item?: HomeItem } | { kind: 'plan'; entry?: Entry } | { kind: 'pay'; item: HomeItem };
const sections = [
  { id: 'shopping', icon: ShoppingBasket, color: 'text-emerald-300' },
  { id: 'chore', icon: ListChecks, color: 'text-sky-300' },
  { id: 'bill', icon: ReceiptText, color: 'text-amber-300' },
  { id: 'plan', icon: CalendarDays, color: 'text-rose-300' }
] as const;
const actionLabels = { shopping: 'Добавить покупку', chore: 'Добавить обязанность', bill: 'Добавить платёж', plan: 'Добавить план' };
const empty = { shopping: 'Список пуст. Что взять в магазине?', chore: 'Пока нет домашних дел', bill: 'Платежи пока не добавлены', plan: 'Запланируйте что-нибудь вместе' };
const iconStyle = 'size-11 rounded-full text-zinc-400';
const markDate = (at: string) => new Date(at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
const shortDate = (day: string) => asDate(day).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });

export function Household({ account }: { account: Account }) {
  const { client, user: { id: me } } = account;
  const partner = memberOf(account) === 'egor' ? 'Аня' : 'Егор';
  const [wishlist, setWishlist] = useState(false);
  const [section, setSection] = useState<Section>('shopping');
  const [data, setData] = useState<HomeData>();
  const [editor, setEditor] = useState<Editor>();
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState(false);
  const [quick, setQuick] = useState('');
  const [quickId, setQuickId] = useState(() => crypto.randomUUID());
  const request = useRef<AbortController | null>(null);
  const writing = useRef(false);
  const day = today();
  const pair = data?.pair;
  const items = data?.items ?? [];
  const plans = data?.plans ?? [];

  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const timeout = window.setTimeout(() => {
      if (request.current === controller) { controller.abort(); setFailed(true); request.current = null; }
    }, 12000);
    try {
      const next = await fetchHome(client, controller.signal);
      if (!controller.signal.aborted) { setFailed(false); setData(next); }
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) request.current = null;
    }
  }, [client]);

  useEffect(() => {
    if (wishlist) return;
    const resume = () => {
      if (!document.hidden && !writing.current && !request.current) void refresh();
    };
    void refresh();
    const timer = window.setInterval(resume, 5000);
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    return () => {
      request.current?.abort();
      request.current = null;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
    };
  }, [refresh, wishlist]);

  function open(next?: Editor) { setError(''); setEditor(next); }
  async function mutate(fn: () => Promise<void>) {
    if (writing.current || !pair) return;
    writing.current = true;
    setBusy(true);
    setError('');
    try {
      await fn();
      setEditor(undefined);
    } catch (reason) {
      const code = (reason as { code?: string })?.code;
      setError(code === 'P0002' ? 'Расход уже изменён в финансах. Отмена не выполнена.'
        : ['PGRST116','P0001','23505'].includes(code ?? '') ? 'Запись уже изменилась. Сверьте данные перед повтором.'
        : 'Не удалось подтвердить действие. Проверьте соединение и список.');
    } finally {
      await refresh();
      writing.current = false;
      setBusy(false);
    }
  }

  function save(kind: ItemKind, id: string, fields: HomeFields, item?: HomeItem) {
    void mutate(async () => {
      const table = client.from(homeTable);
      const query = item ? table.update(fields).eq('id', id).eq('revision', item.revision)
        : table.insert({ id, pair_id: pair, kind, ...fields });
      const { error } = await query.select('id').single();
      if (error) throw error;
      if (kind === 'shopping' && !item) { setQuick(''); setQuickId(crypto.randomUUID()); }
      setMine(false);
    });
  }

  function addQuick(e: FormEvent) {
    e.preventDefault();
    if (!quick.trim()) return;
    save('shopping', quickId, { title: quick.trim(), detail: '', assignee: 'both',
      amount_kopeks: null, due_on: null, cadence: 'once' });
  }

  function act(item: HomeItem, command: { op: 'mark' | 'undo' | 'undo_expense' | 'book'; amount?: number; paid?: string }) {
    void mutate(async () => {
      const { error } = await client.from(homeTable).update({ command: { ...command, revision: item.revision } })
        .eq('id', item.id).eq('revision', item.revision).select('id').single();
      if (error) throw error;
    });
  }
  function undo(item: HomeItem) {
    const linked = !!item.history[0]?.expense;
    if (linked && !window.confirm('Отменить оплату и удалить созданный общий расход?')) return;
    act(item, { op: linked ? 'undo_expense' : 'undo' });
  }
  function remove(item: HomeItem) {
    if (!window.confirm('Удалить «' + item.title + '» у вас обоих? Уже записанные расходы останутся в финансах.')) return;
    void mutate(async () => {
      const { error } = await client.from(homeTable).delete().eq('id', item.id).eq('revision', item.revision).select('id').single();
      if (error) throw error;
    });
  }
  function changePlan(plan: Entry, remove = false) {
    if (remove && !window.confirm('Удалить этот план из общего календаря?')) return;
    void mutate(async () => {
      const table = client.from('nexus_book_entries');
      const action = remove ? table.delete() : table.update({ done: !plan.done });
      const { error } = await action.eq('id', plan.id).eq('revision', plan.revision).select('id').single();
      if (error) throw error;
    });
  }

  if (wishlist) return <div className="space-y-3">
    <Button className="h-11 rounded-full px-3" variant="secondary" onClick={() => setWishlist(false)}><ArrowLeft />Наш дом</Button>
    <AccountWishlist account={account} />
  </div>;

  const all = items.filter(i => i.kind === section);
  const selected = all.filter(i => !mine || responsible(i, me, partner) !== partner);
  const active = selected.filter(i => !i.done);
  const done = selected.filter(i => i.done);
  const marks = selected.flatMap(item => item.history.map(mark => ({ mark, item })))
    .sort((a,b) => b.mark.at.localeCompare(a.mark.at));
  const blocked = busy || failed;
  const count = (id: Section) => (id === 'plan' ? plans : items.filter(i => i.kind === id)).filter(i => !i.done).length;
  const dateText = (date: string) => <span className={date < day ? 'text-rose-300' : date === day ? 'text-amber-200' : ''}>
    {date < day ? 'Просрочено · ' : ''}{dayLabel(date, day)}</span>;

  function row(item: HomeItem) {
    const owner = item.owner_id === me;
    const last = item.history[0];
    const canUndo = last?.by === me && last.revision === item.revision;
    return <article key={item.id} className="min-w-0 px-3 py-3 sm:px-5">
      <div className="flex items-start gap-1">
        {item.kind !== 'bill' && <Button variant="ghost" size="icon" className={'-ml-2 shrink-0 rounded-full size-11 ' + (item.done ? 'text-emerald-300' : 'text-zinc-400')}
          aria-label={item.done ? 'Вернуть в список' : item.kind === 'shopping' ? 'Куплено' : 'Выполнить'}
          disabled={blocked || (item.done && !canUndo)} onClick={() => item.done ? undo(item) : act(item, { op: 'mark' })}>
          {item.done ? <Check /> : <Circle />}</Button>}
        <div className="min-w-0 flex-1 pt-2 [overflow-wrap:anywhere]">
          <h4 className={'font-medium ' + (item.done ? 'text-zinc-400 line-through' : '')}>{item.title}</h4>
          {item.detail && <p className="mt-1 text-sm text-zinc-300">{item.detail}</p>}
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs leading-5 text-zinc-400">
            {item.done && last ? <span>{last.by === me ? 'Вы' : partner} · {markDate(last.at)}</span> : <>
              <span>{responsible(item, me, partner)}</span>
              {item.due_on && dateText(item.due_on)}
              {item.cadence !== 'once' && <span className="inline-flex items-center gap-1"><Repeat2 className="size-3" />{rhythms[item.cadence]}</span>}
            </>}
          </div>
        </div>
        {owner && <div className="flex shrink-0 -mr-2">
          {!item.done && <Button variant="ghost" className={iconStyle} size="icon" disabled={blocked} aria-label="Изменить" onClick={() => open({ kind: item.kind, item })}><Pencil /></Button>}
          <Button variant="ghost" className={iconStyle} size="icon" disabled={blocked} aria-label="Удалить" onClick={() => remove(item)}><Trash2 /></Button>
        </div>}
      </div>
      {item.kind === 'bill' && <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <strong className="text-xl tabular-nums">{money(item.done && last?.amount ? last.amount : item.amount_kopeks!)}</strong>
        {!item.done && <Button className="h-11 rounded-full px-4 text-xs" variant="secondary" disabled={blocked} onClick={() => open({ kind: 'pay', item })}>Отметить оплату</Button>}
      </div>}
      {last && (item.kind === 'bill' || !item.done) && <div className="mt-2 flex flex-wrap items-center justify-between gap-1 text-xs text-zinc-400">
        <span className="inline-flex flex-wrap items-center gap-1.5"><Check className="size-4 text-emerald-300" />{last.by === me ? 'Вы' : partner} · {last.paid ? shortDate(last.paid) : markDate(last.at)}{last.amount && ' · ' + money(last.amount)}</span>
        {canUndo && <Button variant="ghost" disabled={blocked} className="h-10 rounded-full px-2 text-xs" onClick={() => undo(item)}><Undo2 />Отменить</Button>}
      </div>}
    </article>;
  }

  return <section aria-label="Наш дом" className="min-w-0 space-y-4 sm:space-y-5 [@media(max-height:680px)]:space-y-2 [@media(max-height:680px)]:-mt-4">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Наш дом</h2>
        {pair && <p className="mt-0.5 text-xs text-zinc-400">Вы и {partner}</p>}
      </div>
      <div className="flex items-center gap-1">
        <Button className="h-11 rounded-full px-3 text-xs" variant="secondary" disabled={busy} onClick={() => setWishlist(true)}><Heart className="text-rose-300" />Вишлист</Button>
        <Button size="icon" variant="ghost" className={iconStyle} aria-label="Обновить дом" disabled={busy} onClick={refresh}><RefreshCw /></Button>
      </div>
    </div>
    <nav aria-label="Разделы дома" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {sections.map(({id, icon: Icon, color}) => <button key={id} type="button" aria-pressed={section === id} aria-label={titles[id]}
        className="min-w-0 rounded-2xl border border-white/[.07] bg-white/[.025] px-3 py-2.5 text-left text-zinc-400 transition-colors hover:bg-white/[.06] aria-pressed:border-white/30 aria-pressed:bg-white/[.09] aria-pressed:text-white sm:p-4
          [@media(max-height:680px)]:flex [@media(max-height:680px)]:min-h-11 [@media(max-height:680px)]:items-center [@media(max-height:680px)]:gap-1 [@media(max-height:680px)]:px-2"
        onClick={() => { setSection(id); setMine(false); setError(''); }}>
        <span className="flex items-center justify-between gap-1 [@media(max-height:680px)]:contents"><Icon className={'size-5 shrink-0 [@media(max-height:680px)]:size-4 ' + color} />
          <span className="text-sm tabular-nums [@media(max-height:680px)]:ml-auto [@media(max-height:680px)]:order-last [@media(max-height:680px)]:text-xs">{data?.pair ? count(id) : '—'}</span></span>
        <span className="mt-1 block text-sm font-medium [@media(max-height:680px)]:mt-0 [@media(max-height:680px)]:text-xs [overflow-wrap:anywhere]">{titles[id]}</span>
      </button>)}
    </nav>
    {failed && <p role="alert" className="text-sm text-amber-300">Нет связи с домом. Повторим автоматически.</p>}
    {!data && !failed && <p role="status">Загружаем общий список…</p>}
    {data && !pair && <p>Профиль пока не подключён к паре.</p>}
    {pair && <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{titles[section]}</h3>
        <Button className="h-11 rounded-full px-4 text-xs" aria-label={actionLabels[section]} disabled={blocked} variant={section === 'shopping' ? 'secondary' : 'default'} onClick={() => open({kind:section})}>
          {section === 'shopping' ? <><SlidersHorizontal />С деталями</> : <><Plus />Добавить</>}
        </Button>
      </div>
      {section === 'shopping' && <form className="flex min-w-0 gap-2" onSubmit={addQuick}>
        <Input aria-label="Что купить" placeholder="Что купить для двоих?" value={quick} readOnly={busy} maxLength={120}
          onChange={e => { setQuick(e.target.value); setQuickId(crypto.randomUUID()); }} className="h-12 min-w-0 rounded-2xl bg-white/[.035] px-4 text-base" />
        <Button type="submit" className="size-12 shrink-0 rounded-2xl" aria-label="В список" disabled={blocked || !quick.trim()}><Plus /></Button>
      </form>}
      {section !== 'plan' && all.length > 0 && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
        <button type="button" aria-pressed={mine} className="min-h-10 rounded-full border border-white/10 px-3 aria-pressed:bg-white aria-pressed:text-black" onClick={() => setMine(!mine)}>Мои и вместе</button>
        {section === 'bill' ? <span>К оплате · {money(active.reduce((sum,i) => sum + (i.amount_kopeks ?? 0), 0))}</span>
          : <span>Осталось · {active.length}</span>}
      </div>}
      {!editor && error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      {section === 'plan' ? <>
        <a href="#life-book/together" className="inline-flex min-h-11 items-center gap-1 text-sm text-zinc-300">Общий календарь Книги жизни <ArrowUpRight className="size-4" /></a>
        {!!plans.length && <div className="nexus-surface divide-y divide-white/[.07]">
          {[...plans].sort((a,b) => Number(a.done) - Number(b.done)).map(p => <article key={p.id} className="min-w-0 p-4 [overflow-wrap:anywhere]">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">{p.done ? 'Готово' : dateText(p.day)} · {p.owner_id === me ? 'Вы' : partner}</div>
            <h4 className={'mt-1 font-semibold ' + (p.done ? 'line-through text-zinc-400' : '')}>{p.title}</h4>
            {p.detail && <p className="mt-1 whitespace-pre-line text-sm text-zinc-300">{p.detail}</p>}
            {p.owner_id === me && <div className="mt-2 flex flex-wrap items-center gap-1">
              <Button variant="secondary" disabled={blocked} className="h-11 rounded-full text-xs" onClick={() => changePlan(p)}>{p.done ? 'Вернуть' : 'Готово'}</Button>
              <Button variant="ghost" disabled={blocked} size="icon" className={iconStyle + ' ml-auto'} aria-label="Изменить план" onClick={() => open({kind:'plan',entry:p})}><Pencil /></Button>
              <Button variant="ghost" disabled={blocked} size="icon" className={iconStyle} aria-label="Удалить план" onClick={() => changePlan(p,true)}><Trash2 /></Button>
            </div>}
          </article>)}
        </div>}
      </> : <>
        {!!active.length && <div className="nexus-surface divide-y divide-white/[.07]">{active.map(row)}</div>}
        {!!done.length && <details className="nexus-surface" key={section}>
          <summary className="cursor-pointer p-4 text-sm text-zinc-300">{section === 'shopping' ? 'Куплено' : section === 'bill' ? 'Оплачено' : 'Выполнено'} · {done.length}</summary>
          <div className="divide-y divide-white/[.07]">{done.map(row)}</div>
        </details>}
        {section !== 'shopping' && !!marks.length && <details className="rounded-2xl border border-white/10 p-4 text-sm" key={'log'+section}>
          <summary className="cursor-pointer text-zinc-300">История · {marks.length}</summary>
          <p className="mt-2 text-xs text-zinc-400">Последние 60 отметок по каждой записи</p>
          <div className="max-h-80 divide-y divide-white/10 overflow-auto">
            {marks.map(({item, mark}) => <div key={item.id + ':' + mark.revision} className="space-y-1 py-3 [overflow-wrap:anywhere]">
              <p>{mark.title}{mark.amount && ' · ' + money(mark.amount)}</p>
              <p className="text-xs text-zinc-400">{mark.by === me ? 'Вы' : partner} · {mark.paid ? shortDate(mark.paid) : markDate(mark.at)}
                {mark.due && ' · Срок ' + shortDate(mark.due)}
                {mark.amount && (mark.expense ? ' · Добавлено в расходы' : ' · Только отметка')}</p>
            </div>)}
          </div>
        </details>}
      </>}
      {!(section === 'plan' ? plans.length : selected.length) && <p className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-zinc-400">{mine ? 'Для вас пока ничего нет' : empty[section]}</p>}
    </>}
    {editor?.kind === 'plan' && pair && <BookEntryEditor planOnly client={client} userId={me} day={editor.entry?.day ?? day} view="together"
      pair={pair} entry={editor.entry} close={() => { open(); void refresh(); }} />}
    {editor?.kind === 'pay' && <BillDialog item={editor.item} busy={busy} error={error} close={() => open()} save={p => act(editor.item, p)} />}
    {editor && editor.kind !== 'pay' && editor.kind !== 'plan' && <HomeEditor kind={editor.kind} item={editor.item}
      initialTitle={editor.kind === 'shopping' ? quick : undefined} partner={partner} busy={busy} error={error}
      close={() => open()} save={(id, fields) => save(editor.kind, id, fields, editor.item)} />}
  </section>;
}
