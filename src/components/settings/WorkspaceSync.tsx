import { useEffect, useRef, useState, type RefObject } from 'react';
import { Cloud, CloudOff, RefreshCw } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { createMemberStore } from '@/store/useNexusStore';
import { fields, labels, materialize, merge, project, stable, type Conflict, type RecordsMap } from '@/services/workspace';
import type { Member } from '@/services/member';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Store = ReturnType<typeof createMemberStore>;
type Resolution = Conflict & { keep: 'local' | 'cloud' };
const table = 'nexus_private_workspace';
const messages = {
  start: 'Подключить данные', loading: 'Сверяем…', pending: 'Сохраняем…',
  done: 'Сохранено', conflict: 'Выбрать версию', error: 'Ошибка синхронизации'
};
type Phase = keyof typeof messages;
const summary = (value: Conflict['local']) => value
  ? String(value.title ?? value.bankName ?? value.serviceName ?? value.courseName ?? value.subjectName ?? '')
  : 'Удалено';

export function WorkspaceSync({ store, client, userId, member, flush }: {
  flush: RefObject<() => Promise<void>>;
  store: Store; client: SupabaseClient; userId: string; member: Member;
}) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [lastSaved, setLastSaved] = useState('');
  const [open, setOpen] = useState(false);
  const [conflict, setConflict] = useState<Conflict>();
  const run = useRef<(choice?: Resolution) => void>(() => {});
  const approved = useRef(false);

  useEffect(() => {
    let stop = false, running = false, rerun = false, applying = false;
    let timer: ReturnType<typeof setTimeout>;
    let dirty = false;
    let active: Promise<void> | undefined;
    function saved() {
      dirty = false;
      setPhase('done');
      setLastSaved(new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }));
    }
    let choices: Resolution[] = [];
    const defaults = store.getInitialState();
    const snapshot = () => project(store.getState(), defaults, member);
    const signal = new AbortController();
    try {
      if (store.getState().cloudCheckpoint || !Object.keys(snapshot()).length) approved.current = true;
    } catch { setPhase('error'); }
    if (!approved.current) setPhase('start');

    function queue(delay: number) {
      if (!approved.current || stop) return;
      clearTimeout(timer);
      timer = setTimeout(sync, delay);
    }

    function sync() {
      if (running) { rerun = true; return active; }
      active = synchronize();
      return active;
    }

    async function synchronize() {
      if (!approved.current || stop) return;
      running = true;
      try {
        const base = store.getState().cloudCheckpoint;
        const read = await client.from(table).select('revision').eq('owner_id', userId)
          .abortSignal(signal.signal).maybeSingle();
        if (read.error) throw read.error;
        let revision: number = read.data?.revision ?? 0;
        if (base && revision < base.revision) throw Error('Missing version');
        let remote: RecordsMap = base?.records ?? {};
        if (revision && revision !== base?.revision) {
          const full = await client.from(table).select('revision,records').eq('owner_id', userId)
            .abortSignal(signal.signal).single();
          if (full.error) throw full.error;
          remote = full.data.records;
          revision = full.data.revision;
        }
        if (stop) return;
        const local = snapshot();
        const { records, conflicts } = merge(base?.records ?? {}, local, remote, choices);
        if (conflicts.length) {
          setConflict(conflicts[0]);
          setPhase('conflict');
          return;
        }
        setConflict(undefined);
        const changed = stable(records) !== stable(remote);
        if (!changed && base?.revision === revision && !choices.length) {
          saved();
          return;
        }
        // Validate the entire round trip before committing or changing the local store.
        materialize(records, store.getState(), defaults, member);
        if (changed) {
          const write = revision
            ? client.from(table).update({ records }).eq('owner_id', userId).eq('revision', revision)
            : client.from(table).insert({ records });
          const saved = await write.select('revision').abortSignal(signal.signal).maybeSingle();
          if (saved.error && saved.error.code !== '23505') throw saved.error;
          if (!saved.data) { rerun = true; return; }
          revision = saved.data.revision;
        }
        if (stop) return;
        choices = [];
        const current = snapshot();
        const rebased = { ...records };
        for (const key of new Set([...Object.keys(local), ...Object.keys(current)])) {
          if (stable(local[key]) !== stable(current[key])) {
            rebased[key] = current[key] ?? null;
            rerun = true;
          }
        }
        applying = true;
        store.applyWorkspace({
          ...materialize(rebased, store.getState(), defaults, member),
          cloudCheckpoint: { revision, records }
        });
        if (rerun) setPhase('pending');
        else saved();
      } catch {
        if (!stop) setPhase('error');
      } finally {
        applying = false;
        running = false;
        if (rerun) { rerun = false; queue(120); }
      }
    }

    flush.current = async () => {
      if (!approved.current || !dirty || stop) return;
      clearTimeout(timer);
      if (running) await active;
      if (dirty && !stop) await sync();
    };
    run.current = choice => {
      approved.current = true;
      if (choice) choices = [...choices.filter(c => c.key !== choice.key), choice];
      setPhase('loading');
      void sync();
    };
    const unsubscribe = store.subscribe((state, previous) => {
      if (applying || !approved.current || !fields.some(key => state[key] !== previous[key])) return;
      dirty = true;
      setPhase('pending');
      queue(350);
    });
    const resume = () => { if (!document.hidden) queue(0); };

    window.addEventListener('focus', resume);
    window.addEventListener('online', resume);
    document.addEventListener('visibilitychange', resume);
    const interval = setInterval(resume, 12000);
    void sync();
    return () => {
      stop = true;
      signal.abort();
      unsubscribe();
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener('focus', resume);
      window.removeEventListener('online', resume);
      document.removeEventListener('visibilitychange', resume);
    };
  }, [store, client, member, userId]);

  function choose(keep: 'local' | 'cloud') {
    if (!conflict) return;
    run.current({ ...conflict, keep });
  }

  return <>
    <button type="button" className={'mr-auto inline-flex min-h-8 max-w-full items-center gap-1.5 text-left text-xs ' +
      (['start','conflict','error'].includes(phase) ? 'text-amber-300' : 'text-zinc-400')}
      onClick={() => setOpen(true)}>
      {phase === 'error' ? <CloudOff className="size-4" /> : <Cloud className="size-4" />}{messages[phase]}
    </button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="rounded-3xl sm:max-w-md p-5 text-sm">
        <DialogHeader className="text-left pr-6">
          <DialogTitle>Личная синхронизация</DialogTitle>
          <DialogDescription>Задачи, работа, учёба, оценки, ручной бюджет, кэшбэк, ЖКХ и прогресс котика доступны только вам.</DialogDescription>
        </DialogHeader>
        {phase === 'done' && <p role="status" className="text-emerald-300">Профиль синхронизирован · {lastSaved}</p>}
        {phase === 'start' && <p>На этом устройстве есть записи из прежней версии. Объединить их с вашим личным профилем в Supabase? При расхождениях вы сможете выбрать версию.</p>}
        {phase === 'error' && <p role="alert" className="text-amber-300">Не удалось подтвердить сохранение. Не очищайте данные браузера. Повторим автоматически.</p>}
        {phase === 'conflict' && conflict ? <>
          <p>Версии отличаются. Выберите, какую оставить на всех устройствах. Остальные изменения дождутся вашего выбора.</p>
          <strong>{labels[conflict.key.split(':')[0]]}</strong>
          {(['local','cloud'] as const).map(key => <div key={key} className="min-w-0 space-y-2 rounded-xl border p-3">
            <p className="[overflow-wrap:anywhere]">{summary(conflict[key])}</p>
            {conflict[key] && <details><summary className="cursor-pointer text-xs text-zinc-400">Подробнее</summary>
              <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs">{JSON.stringify(conflict[key], null, 2)}</pre></details>}
            <Button className="h-11 w-full rounded-full" variant="secondary" onClick={() => choose(key)}>
              {key === 'local' ? 'Оставить с устройства' : 'Оставить из облака'}</Button>
          </div>)}
        </> : <>
          <p className="text-xs leading-relaxed text-zinc-400">Книга жизни, календарь, расходы, накопления и вишлист синхронизируются отдельно. Их настройки доступа не меняются.</p>
          <p className="text-xs leading-relaxed text-zinc-400">На устройстве остаются реквизиты карт, настройки звука, активный таймер и выписки. Зашифрованную копию выписок можно сохранить вручную в «Финансах».</p>
          <Button className="h-11 rounded-full" disabled={phase === 'loading' || phase === 'pending'} onClick={() => run.current()}>
            <RefreshCw />{phase === 'start' ? 'Объединить мои данные' : phase === 'done' ? 'Обновить сейчас' : phase === 'error' ? 'Повторить' : messages[phase]}
          </Button>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
