import { useState } from 'react';
import { CalendarPlus, FileUp, Lock, Trash2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { daysBetween, importStartOptions, pretty, type CalendarData, type CalendarProps, type Start } from './calendarData';

type Props = CalendarProps & {
  data: CalendarData; day: string; today: string;
  selectDay: (day: string) => void; refresh: () => void;
};

export function CyclePanel({ data: { role, starts }, client, userId, day, today, selectDay, refresh }: Props) {
  const [dialog, setDialog] = useState<'add' | 'import' | 'all' | Start | null>(null);
  const [options, setOptions] = useState<string[]>([]);
  const [draft, setDraft] = useState(day);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [historySize, setHistorySize] = useState(4);
  if (!role) return <p className="text-zinc-400">Календарь цикла для этого аккаунта не подключён.</p>;

  const owner = role.owner_id === userId;
  const last = starts.find(item => item.started_on <= today);
  const selected = starts.find(item => item.started_on === day);
  const sharing = dialog && typeof dialog === 'object' ? dialog : null;
  const shared = starts.some(item => item.shared);
  const add = dialog === 'add' || dialog === 'import';

  function open(next: typeof dialog) {
    setError('');
    setDraft(day);
    setOptions([]);
    setDialog(next);
  }

  async function save(remove?: Start) {
    if (!owner || pending || !role) return;
    if (remove && !window.confirm('Удалить отметку за ' + pretty(remove.started_on) + '?')) return;
    setError('');
    setPending(true);
    try {
      const table = client.from('nexus_cycle_starts');
      if (remove) {
        const { error } = await table.delete().eq('id', remove.id).select('id').single();
        if (error) throw error;
      } else if (sharing) {
        const { error } = await table.update({ shared: !sharing.shared }).eq('id', sharing.id)
          .eq('shared', sharing.shared).select('id').single();
        if (error) throw error;
      } else if (dialog === 'all') {
        const { error } = await table.update({ shared: false }).eq('owner_id', userId).eq('shared', true);
        if (error) throw error;
      } else if (add) {
        if (draft > today || draft < '1900-01-01' || starts.some(s => s.started_on === draft)) {
          setError('Выбери прошедший день или сегодня без отметки.');
          return;
        }
        const { error } = await table.insert({ started_on: draft, pair_id: role.pair_id, reader_id: role.reader_id })
          .select('id').single();
        if (error) throw error;
        selectDay(draft);
      }
      setDialog(null);
      refresh();
    } catch {
      setError('Изменение не подтверждено. Проверь календарь и повтори при необходимости.');
      refresh();
    } finally { setPending(false); }
  }

  async function importFile(file?: File) {
    setOptions([]);
    setError('');
    if (!file) return;
    if (file.size > 2_000_000) { setError('Выбери файл .ics до 2 МБ.'); return; }
    try {
      const dates = importStartOptions(await file.text(), today).filter(date => !starts.some(s => s.started_on === date));
      setOptions(dates);
      if (dates.length) setDraft(dates[0]);
      else setError('Новых прошедших дат без повторений в файле нет.');
    } catch { setError('Не удалось прочитать файл календаря.'); }
  }

  return <section aria-label="Начало цикла" className="contents md:block md:min-w-0">
    <div>
    {last ? <>
      <h3 className="text-xl tabular-nums sm:text-2xl">{daysBetween(last.started_on, today) + 1}-й день с этой отметки</h3>
      <p className="mt-1 text-sm text-zinc-300">{owner ? 'Последняя отметка' : 'Последняя дата от Ани'} — {pretty(last.started_on)}</p>
    </> : <h3 className="text-xl">{owner ? 'Отметь первый день цикла' : 'Аня пока не открыла ни одной даты'}</h3>}
    <p className="mt-2 max-w-md text-sm leading-5 text-zinc-400">
      {owner ? 'Новые отметки видны только тебе. Доступ Егору открывается отдельно.'
        : 'Здесь видны только даты, которыми Аня поделилась с тобой.'}
    </p>
    {owner && <div className="mt-5 flex flex-wrap gap-2">
      <Button className="h-11" disabled={pending || day > today || !!selected} onClick={() => open('add')}>
        <CalendarPlus aria-hidden="true" /> Отметить начало
      </Button>
      <Button className="h-11" variant="outline" disabled={pending} onClick={() => open('import')}>
        <FileUp aria-hidden="true" /> Из файла .ics
      </Button>
    </div>}
    </div>
    {starts.length > 0 && <div className="order-3 border-t border-zinc-800 md:mt-6">
      <h3 className="pt-4 text-sm font-medium">{owner ? 'История и доступ' : 'Открытые даты'}</h3>
      <ul className="divide-y divide-zinc-800">
        {(selected && !starts.slice(0, historySize).includes(selected)
          ? [selected, ...starts.slice(0, historySize)] : starts.slice(0, historySize)).map(item =>
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-1 py-2">
            <Button className="h-11 px-1 tabular-nums" variant="ghost" aria-pressed={day === item.started_on}
              onClick={() => selectDay(item.started_on)}>{pretty(item.started_on)}</Button>
            {owner && <div className="flex items-center gap-1">
              <Button variant={item.shared ? 'secondary' : 'ghost'} className="h-11 px-2" disabled={pending} onClick={() => open(item)}>
                {item.shared ? <><Users aria-hidden="true" /> Закрыть доступ</> : <><Lock aria-hidden="true" /> Открыть Егору</>}
              </Button>
              <Button variant="ghost" size="icon" aria-label={'Удалить отметку за ' + pretty(item.started_on)}
                className="size-11 text-zinc-400" disabled={pending} onClick={() => save(item)}><Trash2 /></Button>
            </div>}
          </li>)}
      </ul>
      <div className="flex flex-wrap justify-between gap-2">
        {starts.length > historySize && <Button variant="ghost" onClick={() => setHistorySize(n => n + 12)}>Раньше</Button>}
        {owner && shared && <Button variant="link" className="px-1 text-zinc-300" disabled={pending} onClick={() => open('all')}>Скрыть все даты</Button>}
      </div>
    </div>}
    {error && !dialog && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {owner && <Dialog open={dialog !== null} onOpenChange={visible => { if (!pending && !visible) open(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{add ? 'Начало цикла' : dialog === 'all' ? 'Скрыть все даты от Егора?' : sharing?.shared ? 'Закрыть доступ к дате?' : 'Открыть дату Егору?'}</DialogTitle>
          <DialogDescription>{add ? 'Сохраним только дату в твоём личном календаре.'
            : dialog === 'all' ? 'Все отметки останутся в твоём календаре.'
            : sharing?.shared ? 'Дата исчезнет из календаря Егора после обновления.'
            : 'Егор увидит выбранную дату и сколько дней с неё прошло. Доступ можно отозвать.'}</DialogDescription>
        </DialogHeader>
        {dialog === 'add' && <label className="grid gap-2 text-sm">Первый день
          <Input type="date" min="1900-01-01" max={today} value={draft} className="h-11 text-base [color-scheme:dark]"
            onChange={event => setDraft(event.target.value)} />
        </label>}
        {dialog === 'import' && <>
          <label className="grid gap-2 text-sm">Файл календаря
            <Input type="file" accept=".ics,text/calendar" onChange={event => void importFile(event.target.files?.[0])} />
          </label>
          <p className="text-sm leading-5 text-zinc-400">Файл читается на устройстве. Выбери одно событие на весь день без повторов и подтверди дату начала.</p>
          {options.length > 0 && <label className="grid gap-2 text-sm">Дата из файла
            <select className="h-11 rounded-md border border-input bg-background px-2 text-base" value={draft}
              onChange={event => setDraft(event.target.value)}>{options.map(date => <option key={date} value={date}>{pretty(date)}</option>)}</select>
          </label>}
        </>}
        {sharing && <p className="text-xl">{pretty(sharing.started_on)}</p>}
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => open(null)}>Отмена</Button>
          <Button disabled={pending || (dialog === 'import' && !options.length) || (add && !draft)} onClick={() => save()}>
            {pending ? 'Сохраняем…' : add ? 'Сохранить лично' : dialog === 'all' ? 'Скрыть всё' : sharing?.shared ? 'Скрыть дату' : 'Поделиться датой'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </section>;
}
