import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { History, Lock, Pencil, Plus, RefreshCw, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { kopeks, money } from '@/finance/ledger';

type Scope = 'private' | 'shared';
type Goal = {
  id: string;
  owner_id: string;
  pair_id: string | null;
  title: string;
  target_kopeks: number;
  saved_kopeks: string;
};
type Entry = { id: string; contributed_by: string; amount_kopeks: number; created_at: string };
type Editor = { kind: 'new'; pairId: string | null } | { kind: 'edit' | 'add'; goal: Goal };
type Snapshot = { pairId: string | null; goals: Goal[] };
type Account = { client: SupabaseClient; userId: string };

const maxKopeks = 1_000_000_000;
const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' });
const scopeButton = 'text-zinc-300 aria-pressed:bg-zinc-700 aria-pressed:text-zinc-50 focus-visible:ring-2 active:bg-zinc-800';

function sumLabel(value: bigint) {
  return rubles.formatToParts(value / 100n).map(part =>
    part.type === 'fraction' ? String(value % 100n).padStart(2, '0') : part.value,
  ).join('');
}

async function loadGoals(client: SupabaseClient, signal: AbortSignal): Promise<Snapshot> {
  const membership = await client.from('nexus_savings_pair_members').select('pair_id').abortSignal(signal).maybeSingle<{ pair_id: string }>();
  if (membership.error) throw membership.error;
  const goals: Goal[] = [];
  const pageSize = 100;
  let after = '';
  for (;;) {
    let query = client.from('nexus_savings_summary')
      .select('id,owner_id,pair_id,title,target_kopeks,saved_kopeks').order('id').limit(pageSize).abortSignal(signal);
    if (after) query = query.gt('id', after);
    const { data, error } = await query.returns<Goal[]>();
    if (error) throw error;
    goals.push(...data);
    if (data.length < pageSize) return {
      pairId: membership.data?.pair_id ?? null,
      goals: goals.sort((a, b) => a.title.localeCompare(b.title, 'ru')),
    };
    after = data[data.length - 1].id;
  }
}

export function SavingsGoals({ client, userId }: Account) {
  const [scope, setScope] = useState<Scope>('private');
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [warning, setWarning] = useState(false);
  const [version, setVersion] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [history, setHistory] = useState<Goal | null>(null);
  const refresh = () => setVersion(value => value + 1);

  useEffect(() => {
    const request = new AbortController();
    void loadGoals(client, request.signal).then(result => {
      if (request.signal.aborted) return;
      setSnapshot(result);
      setWarning(false);
    }, () => {
      if (!request.signal.aborted) setWarning(true);
    });
    return () => request.abort();
  }, [client, version]);

  useEffect(() => {
    const updateIfVisible = () => { if (!document.hidden) refresh(); };
    const timer = window.setInterval(updateIfVisible, 5000);
    document.addEventListener('visibilitychange', updateIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', updateIfVisible);
    };
  }, []);

  const pairId = snapshot?.pairId ?? null;
  const canCreate = Boolean(snapshot && (scope === 'private' || pairId));
  const visible = snapshot?.goals.filter(goal => (goal.pair_id === null) === (scope === 'private')) ?? [];

  return (
    <section aria-labelledby="saving-goals-title" className="space-y-6 py-7 lg:py-10">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 id="saving-goals-title" className="text-balance font-serif text-5xl leading-tight tracking-tight sm:text-6xl">Цели и накопления</h2>
          <p className="mt-2 text-sm text-zinc-400">Учитывай деньги, которые уже отложены на цель.</p>
        </div>
        {canCreate && <Button onClick={() => setEditor({ kind: 'new', pairId: scope === 'shared' ? pairId : null })}>
          <Plus aria-hidden="true" /> Новая цель
        </Button>}
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
        <div role="group" aria-label="Доступ к целям" className="flex gap-1 rounded-lg bg-muted p-1">
          <Button variant="ghost" size="sm" className={scopeButton} aria-pressed={scope === 'private'}
            onClick={() => setScope('private')}><Lock aria-hidden="true" /> Мои</Button>
          <Button variant="ghost" size="sm" className={scopeButton} aria-pressed={scope === 'shared'}
            onClick={() => setScope('shared')}><Users aria-hidden="true" /> Вместе</Button>
        </div>
        <Button size="icon" variant="ghost" aria-label="Обновить цели" title="Обновить цели" onClick={refresh}>
          <RefreshCw aria-hidden="true" />
        </Button>
      </div>

      {warning && <p role="alert" className="text-sm text-red-300">Не удалось обновить цели. Попробуй ещё раз.</p>}
      {!snapshot && !warning && <p role="status" className="text-sm text-zinc-400">Загружаем цели…</p>}
      {snapshot && visible.length === 0 && (
        <p className="text-zinc-400">
          {scope === 'private' ? 'Пока нет личных целей.' : pairId ? 'Пока нет общих целей.' : 'Общие цели появятся после подключения второго участника.'}
        </p>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {visible.map(goal => {
          const saved = BigInt(goal.saved_kopeks);
          const target = BigInt(goal.target_kopeks);
          const percent = saved >= target ? 100 : Number(saved * 100n / target);
          return (
            <article key={goal.id} aria-labelledby={'savings-title-' + goal.id} className="min-w-0 space-y-4 rounded-xl border border-zinc-800 p-5 sm:p-6">
              <div className="flex items-start justify-between gap-2">
                <h3 id={'savings-title-' + goal.id} className="min-w-0 break-words text-lg font-medium">{goal.title}</h3>
                {goal.owner_id === userId && <Button size="icon" variant="ghost" aria-label="Изменить цель"
                  title="Изменить цель" onClick={() => setEditor({ kind: 'edit', goal })}>
                  <Pencil aria-hidden="true" />
                </Button>}
              </div>
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <output aria-label="Накоплено" className="break-all text-2xl font-medium tabular-nums">{sumLabel(saved)}</output>
                <span className="text-sm text-zinc-400">из {money(goal.target_kopeks)}</span>
              </div>
              <Progress aria-label="Прогресс накоплений" value={percent} />
              <p className="text-sm text-zinc-400">{saved >= target ? 'Цель достигнута' : 'Осталось ' + sumLabel(target - saved)}</p>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => setEditor({ kind: 'add', goal })}>Добавить взнос</Button>
                <Button variant="ghost" onClick={() => setHistory(goal)}><History aria-hidden="true" /> История</Button>
              </div>
            </article>
          );
        })}
      </div>

      {editor && <GoalEditor action={editor} client={client} userId={userId} onClose={() => setEditor(null)}
        onSaved={() => { setEditor(null); refresh(); }} />}
      {history && <GoalHistory goal={history} client={client} userId={userId} onClose={() => setHistory(null)} onChanged={refresh} />}
    </section>
  );
}

function GoalEditor({ action, client, userId, onClose, onSaved }: Account & {
  action: Editor;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<{ id: string; title: string; amount: number } | null>(null);
  const inFlight = useRef(false);
  const title = action.kind === 'new' ? 'Новая цель' : action.kind === 'edit' ? 'Изменить цель' : 'Добавить взнос';
  const isContribution = action.kind === 'add';
  const isShared = action.kind === 'new' ? Boolean(action.pairId) : Boolean(action.goal.pair_id);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const form = new FormData(event.currentTarget);
    let row = pending.current;
    if (!row) {
      try {
        const amount = kopeks(String(form.get('amount') ?? ''));
        const name = String(form.get('title') ?? '').trim();
        if (amount <= 0 || amount > maxKopeks || (!isContribution && !name)) throw new Error();
        row = { id: crypto.randomUUID(), title: name, amount };
      } catch {
        setError('Заполни поля и введи сумму от 0,01 до 10 000 000 ₽.');
        return;
      }
    }

    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      if (action.kind === 'edit') {
        const result = await client.from('nexus_savings_goals').update({ title: row.title, target_kopeks: row.amount })
          .eq('id', action.goal.id).eq('title', action.goal.title).eq('target_kopeks', action.goal.target_kopeks).select('id').maybeSingle();
        if (result.error) throw result.error;
        if (!result.data) {
          setError('Цель изменилась в другом окне. Обнови список и открой её снова.');
          return;
        }
      } else {
        pending.current = row;
        if (action.kind === 'new') {
          const result = await client.from('nexus_savings_goals').upsert({
            id: row.id, pair_id: action.pairId, title: row.title, target_kopeks: row.amount,
          }, { onConflict: 'id', ignoreDuplicates: true });
          if (result.error) throw result.error;
          const confirmed = await client.from('nexus_savings_goals').select('id').eq('id', row.id).eq('owner_id', userId).single();
          if (confirmed.error) throw confirmed.error;
        } else {
          const result = await client.from('nexus_savings_entries').upsert({
            id: row.id, goal_id: action.goal.id, amount_kopeks: row.amount,
          }, { onConflict: 'id', ignoreDuplicates: true });
          if (result.error) throw result.error;
          const confirmed = await client.from('nexus_savings_entries').select('id').eq('id', row.id)
            .eq('contributed_by', userId).single();
          if (confirmed.error) throw confirmed.error;
        }
      }
      onSaved();
    } catch {
      setError('Не удалось подтвердить сохранение. Попробуй ещё раз.');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{action.kind === 'add' ? action.goal.title : isShared ? 'Доступна вам обоим' : 'Доступна только тебе'}</DialogDescription>
      </DialogHeader>
      <form className="space-y-4" onSubmit={submit}>
        <fieldset className="grid gap-4" disabled={busy || Boolean(pending.current)}>
          {!isContribution && <label className="grid gap-2 text-sm">Название
            <Input required name="title" maxLength={100} defaultValue={action.kind === 'edit' ? action.goal.title : ''} />
          </label>}
          <label className="grid gap-2 text-sm">{isContribution ? 'Сумма взноса в ₽' : 'Целевая сумма в ₽'}
            <Input required name="amount" inputMode="decimal" maxLength={16}
              defaultValue={action.kind === 'edit' ? (action.goal.target_kopeks / 100).toFixed(2) : ''} />
          </label>
        </fieldset>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <DialogFooter>
          <Button type="submit" disabled={busy}>
            {busy ? 'Сохраняем…' : pending.current ? 'Повторить сохранение' : isContribution ? 'Записать взнос' : 'Сохранить цель'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

function GoalHistory({ goal, client, userId, onClose, onChanged }: Account & {
  goal: Goal;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [entries, setEntries] = useState<Entry[]>();
  const pageSize = 10;
  const [page, setPage] = useState(0);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const request = new AbortController();
    void client.from('nexus_savings_entries').select('id,contributed_by,amount_kopeks,created_at')
      .eq('goal_id', goal.id).order('created_at', { ascending: false }).order('id', { ascending: false })
      .range(page * pageSize, (page + 1) * pageSize).abortSignal(request.signal).returns<Entry[]>().then(result => {
        if (request.signal.aborted) return;
        if (result.error) setError('Не удалось загрузить взносы.');
        else setEntries(result.data);
      }, () => {
        if (!request.signal.aborted) setError('Не удалось загрузить взносы.');
      });
    return () => request.abort();
  }, [client, goal.id, page, version]);

  async function remove(entry: Entry) {
    if (busy || !window.confirm('Удалить взнос на ' + money(entry.amount_kopeks) + '?')) return;
    setBusy(true);
    setError('');
    try {
      const { error: failure } = await client.from('nexus_savings_entries').delete().eq('id', entry.id);
      if (failure) throw failure;
      setVersion(current => current + 1);
      onChanged();
    } catch {
      setError('Не удалось удалить взнос.');
    } finally {
      setBusy(false);
    }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>История взносов</DialogTitle>
        <DialogDescription>{goal.title}</DialogDescription>
      </DialogHeader>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!entries && !error && <p role="status" className="text-sm text-zinc-400">Загружаем взносы…</p>}
      {entries?.length === 0 && <p className="text-sm text-zinc-400">Пока нет взносов.</p>}
      {entries && (
        <ul className="divide-y divide-zinc-800">
          {entries.slice(0, pageSize).map(entry => <li key={entry.id} className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="tabular-nums">{money(entry.amount_kopeks)}</p>
              <p className="text-sm text-zinc-400">
                {new Date(entry.created_at).toLocaleDateString('ru-RU')}
                {goal.pair_id && (entry.contributed_by === userId ? ' — мой взнос' : ' — взнос партнёра')}
              </p>
            </div>
            {entry.contributed_by === userId && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove(entry)}>
              Удалить взнос
            </Button>}
          </li>)}
        </ul>
      )}
      {entries && (page > 0 || entries.length > pageSize) && <div className="flex justify-between gap-2">
        <Button variant="ghost" disabled={page === 0} onClick={() => setPage(current => current - 1)}>Назад</Button>
        <Button variant="ghost" disabled={entries.length <= pageSize} onClick={() => setPage(current => current + 1)}>Дальше</Button>
      </div>}
    </DialogContent>
  </Dialog>;
}
