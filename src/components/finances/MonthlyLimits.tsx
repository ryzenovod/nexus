import { useEffect, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { kopeks, money } from '@/finance/ledger';

type Scope = 'private' | 'shared';
type Row = { scope: Scope; spent_on: string; amount_kopeks: number };
type Limit = { scope: Scope; limit_kopeks: number };

export function MonthlyLimits({ client, rows }: { client: SupabaseClient; rows: Row[] }) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [limits, setLimits] = useState<Limit[]>();
  const [editing, setEditing] = useState<Scope>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, reload] = useState(0);
  const monthId = month.getFullYear() + '-' + String(month.getMonth() + 1).padStart(2, '0');
  const monthStart = monthId + '-01';

  useEffect(() => {
    const request = new AbortController();
    setError('');
    void client.from('nexus_month_limits').select('scope,limit_kopeks').eq('month_start', monthStart)
      .abortSignal(request.signal).returns<Limit[]>().then(({ error, data }) => {
        if (request.signal.aborted) return;
        if (error) setError('Не удалось получить лимиты.');
        else setLimits(data);
      });
    return () => request.abort();
  }, [client, monthStart, refresh]);

  function changeMonth(offset: number) {
    setEditing(undefined);
    setLimits(undefined);
    setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1));
  }

  async function save(scope: Scope, event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    let amount = 0;
    const previous = limits?.find(l => l.scope === scope);
    if (event) {
      try { amount = kopeks(String(new FormData(event.currentTarget).get('limit'))); } catch { amount = 0; }
      if (amount < 1 || amount > 1_000_000_000) {
        setError('Укажи от 0,01 до 10 000 000 ₽ с точностью до копейки.');
        return;
      }
    } else if (!window.confirm('Снять этот лимит на месяц?')) return;
    setError('');
    setBusy(true);
    try {
      const table = client.from('nexus_month_limits');
      const command = previous
        ? (event ? table.update({ limit_kopeks: amount }) : table.delete())
          .eq('scope', scope).eq('month_start', monthStart).eq('limit_kopeks', previous.limit_kopeks)
        : table.insert({ month_start: monthStart, scope, limit_kopeks: amount });
      const result = await command.select('scope').single();
      if (result.error) throw result.error;
      setEditing(undefined);
      reload(n => n + 1);
    } catch { setError('Не удалось подтвердить изменение. Обнови лимиты.'); }
    finally { setBusy(false); }
  }

  return <section aria-label="Мои лимиты" className="space-y-3 border-t border-zinc-800 pt-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-medium">Мои лимиты</h3>
      <div className="flex items-center gap-2">
        <Button size="icon" aria-label="Предыдущий месяц расходов" variant="ghost" disabled={busy} onClick={() => changeMonth(-1)}><ChevronLeft /></Button>
        <span className="text-sm first-letter:uppercase">{month.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' })}</span>
        <Button size="icon" aria-label="Следующий месяц расходов" variant="ghost" disabled={busy} onClick={() => changeMonth(1)}><ChevronRight /></Button>
      </div>
    </div>
    <p className="text-sm text-zinc-400">Лимиты видны только тебе. Здесь учитываются расходы, добавленные вручную.</p>
    {error && <div role="alert" className="text-sm text-red-300">{error} <Button variant="link" onClick={() => reload(n => n + 1)}>Обновить лимиты</Button></div>}
    <div className="grid gap-5 md:grid-cols-2">
      {limits && (['private','shared'] as const).map(scope => {
        const total = rows.filter(r => r.spent_on.slice(0,7) === monthId && r.scope === scope)
          .reduce((sum,r) => sum + r.amount_kopeks, 0);
        const limit = limits.find(l => l.scope === scope)?.limit_kopeks;
        const title = scope === 'private' ? 'На личные расходы' : 'На общие расходы';
        return <section aria-label={title} className="space-y-2 text-sm" key={scope}>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h4>{title}</h4>
            {editing !== scope && <Button variant="outline" size="sm" disabled={busy}
              onClick={() => { setError(''); setEditing(scope); }}>{limit ? 'Изменить лимит' : 'Задать лимит'}</Button>}
          </div>
          <p className="font-medium tabular-nums">{money(total)}{limit ? ' из ' + money(limit) : ''}</p>
          {limit && <>
            <Progress aria-label={title} value={Math.min(100, Math.floor(100 * total / limit))} className="h-1" />
            <p className={total > limit ? 'text-amber-300' : 'text-zinc-400'}>{total > limit ? 'Превышение на ' + money(total - limit) : 'Осталось ' + money(limit - total)}</p>
          </>}
          {editing === scope && <form className="flex flex-wrap items-end gap-2" onSubmit={event => save(scope, event)}>
            <label className="grid gap-1">Лимит в ₽
              <Input required inputMode="decimal" maxLength={14} name="limit" className="text-base" defaultValue={limit ? (limit / 100).toFixed(2) : ''} />
            </label>
            <Button disabled={busy}>Сохранить лимит</Button>
            {limit && <Button variant="ghost" type="button" disabled={busy} onClick={() => save(scope)}>Снять лимит</Button>}
            <Button variant="ghost" type="button" disabled={busy} onClick={() => { setEditing(undefined); setError(''); }}>Отмена</Button>
          </form>}
        </section>;
      })}
    </div>
  </section>;
}
