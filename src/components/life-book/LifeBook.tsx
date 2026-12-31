import { lazy, useEffect, useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUpRight, BookOpen, Check, Compass, ListChecks, Lock, Pencil, Route } from 'lucide-react';
import { useAccount } from '@/components/settings/AccountWorkspace';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { safeExternalUrl } from '@/lib/safeExternalUrl';
import { EditorialFrame } from './EditorialFrame';
import { Timeline, TimelineItem } from './Timeline';
import { TripSimulator } from './TripSimulator';
import { SavingsGoals } from './SavingsGoals';

import type { View } from './calendarData';

const OurStory = lazy(() => import('./OurStory'));
const BookCalendar = lazy(() => import('./BookCalendar').then(module => ({ default: module.BookCalendar })));

type Chapter = {
  id: string;
  title: string;
  goal: string;
  status: string;
  next_step: string;
  cover_webp: string | null;
  revision: number;
  milestones: { title: string; description: string }[];
  sources: { label: string; url: string }[];
};

const fields = 'id,title,goal,status,next_step,cover_webp,revision,milestones,sources';
const icons = [Compass, Route, ListChecks];
const chapterOrder = ['garage', 'work', 'study', 'compass'];

type BookRouteProps = {
  slug: string | null;
  onOpenTasks: (area: 'work' | 'study') => void;
};

export function LifeBook({ slug, onOpenTasks }: BookRouteProps) {
  const account = useAccount();
  const client = account?.client;
  const ownerId = account?.user.id;
  const [chapters, setChapters] = useState<{ slug: string; title: string }[]>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!client || !ownerId) return;
    const request = new AbortController();
    void client.from('nexus_life_chapters').select('slug,title').eq('owner_id', ownerId)
      .order('slug').abortSignal(request.signal).then(result => {
        if (request.signal.aborted) return;
        if (result.error) {
          setError(true);
          return;
        }
        const order = (value: string) => {
          const index = chapterOrder.indexOf(value);
          return index === -1 ? chapterOrder.length : index;
        };
        setChapters(result.data.sort((a, b) => order(a.slug) - order(b.slug)));
      }, () => {
        if (!request.signal.aborted) setError(true);
      });
    return () => request.abort();
  }, [client, ownerId, attempt]);

  const selected = slug === null ? chapters?.[0] : chapters?.find(item => item.slug === slug);
  const storyOpen = slug === 'story';
  const savingsOpen = slug === 'finances';
  const calendarView = slug && ['calendar', 'journal', 'together', 'cycle'].includes(slug) ? slug as View : null;

  if (!account) return null;

  return (
    <article aria-labelledby="life-book-title" className="mx-auto w-full max-w-6xl">
      <header className={(calendarView || storyOpen ? 'max-md:sr-only ' : '') + 'flex items-center justify-between gap-4 border-b border-zinc-800 pb-4'}>
        <h1 id="life-book-title" className="flex items-center gap-2 text-base font-semibold">
          <BookOpen className="size-4 text-zinc-400" aria-hidden="true" />
          Книга жизни
        </h1>
        {!storyOpen && !savingsOpen && !calendarView && <span className="flex items-center gap-1.5 text-sm text-zinc-400">
          <Lock className="size-3.5" aria-hidden="true" /> Личное
        </span>}
      </header>
      <nav aria-label="Главы Книги жизни" className={(storyOpen ? 'max-md:hidden ' : '') + 'flex flex-wrap gap-1 border-b border-zinc-800 py-2 [&_a]:px-2 sm:[&_a]:px-3'}>
        <Button asChild size="sm" variant={storyOpen ? 'secondary' : 'ghost'} className="h-10 text-[#e9d2ac]">
          <a href="#life-book/story" aria-current={storyOpen ? 'page' : undefined}>Наша история</a>
        </Button>
        {chapters?.map(item => (
          <Button asChild size="sm" key={item.slug} variant={item.slug === selected?.slug ? 'secondary' : 'ghost'} className="h-10">
            <a href={'#life-book/' + item.slug} aria-current={item.slug === selected?.slug ? 'page' : undefined}>
              {item.title}
            </a>
          </Button>
        ))}
        <Button asChild size="sm" variant={savingsOpen ? 'secondary' : 'ghost'} className="h-10">
          <a href="#life-book/finances" aria-current={savingsOpen ? 'page' : undefined}>Финансы</a>
        </Button>
        <Button asChild size="sm" variant={calendarView ? 'secondary' : 'ghost'} className="h-10">
          <a href="#life-book/calendar" aria-current={calendarView ? 'page' : undefined}>Календарь</a>
        </Button>
      </nav>
      {storyOpen ? (
        <OurStory client={account.client} userId={account.user.id} />
      ) : calendarView ? (
        <BookCalendar key={calendarView} view={calendarView} client={account.client} userId={account.user.id} />
      ) : savingsOpen ? (
        <SavingsGoals client={account.client} userId={account.user.id} />
      ) : error ? (
        <div className="space-y-4 py-10">
          <p role="alert">Не удалось открыть Книгу жизни.</p>
          <Button variant="outline" onClick={() => { setError(false); setAttempt(value => value + 1); }}>
            Повторить загрузку
          </Button>
        </div>
      ) : !chapters ? (
        <div role="status" className="flex min-h-64 items-center text-sm text-zinc-400">Загружаем Книгу жизни…</div>
      ) : chapters.length === 0 ? (
        <section className="space-y-5 py-10">
          <h2 className="font-serif text-4xl">С чего начнём?</h2>
          <div className="flex flex-wrap gap-2">
            <Button asChild><a href="#life-book/calendar">Мои планы</a></Button>
            <Button asChild variant="outline"><a href="#life-book/together">Планы вдвоём</a></Button>
            <Button asChild variant="outline"><a href="#life-book/journal">Личный журнал</a></Button>
          </div>
        </section>
      ) : selected ? (
        <LifeBookChapter key={selected.slug} slug={selected.slug} onOpenTasks={onOpenTasks} />
      ) : (
        <p className="py-12 text-zinc-400">Эта глава недоступна.</p>
      )}
    </article>
  );
}

function LifeBookChapter({ slug, onOpenTasks }: Omit<BookRouteProps, 'slug'> & { slug: string }) {
  const account = useAccount();
  const [chapter, setChapter] = useState<Chapter | null>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [notice, setNotice] = useState('');

  const client = account?.client;
  const ownerId = account?.user.id;

  useEffect(() => {
    if (!client || !ownerId) return;
    const request = new AbortController();
    void client.from('nexus_life_chapters').select(fields).eq('owner_id', ownerId)
      .eq('slug', slug).abortSignal(request.signal).maybeSingle<Chapter>()
      .then(({ data, error }) => {
        if (request.signal.aborted) return;
        if (error) setLoadError(true);
        else setChapter(data);
      }, () => {
        if (!request.signal.aborted) setLoadError(true);
      });
    return () => request.abort();
  }, [client, ownerId, slug, attempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!client || !chapter || !ownerId || saving) return;
    const form = new FormData(event.currentTarget);
    const goal = String(form.get('goal') ?? '').trim();
    const status = String(form.get('status') ?? '').trim();
    const next_step = String(form.get('next_step') ?? '').trim();
    if (!goal || !status || !next_step) {
      setSaveError('Заполни цель, статус и следующий шаг.');
      return;
    }

    setSaving(true);
    setSaveError('');
    setNotice('');
    try {
      const { data, error } = await client.from('nexus_life_chapters')
        .update({ goal, status, next_step }).eq('id', chapter.id).eq('owner_id', ownerId)
        .eq('revision', chapter.revision).select(fields).maybeSingle<Chapter>();
      if (error) setSaveError('Сохранить главу не удалось. Попробуй ещё раз.');
      else if (!data) setSaveError('Глава изменилась в другом окне. Обнови страницу перед повторной правкой.');
      else {
        setChapter(data);
        setEditOpen(false);
        setNotice('Глава сохранена');
      }
    } catch {
      setSaveError('Сохранить главу не удалось. Попробуй ещё раз.');
    } finally {
      setSaving(false);
    }
  }

  if (!account) return null;

  return (
    <>
      {loadError ? (
        <div className="space-y-4 py-10">
          <p role="alert">Не удалось открыть Книгу жизни.</p>
          <Button variant="outline" onClick={() => { setLoadError(false); setAttempt(value => value + 1); }}>
            Повторить загрузку
          </Button>
        </div>
      ) : chapter === undefined ? (
        <div role="status" className="flex min-h-64 items-center text-sm text-zinc-400">Загружаем главу…</div>
      ) : chapter === null ? (
        <p className="py-12 text-zinc-400">Эта глава недоступна.</p>
      ) : (
        <>
          <div className={chapter.cover_webp
            ? 'grid items-center gap-6 py-7 sm:gap-10 md:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:py-10'
            : 'py-8 lg:py-12'}>
            <div className="min-w-0">
              <h2 className="text-balance break-words font-serif text-6xl font-normal leading-none tracking-tight text-zinc-50 sm:text-7xl xl:text-8xl">
                {chapter.title}
              </h2>
              <p className={chapter.cover_webp
                ? 'mt-4 max-w-md break-words text-base leading-relaxed text-zinc-300 sm:text-xl'
                : 'mt-4 max-w-2xl break-words text-base leading-relaxed text-zinc-300 sm:text-xl'}>{chapter.goal}</p>
              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-3">
                <Button asChild size="lg">
                  <a href="#life-book-next" onClick={event => {
                    event.preventDefault();
                    const target = document.getElementById('life-book-next');
                    target?.focus({ preventScroll: true });
                    target?.scrollIntoView({ block: 'center' });
                  }}>
                    Продолжить <ArrowDown aria-hidden="true" />
                  </a>
                </Button>
                <Dialog open={editOpen} onOpenChange={open => {
                  if (saving) return;
                  setEditOpen(open);
                  setSaveError('');
                }}>
                  <DialogTrigger asChild>
                    <Button variant="ghost" size="lg"><Pencil aria-hidden="true" /> Изменить главу</Button>
                  </DialogTrigger>
                  <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>Изменить главу</DialogTitle>
                      <DialogDescription>Цель, текущий статус и следующий шаг.</DialogDescription>
                    </DialogHeader>
                    <form onSubmit={save} className="grid gap-4">
                      <label className="grid gap-2 text-sm">Цель
                        <Input name="goal" defaultValue={chapter.goal} required maxLength={180} />
                      </label>
                      <label className="grid gap-2 text-sm">Статус
                        <Input name="status" defaultValue={chapter.status} required maxLength={100} />
                      </label>
                      <label className="grid gap-2 text-sm">Следующий шаг
                        <textarea name="next_step" defaultValue={chapter.next_step} required maxLength={500}
                          className="min-h-24 rounded-md border border-input bg-transparent px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring" />
                      </label>
                      {saveError && <p role="alert" className="text-sm text-red-300">{saveError}</p>}
                      <DialogFooter>
                        <Button type="submit" disabled={saving}>{saving ? 'Сохраняем…' : 'Сохранить главу'}</Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
              {notice && <p role="status" className="mt-4 flex items-center gap-2 text-sm text-zinc-300">
                <Check className="size-4" aria-hidden="true" />{notice}
              </p>}
            </div>
            {chapter.cover_webp && (
              <EditorialFrame image={'data:image/webp;base64,' + chapter.cover_webp} alt="Иллюстрация к автомобильной главе" />
            )}
          </div>

          <div className="grid gap-10 border-t border-zinc-800 py-8 lg:grid-cols-[minmax(0,6fr)_minmax(0,4fr)] lg:gap-16">
            <section id="life-book-next" tabIndex={-1} aria-labelledby="life-book-next-title"
              className="min-w-0 scroll-mt-24 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-8 focus-visible:outline-zinc-500 lg:order-2">
              <h3 id="life-book-next-title" className="mb-3 text-sm font-medium text-zinc-400">Следующий шаг</h3>
              <p className="break-words text-xl font-medium leading-snug text-zinc-100 sm:text-2xl">{chapter.next_step}</p>
              <dl className="mt-5 space-y-1">
                <dt className="text-sm text-zinc-400">Сейчас</dt>
                <dd className="break-words text-zinc-200">{chapter.status}</dd>
              </dl>
              {slug === 'garage' && <TripSimulator />}
              {slug === 'compass' && <Button asChild variant="outline" className="mt-5 h-11">
                <a href="#life-book/journal">Открыть журнал</a>
              </Button>}
              {(slug === 'work' || slug === 'study') && (
                <Button variant="outline" className="mt-5" onClick={() => onOpenTasks(slug)}>
                  {slug === 'work' ? 'Задачи по работе' : 'Задачи по учёбе'}
                </Button>
              )}
              <div className="mt-3 flex flex-wrap gap-x-4">
              {chapter.sources.flatMap(source => {
                const url = safeExternalUrl(source.url);
                return url ? [(
                  <Button asChild variant="link" key={url} className="h-11 max-w-full whitespace-normal px-0 text-zinc-200">
                    <a href={url} target="_blank" rel="noopener noreferrer">{source.label}<ArrowUpRight aria-hidden="true" /></a>
                  </Button>
                )] : [];
              })}
              </div>
            </section>
            {chapter.milestones.length > 0 && (
              <section aria-labelledby="life-book-milestones" className="min-w-0">
                <h3 id="life-book-milestones" className="mb-5 text-sm font-medium text-zinc-400">Что уже разобрали</h3>
                <Timeline>
                  {chapter.milestones.map((entry, index) => {
                    const Icon = icons[index % icons.length];
                    return <TimelineItem {...entry} key={entry.title} icon={<Icon className="size-4" />} />;
                  })}
                </Timeline>
              </section>
            )}
          </div>
        </>
      )}
    </>
  );
}
