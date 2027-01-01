import { useEffect, useState } from 'react';
import { Cloud, RefreshCw } from 'lucide-react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';

type Meta = { updated_at: string; revision: number };
const table = 'nexus_ledger_backups';
const fields = 'updated_at,revision';

export function LedgerCloudBackup({ client, canUpload, canRestore, exportCopy, restoreCopy }: {
  client: SupabaseClient; canUpload: boolean; canRestore: boolean;
  exportCopy: () => Promise<string>; restoreCopy: (text: string) => Promise<void>;
}) {
  const [backup, setBackup] = useState<Meta | null>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setBackup(undefined);
    void client.from(table).select(fields).abortSignal(controller.signal).maybeSingle().then(({ data, error }) => {
      if (controller.signal.aborted) return;
      if (error) setMessage('Не получилось проверить копию. Повторите позже.');
      else setBackup(data);
    });
    return () => controller.abort();
  }, [client, attempt]);

  async function act(action: 'save' | 'restore' | 'delete') {
    if (busy || backup === undefined) return;
    if (action === 'save' && (!canUpload || !window.confirm(backup
      ? 'Заменить зашифрованную копию в Supabase данными с этого устройства?'
      : 'Сохранить зашифрованный реестр в вашем личном профиле Supabase?'))) return;
    if (action === 'delete' && !window.confirm('Удалить копию из Supabase? Реестр на устройстве останется.')) return;
    if (action === 'restore' && (!canRestore || !window.confirm('Восстановить в пустой реестр? Для открытия понадобится пароль от копии.'))) return;
    setBusy(true);
    setMessage('');
    try {
      if (action === 'save') {
        const text = await exportCopy();
        if (text.length > 15 * 1024 * 1024) {
          setMessage('Копия больше 15 МБ. Используйте экспорт в файл.');
          return;
        }
        const sealed = JSON.parse(text);
        const write = backup ? client.from(table).update({ sealed }).eq('revision', backup.revision).eq('updated_at', backup.updated_at)
          : client.from(table).insert({ sealed });
        const { data, error } = await write.select(fields).single();
        if (error) throw error;
        setBackup(data);
        setMessage('Зашифрованная копия сохранена. Новые правки нужно сохранять вручную.');
      } else if (backup && action === 'restore') {
        const { data, error } = await client.from(table).select('sealed')
          .eq('revision', backup.revision).eq('updated_at', backup.updated_at).single();
        if (error) throw error;
        await restoreCopy(JSON.stringify(data.sealed));
        setMessage('Копия восстановлена. Введите пароль реестра.');
      } else if (backup && action === 'delete') {
        const { error } = await client.from(table).delete().eq('revision', backup.revision)
          .eq('updated_at', backup.updated_at).select('revision').single();
        if (error) throw error;
        setBackup(null);
        setMessage('Копия удалена из облака.');
      }
    } catch {
      setMessage('Не удалось завершить действие. Проверьте соединение и актуальность копии.');
      setAttempt(n => n + 1);
    } finally { setBusy(false); }
  }

  return <section aria-label="Облачная копия выписок" className="space-y-3 rounded-2xl border border-white/10 p-4 text-sm">
    <div className="flex items-center gap-2"><Cloud className="size-4 shrink-0" />
      <h3 className="font-medium">Личная копия выписок</h3>
      <Button variant="ghost" size="icon" className="ml-auto shrink-0" aria-label="Проверить копию" disabled={busy}
        onClick={() => { setMessage(''); setAttempt(n => n + 1); }}><RefreshCw /></Button>
    </div>
    <p className="text-xs leading-relaxed text-zinc-400">
      {backup ? 'В Supabase · ' + new Date(backup.updated_at).toLocaleString('ru-RU') : backup === null ? 'В облаке пока нет копии.' : ''}
      {' '}Сохранение вручную после включения шифрования. Пароль остаётся у вас. Восстановление возможно только в пустой реестр.
    </p>
    <div className="flex flex-wrap gap-2">
      {canUpload && <Button className="min-h-11 rounded-full px-3 text-xs" disabled={busy || backup === undefined} onClick={() => act('save')}>
        {backup ? 'Обновить копию' : 'Сохранить в Supabase'}</Button>}
      {backup && canRestore && <Button className="min-h-11 rounded-full px-3 text-xs" disabled={busy} onClick={() => act('restore')}>Восстановить из облака</Button>}
      {backup && <Button className="min-h-11 rounded-full px-3 text-xs" variant="ghost" disabled={busy} onClick={() => act('delete')}>Удалить копию</Button>}
    </div>
    {message && <p role="status" className="text-xs">{message}</p>}
  </section>;
}
