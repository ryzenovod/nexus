import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { safeExternalUrl } from '@/lib/safeExternalUrl';
import type { WishlistItem } from '@/types/nexus';
import { kopeks, type Wish } from './wishes';

export type Draft = { pairId: string | null; edit?: Wish; legacy?: WishlistItem; copy?: Wish };
export type Fields = Pick<Wish, 'title' | 'price_kopeks' | 'link' | 'category' | 'notes'>;

export function WishEditor({ draft, close, save, busy, error }: {
  draft: Draft; close: () => void; busy: boolean; error: string;
  save: (id: string, fields: Fields) => void;
}) {
  const { pairId, edit, legacy, copy } = draft;
  const source = edit ?? copy;
  const price = source?.price_kopeks;
  const [id] = useState(() => edit?.id ?? crypto.randomUUID());
  const [warning, setWarning] = useState('');
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const field = (key: string) => String(data.get(key) ?? '').trim();
    const title = field('title');
    const price_kopeks = kopeks(field('price'));
    const link = safeExternalUrl(field('link')) ?? '';
    if (!title) return setWarning('Введите название.');
    if (Number.isNaN(price_kopeks)) return setWarning('Введите цену до 999 999 999,99 ₽ с точностью до копейки.');
    if (field('link') && (!link || link.length > 2048)) return setWarning('Проверьте ссылку. Нужен адрес с https:// или http:// без логина и пароля.');
    setWarning('');
    save(id, { title, price_kopeks, category: field('category'), link, notes: field('notes') });
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}>
    <DialogContent className="rounded-3xl p-5 sm:max-w-md">
      <DialogHeader className="text-left pr-6">
        <DialogTitle>{edit ? 'Изменить желание' : pairId ? 'Общее желание' : 'Личное желание'}</DialogTitle>
        <DialogDescription>
          {pairId ? edit ? 'Если детали изменятся, вам обоим нужно будет проголосовать заново.'
            : copy ? 'В общем списке появится копия. Личная заметка сюда не попала. Проверьте поля перед отправкой.'
              : 'Карточку и заметку увидите вы оба. У каждого один голос.'
            : legacy ? 'После сохранения желание переедет с этого устройства в ваш личный список.' : 'Только для вас на всех ваших устройствах.'}
        </DialogDescription>
      </DialogHeader>
      <form className="grid min-w-0 grid-cols-1 gap-3 text-sm text-zinc-300 [&_input]:mt-1 [&_input]:h-11 [&_input]:rounded-xl [&_input]:text-base" onSubmit={submit}>
        <label>Название<Input name="title" defaultValue={source?.title ?? legacy?.title} maxLength={160} required placeholder="Например, робот-пылесос" /></label>
        <div className="grid grid-cols-2 gap-3">
          <label>Цена, ₽<Input name="price" inputMode="decimal" placeholder="4500" defaultValue={price != null ? price / 100 : legacy?.estimatedPrice || ''} /></label>
          <label>Категория<Input name="category" maxLength={64} placeholder="Дом" defaultValue={source?.category ?? legacy?.category} /></label>
        </div>
        <label>Ссылка<Input name="link" inputMode="url" maxLength={2048} defaultValue={source?.link ?? legacy?.link} placeholder="https://" /></label>
        <label>Заметка<textarea name="notes" rows={2} className="mt-1 w-full rounded-xl border bg-transparent p-3 text-base" maxLength={1200} defaultValue={edit?.notes ?? legacy?.notes} /></label>
        {(warning || error) && <p role="alert" className="text-rose-300">{warning || error}</p>}
        <Button className="h-11 rounded-full" disabled={busy}>{busy ? 'Сохраняем…' : edit ? 'Сохранить' : pairId ? 'Добавить в общий список' : legacy ? 'Перенести в личный' : 'Добавить в вишлист'}</Button>
      </form>
    </DialogContent>
  </Dialog>;
}
