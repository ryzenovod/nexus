import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { kinds, plusDays, type CalendarProps, type Entry, type Kind } from './calendarData';

type Props = CalendarProps & {
  planOnly?: boolean;
  initialKind?: 'milestone' | 'plan';
  entry?: Entry; pair: string | null; day: string;
  close: (day?: string) => void;
};

const prompts: Partial<Record<Kind, string>> = {
  review: 'Что получилось? Что забрало время? Что поменять на следующей неделе?',
  quarter: 'По какому результату ты поймёшь, что цель достигнута?',
  decision: 'Почему выбрал этот вариант? Когда стоит пересмотреть решение?',
  health: 'Что важно запомнить или спросить на приёме?',
  idea: 'Как проверить идею за один день?',
};

export function BookEntryEditor({ client, view, pair, day, entry, close, initialKind, planOnly }: Props) {
  const journal = view === 'journal';
  const [id] = useState(() => entry?.id ?? crypto.randomUUID());
  const [kind, setKind] = useState<Kind>(entry?.kind ?? initialKind ?? (journal ? 'note' : 'plan'));
  const [date, setDate] = useState(entry?.day ?? day);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const shared = view === 'together';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || (shared && !pair)) return;
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') ?? '').trim();
    const detail = String(form.get('detail') ?? '').trim();
    if (!title) { setError('Добавь название.'); return; }
    setSaving(true);
    setError('');
    try {
      const table = client.from('nexus_book_entries');
      const fields = { day: date, title, detail };
      const result = entry
        ? await table.update(fields).eq('id', id).eq('revision', entry.revision).select('id').maybeSingle()
        : await table.upsert({ id, kind, pair_id: pair, ...fields }, { onConflict: 'id', ignoreDuplicates: true }).select('id').maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) {
        const saved = await client.from('nexus_book_entries').select('day,title,detail,kind,pair_id').eq('id', id).single();
        if (saved.error || saved.data.day !== date || saved.data.title !== title || saved.data.detail !== detail
          || saved.data.kind !== kind || saved.data.pair_id !== pair) {
          setError('Запись уже изменилась. Закрой окно и сверь данные перед правкой.');
          return;
        }
      }
      close(date);
    } catch { setError('Не удалось подтвердить запись. Повтори сохранение.'); }
    finally { setSaving(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !saving) close(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{entry ? 'Изменить запись' : journal ? 'Запись в журнале' : shared ? (kind === 'milestone' ? 'Общее воспоминание' : 'Общий план') : 'Личный план'}</DialogTitle>
        <DialogDescription>{shared ? 'Название, дату и описание увидите вы оба.' : 'Запись видна только тебе.'}</DialogDescription>
      </DialogHeader>
      <form className="grid gap-4 text-sm" onSubmit={submit}>
        <div className={planOnly ? "grid grid-cols-1" : "grid grid-cols-1 gap-3 sm:grid-cols-2"}>
          {!planOnly && <label className="grid gap-1.5">Тип записи
            <select className="h-11 min-w-0 rounded-md border border-input bg-background px-2 text-base" disabled={!!entry || saving}
              value={kind} onChange={event => {
                const next = event.target.value as Kind;
                if (next === 'quarter') setDate(plusDays(day, 89));
                else if (kind === 'quarter') setDate(day);
                setKind(next);
              }}>
              {Object.entries(kinds).filter(([key]) => journal !== ['plan','milestone'].includes(key))
                .map(([value,label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>}
          <label className="grid min-w-0 gap-1.5">{kind === 'quarter' ? 'Проверить результат' : 'Дата'}
            <Input required type="date" min="1900-01-01" max="9999-12-31" className="h-11 min-w-0 text-base [color-scheme:dark]"
              value={date} onChange={event => setDate(event.target.value)} />
          </label>
        </div>
        <label className="grid gap-1.5">Название<Input required name="title" defaultValue={entry?.title} maxLength={120} className="h-11 text-base" /></label>
        <label className="grid gap-1.5">Описание
          <textarea name="detail" className="min-h-28 rounded-md border border-input bg-transparent p-3 text-base placeholder:text-zinc-400 focus-visible:ring-2 focus-visible:ring-ring"
            maxLength={1500} placeholder={prompts[kind]} defaultValue={entry?.detail} />
        </label>
        {error && <p role="alert" className="text-red-300">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="ghost" disabled={saving} onClick={() => close()}>Отмена</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Сохраняем…' : shared ? 'Сохранить для двоих' : 'Сохранить лично'}</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}
