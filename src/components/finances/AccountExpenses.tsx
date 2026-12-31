import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { money } from '@/finance/ledger';

import { MonthlyLimits } from './MonthlyLimits';

const categories = ['Продукты', 'Дом', 'Транспорт', 'Другое'] as const;
const columns = 'id,paid_by,scope,spent_on,amount_kopeks,category,description';
const selectStyle = 'mt-1 h-9 w-full rounded-md border border-white/10 bg-zinc-900 px-2 text-sm';

type Scope = 'private' | 'shared';
interface Expense {
  id: string;
  paid_by: string;
  scope: Scope;
  spent_on: string;
  amount_kopeks: number;
  category: typeof categories[number];
  description: string;
}

function readAmount(input: string): number | null {
  const match = /^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const amount = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return amount > 0 && amount <= 1_000_000_000 ? amount : null;
}

async function listExpenses(client: SupabaseClient, signal: AbortSignal) {
  const pageSize = 250;
  const expenses: Expense[] = [];
  let lastId: string | null = null;
  for (;;) {
    let query = client.from('nexus_expenses').select(columns).order('id').limit(pageSize).abortSignal(signal);
    if (lastId) query = query.gt('id', lastId);
    const { data, error } = await query.returns<Expense[]>();
    if (error) throw error;
    expenses.push(...data);
    if (data.length < pageSize) return expenses.sort((a, b) => b.spent_on.localeCompare(a.spent_on));
    lastId = data[data.length - 1].id;
  }
}

export function AccountExpenses({ account: { user, client } }: { account: { user: User; client: SupabaseClient } }) {
  const [rows, setRows] = useState<Expense[] | null>(null);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [version, setVersion] = useState(0);
  const [readError, setReadError] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const pendingExpense = useRef<Omit<Expense, 'paid_by'> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    void listExpenses(client, controller.signal).then(result => {
      if (!controller.signal.aborted) {
        setRows(result);
        setReadError(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setReadError(true);
    });
    return () => controller.abort();
  }, [client, version]);

  useEffect(() => {
    const refresh = () => { if (!document.hidden) setVersion(value => value + 1); };
    const timer = window.setInterval(refresh, 3000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const run = async (action: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      pendingExpense.current = null;
      formRef.current?.reset();
      setEditing(null);
      setVersion(value => value + 1);
    } catch {
      setError('Не удалось подтвердить изменение. Обнови список или повтори действие.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const create = (expense: Omit<Expense, 'paid_by'>) => {
    void run(async () => {
      pendingExpense.current = expense;
      const { error } = await client.from('nexus_expenses').upsert(expense, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
      // The first insert might have committed even if the response was lost.
      const confirmation = await client.from('nexus_expenses').select('id')
        .eq('id', expense.id).eq('paid_by', user.id).single();
      if (confirmation.error) throw confirmation.error;
    });
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pendingExpense.current) {
      create(pendingExpense.current);
      return;
    }
    const input = new FormData(event.currentTarget);
    const amount = readAmount(String(input.get('amount')));
    const description = String(input.get('description')).trim();
    if (!amount || !description) {
      setError('Укажи описание и сумму от 0,01 до 10 000 000 ₽ с точностью до копейки.');
      return;
    }
    const fields = {
      description,
      amount_kopeks: amount,
      category: String(input.get('category')) as Expense['category'],
      spent_on: String(input.get('date')),
    };
    if (editing) {
      void run(async () => {
        const { error } = await client.from('nexus_expenses').update(fields).eq('id', editing.id).select('id').single();
        if (error) throw error;
      });
    } else {
      create({ id: crypto.randomUUID(), scope: input.get('scope') as Scope, ...fields });
    }
  };

  const remove = (row: Expense) => {
    if (!window.confirm('Удалить расход «' + row.description + '»?')) return;
    void run(async () => {
      const { error } = await client.from('nexus_expenses').delete().eq('id', row.id).select('id').single();
      if (error) throw error;
    });
  };

  const today = new Date();
  const localDate = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  return <Card className="border-white/10 bg-zinc-900/60">
    <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
      <CardTitle>Расходы участников</CardTitle>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="ghost"><a href="#life-book/finances">Цели и накопления</a></Button>
        <Button variant="outline" size="sm" onClick={() => setVersion(value => value + 1)}>Обновить расходы</Button>
      </div>
    </CardHeader>
    <CardContent className="space-y-5">
      <form ref={formRef} key={editing?.id ?? 'new'} onSubmit={save} className="space-y-3">
        <fieldset disabled={busy || pendingExpense.current !== null} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <legend className="mb-2 text-sm font-medium">{editing ? 'Правка расхода' : 'Новый расход'}</legend>
          <label className="text-sm sm:col-span-2">Описание
            <Input required name="description" maxLength={120} className="mt-1" defaultValue={editing?.description} />
          </label>
          <label className="text-sm">Сумма в ₽
            <Input required name="amount" inputMode="decimal" maxLength={11} className="mt-1"
              defaultValue={editing ? (editing.amount_kopeks / 100).toFixed(2) : ''} />
          </label>
          <label className="text-sm">Дата
            <Input required name="date" type="date" className="mt-1" defaultValue={editing?.spent_on ?? localDate} />
          </label>
          <div className="text-sm">
            <label htmlFor="expense-category">Категория</label>
            <select id="expense-category" name="category" className={selectStyle} defaultValue={editing?.category ?? 'Другое'}>
              {categories.map(category => <option key={category}>{category}</option>)}
            </select>
          </div>
          <div className="text-sm">
            <label htmlFor="expense-scope">Доступ</label>
            <select id="expense-scope" name="scope" className={selectStyle}
              defaultValue={editing?.scope ?? 'private'} disabled={Boolean(editing)}>
              <option value="private">Только мне</option>
              <option value="shared">Общий</option>
            </select>
          </div>
        </fieldset>
        <p className="text-xs text-zinc-400">Укажи, за что ты заплатил. Для общего расхода достаточно короткого описания покупки.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{pendingExpense.current && !busy ? 'Повторить сохранение' : editing ? 'Сохранить правку' : 'Добавить расход'}</Button>
          {editing && <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Отмена</Button>}
        </div>
      </form>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {readError && <p role="alert" className="text-sm text-red-300">Не удалось обновить расходы. Показаны последние полученные данные.</p>}
      {!rows && !readError && <p role="status" className="text-sm text-zinc-400">Загружаем расходы…</p>}
      {rows && <MonthlyLimits client={client} rows={rows} />}
      {rows && (['shared', 'private'] as const).map(scope => {
        const visible = rows.filter(row => row.scope === scope);
        const title = scope === 'shared' ? 'Общие расходы' : 'Личные расходы';
        return <section key={scope} aria-label={title} className="rounded-lg border border-white/10 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">{title}</h2>
            <output aria-label={scope === 'shared' ? 'Общий итог' : 'Личный итог'} className="text-sm font-semibold tabular-nums">
              {money(visible.reduce((sum, row) => sum + row.amount_kopeks, 0))}
            </output>
          </div>
          {visible.length === 0 && <p className="mt-2 text-sm text-zinc-400">Расходов пока нет.</p>}
          <ul className="divide-y divide-white/10">
            {visible.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="break-words text-sm">{row.description}</p>
                <p className="text-xs text-zinc-400">{row.spent_on} · {row.category} · {row.paid_by === user.id ? 'Оплатили вы' : 'Оплатил другой участник'}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums">
                <span>{money(row.amount_kopeks)}</span>
                {row.paid_by === user.id && <>
                  <Button size="sm" variant="ghost" disabled={busy || pendingExpense.current !== null} onClick={() => setEditing(row)}>Править</Button>
                  <Button size="sm" variant="ghost" disabled={busy || pendingExpense.current !== null} onClick={() => remove(row)}>Удалить</Button>
                </>}
              </div>
            </li>)}
          </ul>
        </section>;
      })}
    </CardContent>
  </Card>;
}
