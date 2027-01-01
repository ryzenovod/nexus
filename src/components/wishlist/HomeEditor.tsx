import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { amountInKopeks, dayLabel, rhythms, today, type HomeFields, type HomeItem, type ItemKind, type Payment } from './homeData';

type Common = { close: () => void; busy: boolean; error: string };
const field = 'mt-1 h-11 min-w-0 w-full rounded-xl border border-input bg-zinc-950 px-3 text-base [color-scheme:dark]';
const grid = 'grid min-w-0 grid-cols-1 gap-3 text-sm text-zinc-300';
const placeholders = { shopping: 'Что купить?', chore: 'Например, сменить постельное бельё', bill: 'Например, интернет' };
const headings = { shopping: 'Новая покупка', chore: 'Новая обязанность', bill: 'Новый платёж' };
const priceError = 'Укажите сумму от 0,01 до 10 000 000 ₽ с точностью до копейки.';

export function HomeEditor({ kind, item, partner, close, save, busy, error, initialTitle }: Common & {
  kind: ItemKind; item?: HomeItem; partner: string; initialTitle?: string;
  save: (id: string, fields: HomeFields) => void;
}) {
  const [id] = useState(() => item?.id ?? crypto.randomUUID());
  const [cadence, setCadence] = useState<HomeFields['cadence']>(item?.cadence ?? (kind === 'bill' ? 'monthly' : 'once'));
  const [warning, setWarning] = useState('');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const text = (key: string) => String(data.get(key) ?? '').trim();
    const title = text('title');
    const amount = kind === 'bill' ? amountInKopeks(text('amount')) : null;
    if (!title) return setWarning('Введите название.');
    if (kind === 'bill' && !amount) return setWarning(priceError);
    setWarning('');
    save(id, { title, detail: text('detail'), assignee: text('assignee') as HomeFields['assignee'],
      cadence, amount_kopeks: amount, due_on: text('due') || null });
  }
  return <Dialog open onOpenChange={v => { if (!v && !busy) close(); }}>
    <DialogContent className="rounded-3xl p-5 sm:max-w-md">
      <DialogHeader className="pr-6 text-left">
        <DialogTitle>{item ? 'Изменить запись' : headings[kind]}</DialogTitle>
        <DialogDescription>Видно вам обоим. Любой из вас может отметить выполнение.</DialogDescription>
      </DialogHeader>
      <form className={grid} onSubmit={submit}>
        <label>Название<Input className={field} required name="title" maxLength={120} defaultValue={item?.title ?? initialTitle} placeholder={placeholders[kind]} /></label>
        {kind === 'bill' && <label>Сумма, ₽<Input className={field} required name="amount" inputMode="decimal" placeholder="1500"
          defaultValue={item?.amount_kopeks ? item.amount_kopeks / 100 : ''} /></label>}
        <label>Кто отвечает<select className={field} name="assignee" defaultValue={item?.assignee ?? 'both'}>
          <option value="both">Вместе</option><option value="owner">Я</option><option value="partner">{partner}</option>
        </select></label>
        {kind !== 'shopping' && <>
          <label>Повтор<select className={field} value={cadence} onChange={e => setCadence(e.target.value as HomeFields['cadence'])}>
            {Object.entries(rhythms).filter(([id]) => !(kind === 'bill' && id === 'daily')).map(([id, label]) =>
              <option value={id} key={id}>{label}</option>)}
          </select></label>
          <label>{kind === 'bill' ? 'Ближайшая оплата' : 'Срок'}<Input name="due" className={field} type="date"
            min="1900-01-01" max="9999-12-31" required={kind === 'bill' || cadence !== 'once'}
            defaultValue={item ? item.due_on ?? '' : today()} /></label>
        </>}
        <label>{kind === 'shopping' ? 'Количество или заметка' : 'Заметка'}
          <Input name="detail" className={field} maxLength={400} defaultValue={item?.detail} placeholder={kind === 'shopping' ? 'Например, 2 упаковки' : 'Необязательно'} />
        </label>
        {(warning || error) && <p role="alert" className="text-rose-300">{warning || error}</p>}
        <Button className="h-11 rounded-full" disabled={busy}>{busy ? 'Сохраняем…' : item ? 'Сохранить' : 'Добавить для двоих'}</Button>
      </form>
    </DialogContent>
  </Dialog>;
}

export function BillDialog({ item, close, busy, error, save }: Common & { item: HomeItem; save: (p: Payment) => void }) {
  const [book, setBook] = useState(true);
  const [warning, setWarning] = useState('');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const amount = amountInKopeks(String(data.get('amount')));
    if (!amount) return setWarning(priceError);
    setWarning('');
    save({ op: book ? 'book' : 'mark', amount, paid: String(data.get('paid')) });
  }
  return <Dialog open onOpenChange={v => { if (!v && !busy) close(); }}>
    <DialogContent className="rounded-3xl p-5 sm:max-w-md">
      <DialogHeader className="pr-6 text-left">
        <DialogTitle className="[overflow-wrap:anywhere]">{item.title}</DialogTitle>
        <DialogDescription>Срок · {item.due_on && dayLabel(item.due_on, today())}. Деньги со счёта не списываются.</DialogDescription>
      </DialogHeader>
      <form className={grid} onSubmit={submit}>
        <label>Фактическая сумма, ₽<Input className={field} name="amount" inputMode="decimal" required defaultValue={(item.amount_kopeks ?? 0) / 100} /></label>
        <label>Дата оплаты<Input className={field} type="date" name="paid" required min="1900-01-01" max={today()} defaultValue={today()} /></label>
        <label className="flex items-start gap-3 rounded-2xl bg-white/5 p-3">
          <input type="checkbox" className="mt-1 size-4 shrink-0 accent-white" checked={book} onChange={e => setBook(e.target.checked)} />
          <span>Записать в общие расходы<span className="mt-1 block text-xs text-zinc-400">Плательщиком будете вы. Снимите галочку, если расход уже учтён.</span></span>
        </label>
        {(warning || error) && <p role="alert" className="text-rose-300">{warning || error}</p>}
        <Button className="h-11 rounded-full" disabled={busy}>{busy ? 'Сохраняем…' : book ? 'Подтвердить и записать' : 'Только отметить'}</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
