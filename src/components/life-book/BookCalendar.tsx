import { useEffect, useRef, useState } from 'react';
import { Download, Check, Circle, Lock, Pencil, Plus, RefreshCw, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { asDate, exportPlan, fetchCalendar, iso, kinds, pretty, views, type CalendarData, type CalendarProps, type Entry } from './calendarData';
import { CyclePanel } from './CyclePanel';
import { BookEntryEditor } from './BookEntryEditor';

export function BookCalendar(props: CalendarProps) {
  const { client, view, userId } = props;
  const [day, selectDay] = useState(() => iso(new Date()));
  const [data, setData] = useState<CalendarData>();
  const [version, setVersion] = useState(0);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [editor, edit] = useState<Entry | 'new'>();
  const [expanded, setExpanded] = useState(false);
  const refresh = () => setVersion(v => v + 1);
  const today = iso(new Date());
  const cycle = view === 'cycle';
  const joint = view === 'together';
  const journal = view === 'journal';
  const selected = asDate(day);
  const previousStarts = useRef<string[]>([]);

  useEffect(() => {
    let request: AbortController | undefined;
    let timer: number | undefined;
    function clear() {
      window.clearTimeout(timer);
      request?.abort();
      request = undefined;
    }
    function hideDates() {
      if (!cycle) return;
      previousStarts.current = [];
      setData(undefined);
      selectDay(iso(new Date()));
    }
    function load() {
      clear();
      if (document.hidden || !navigator.onLine) {
        hideDates();
        if (!navigator.onLine) setFailed(true);
        return;
      }
      const controller = new AbortController();
      request = controller;
      const timeout = window.setTimeout(() => {
        if (controller.signal.aborted) return;
        controller.abort();
        hideDates();
        setFailed(true);
      }, 8000);
      void fetchCalendar(client, view, controller.signal).then(result => {
        if (controller.signal.aborted) return;
        setFailed(false);
        if (result.role?.reader_id === userId) {
          const previous = previousStarts.current;
          const current = result.starts.map(item => item.started_on);
          selectDay(value => previous.includes(value) && !current.includes(value) ? iso(new Date()) : value);
          previousStarts.current = current;
        } else if (cycle && !result.role) hideDates();
        setData(result);
      }, () => {
        if (controller.signal.aborted) return;
        setFailed(true);
        hideDates();
      }).finally(() => {
        window.clearTimeout(timeout);
        if (request === controller && !document.hidden) timer = window.setTimeout(load, cycle ? 3000 : 8000);
      });
    }
    function hide() { clear(); hideDates(); }
    document.addEventListener('visibilitychange', load);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', load);
    window.addEventListener('offline', load);
    window.addEventListener('online', load);
    load();
    return () => {
      clear();
      document.removeEventListener('visibilitychange', load);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', load);
      window.removeEventListener('offline', load);
      window.removeEventListener('online', load);
    };
  }, [client, cycle, userId, view, version]);

  const entries = data?.entries ?? [];
  const marked = new Set(cycle ? data?.starts.map(start => start.started_on) : entries.map(item => item.day));
  const monthEntries = entries.filter(item => item.day.startsWith(day.slice(0,7)));
  const relevant = expanded ? [...entries] : monthEntries;
  if (journal) relevant.reverse();
  const ordered = [...relevant.filter(item => item.day === day), ...relevant.filter(item => item.day !== day)];
  const canWrite = data && !cycle && (!joint || data.pair);


  async function change(entry: Entry, remove = false) {
    if (busy || (remove && !window.confirm('Удалить запись «' + entry.title + '»?'))) return;
    setBusy(true);
    setProblem('');
    try {
      const table = client.from('nexus_book_entries');
      const action = remove ? table.delete() : table.update({ done: !entry.done });
      const { error } = await action.eq('id', entry.id).eq('revision', entry.revision).select('id').single();
      if (error) throw error;
    } catch { setProblem('Запись могла измениться. Проверь список и повтори действие.'); }
    finally { setBusy(false); refresh(); }
  }

  return <section aria-labelledby="book-calendar-title" className="pb-6 pt-3 md:pt-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <nav className="flex max-w-full flex-wrap gap-0.5 rounded-lg bg-zinc-900 p-1" aria-label="Виды календаря">
        {Object.entries(views).map(([key,label]) => <Button asChild key={key} variant={view === key ? 'secondary' : 'ghost'}
          className="h-10 px-1.5 text-xs min-[365px]:px-2.5 sm:px-4 sm:text-sm">
          <a href={'#life-book/' + key} aria-current={view === key ? 'page' : undefined}>{label}</a>
        </Button>)}
      </nav>
      <Button size="icon" className="size-10" variant="ghost" aria-label="Обновить календарь" onClick={refresh}><RefreshCw /></Button>
    </div>
    {failed && <p role="alert" className="mt-4 text-sm text-red-300">Не удалось обновить календарь. Проверь соединение и обнови ещё раз.</p>}
    <div className="mt-4 flex flex-col gap-3 md:grid md:items-start md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] md:gap-9 lg:mt-8 lg:gap-16">
      <div className="contents md:block md:min-w-0">
        <h2 id="book-calendar-title" className="md:mb-5 text-balance min-w-0 break-words font-serif text-4xl leading-tight tracking-tight sm:text-5xl lg:mb-8 lg:text-6xl">
          {cycle ? 'Календарь цикла' : joint ? 'Наши планы' : journal ? 'Мой журнал' : 'Мои планы'}
        </h2>
        <div className="order-2 min-w-0">
        <Calendar mode="single" required selected={selected} month={selected}
          onSelect={date => selectDay(iso(date))} onMonthChange={date => selectDay(iso(date))}
          startMonth={asDate('1900-01-01')} endMonth={cycle ? asDate(today) : asDate('9999-12-01')}
          disabled={cycle ? { after: asDate(today) } : undefined}
          modifiers={{ marked: date => marked.has(iso(date)) }}
          labels={{
            labelPrevious: () => 'Предыдущий месяц', labelNext: () => 'Следующий месяц',
            labelDayButton: (d, m) => pretty(iso(d)) + (m.today ? ', сегодня' : '') + (m.marked ? ', есть запись' : ''),
          }} />
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-zinc-800 pt-2">
          <p className="text-sm text-zinc-400">{pretty(day)}</p>
          <Button className="h-10" variant="ghost" onClick={() => selectDay(today)}>Сегодня</Button>
        </div>
        </div>
      </div>
      <div className="contents md:block md:min-w-0 md:pt-1">
        {!data && !failed && <p role="status" className="text-sm text-zinc-400">Загружаем календарь…</p>}
        {cycle && data && <CyclePanel {...props} data={data} day={day} today={today} selectDay={selectDay} refresh={refresh} />}
        {!cycle && data && <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="flex items-center gap-2 text-sm text-zinc-300">
              {joint ? <Users className="size-4" /> : <Lock className="size-4" />}
              {joint ? 'Видно вам двоим' : 'Только мне'}
            </h3>
            {canWrite && <Button className="h-11" onClick={() => edit('new')}><Plus aria-hidden="true" />
              {journal ? 'Добавить запись' : 'Добавить план'}</Button>}
          </div>
          {joint && !data.pair && <p className="mt-5 text-zinc-400">Для общих планов нужно подключить второго участника.</p>}
          {canWrite && <div className="order-3 min-w-0">
            <div className="md:mt-5 flex items-center justify-between gap-2 border-b border-zinc-800 pb-2">
              <h3 className="text-lg font-medium first-letter:uppercase">{expanded ? 'Все записи' :
                selected.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</h3>
              <Button variant="ghost" className="h-10 text-zinc-300" onClick={() => setExpanded(!expanded)}>
                {expanded ? 'За месяц' : 'За всё время'}
              </Button>
            </div>
            {problem && <p role="alert" className="mt-3 text-red-300">{problem}</p>}
            {ordered.length === 0 && <p className="mt-6 max-w-sm leading-relaxed text-zinc-400">
              {journal ? 'Здесь можно записать решение, подвести итоги недели или поставить цель на 90 дней.'
                : joint ? 'Выберите день для встречи, поездки или общего дела.' : 'Выбери день и добавь первый план.'}
            </p>}
            <ul className="divide-y divide-zinc-800">
              {ordered.map(item => <li key={item.id} className="py-4">
                <article aria-label={item.title} className="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] items-start gap-3 sm:gap-5">
                  <Button variant={day === item.day ? 'secondary' : 'ghost'} className="h-[52px] flex-col gap-0 px-2"
                    aria-label={'Перейти к ' + pretty(item.day)} onClick={() => selectDay(item.day)}>
                    <span className="text-2xl font-normal tabular-nums">{asDate(item.day).getDate()}</span>
                    <span className="text-xs text-zinc-300">{asDate(item.day).toLocaleDateString('ru-RU', { month: 'short' })}</span>
                  </Button>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-3 text-xs text-zinc-400">
                      <span>{item.done ? 'Готово' : kinds[item.kind]}</span>
                      {joint && <span>{item.owner_id === userId ? 'Моя запись' : 'Запись партнёра'}</span>}
                      {expanded && <span>{item.day.slice(0,4)}</span>}
                    </div>
                    <h4 className={'mt-1 break-words text-lg font-medium ' + (item.done ? 'text-zinc-400 line-through' : '')}>{item.title}</h4>
                    {item.detail && <p className="mt-1 whitespace-pre-line break-words text-sm leading-6 text-zinc-300">{item.detail}</p>}
                    <div className="mt-2 flex flex-wrap gap-1">
                      {item.owner_id === userId && <>
                        {['plan','quarter'].includes(item.kind) && <Button className="h-10 px-2" variant="ghost" disabled={busy} onClick={() => change(item)}>
                          {item.done ? <><Check /> Вернуть</> : <><Circle /> Готово</>}
                        </Button>}
                        <Button variant="ghost" className="size-10" size="icon" aria-label="Изменить запись" title="Изменить запись" onClick={() => edit(item)}><Pencil /></Button>
                        <Button variant="ghost" className="size-10" size="icon" aria-label="Удалить запись" title="Удалить запись" disabled={busy} onClick={() => change(item, true)}><Trash2 /></Button>
                      </>}
                      {!journal && <Button asChild variant="ghost" className="size-10" size="icon">
                        <a download="nexus-plan.ics" title="Скачать план .ics" aria-label="Скачать план .ics"
                          href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(exportPlan(item))}><Download /></a>
                      </Button>}
                    </div>
                  </div>
                </article>
              </li>)}
            </ul>
          </div>}
        </>}
      </div>
    </div>
    {editor && data && <BookEntryEditor {...props} day={day} entry={editor === 'new' ? undefined : editor}
      pair={data.pair} close={date => {
        edit(undefined);
        if (date) selectDay(date);
        refresh();
      }} />}
  </section>;
}
