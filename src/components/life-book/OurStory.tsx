import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookHeart, ChevronLeft, ChevronRight, Shuffle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BookEntryEditor } from './BookEntryEditor';
import { daysBetween, iso, pretty, type CalendarProps } from './calendarData';

type Card = {
  pair_id: string; collection: 'cover' | 'deck' | 'replay'; position: number;
  picture: string; label: string; since: string | null;
};
type Props = Pick<CalendarProps, 'client' | 'userId'>;
const prompts: Record<string,string> = {
  '6':'Что осталось за кадром?', '7':'Вспомни смешную мелочь.', '8':'Что тогда особенно понравилось?',
  '9':'Дай этому снимку название.', '10':'Что из этого дня хочется повторить?',
  J:'Сделайте друг другу комплимент.', Q:'Придумайте следующее приключение.',
  K:'Выберите место для свидания.', A:'Назови любимое воспоминание о нас.',
};
const suits: Record<string,string> = { '♥':'Моменты', '♦':'Места', '♣':'Приключения', '♠':'Наш мир' };

function shuffle(cards: Card[]) {
  const next = [...cards];
  for (let i=next.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [next[i],next[j]] = [next[j],next[i]];
  }
  return next;
}

export default function OurStory({client,userId}: Props) {
  const [cards, setCards] = useState<Card[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [pages, openPages] = useState<Card[]>([]);
  const [index, turn] = useState(0);
  const [editing, edit] = useState<'plan' | 'milestone'>();
  const [saved, report] = useState(false);
  const start = useRef<{x:number;y:number} | undefined>(undefined);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const request = new AbortController();
    setFailed(false);
    void client.from('nexus_story_cards').select('pair_id,collection,position,label,picture,since')
      .order('position').abortSignal(request.signal).returns<Card[]>().then(({data,error}) => {
        if (request.signal.aborted) return;
        if (error || !data) setFailed(true);
        else setCards(data);
      }, () => { if (!request.signal.aborted) setFailed(true); });
    return () => request.abort();
  }, [client,attempt]);

  function open(items: Card[]) {
    report(false);
    openPages(items);
    turn(0);
    requestAnimationFrame(() => top.current?.scrollIntoView({block:'start'}));
  }
  function move(delta: number) {
    report(false);
    turn(i => Math.max(0, Math.min(i+delta, pages.length-1)));
  }
  useEffect(() => {
    if (!pages.length || editing) return;
    function keys(event: KeyboardEvent) {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === 'ArrowRight') move(1);
      if (event.key === 'ArrowLeft') move(-1);
      if (event.key === 'Escape') open([]);
    }
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [pages,editing]);

  if (failed) return <div className="py-12"><p role="alert">Не удалось открыть историю.</p>
    <Button className="mt-4" onClick={()=>retry(a=>a+1)}>Попробовать снова</Button></div>;
  if (!cards) return <p role="status" className="py-16 text-zinc-400">Открываем альбом…</p>;
  const cover = cards.find(c=>c.collection==='cover');
  if (!cover) return <p className="py-12">В этой паре пока нет альбома.</p>;
  const deck = cards.filter(c=>c.collection==='deck');
  const replay = cards.filter(c=>c.collection==='replay');
  const current = pages[index];
  const photo = current?.collection==='deck';
  const face = current?.label.split(' ')[0] ?? '';
  const rank = face.slice(0,-1);
  const plan = photo && ['Q','K','10'].includes(rank);
  const today = iso(new Date());
  const days = cover.since ? daysBetween(cover.since,today) : 0;
  const plural = new Intl.PluralRules('ru').select(days);
  const last = index===pages.length-1;
  const action = <Button className="min-h-11 bg-[#f3e8d6] text-zinc-950 hover:bg-white"
    onClick={()=>{report(false);edit(plan?'plan':'milestone')}}><BookHeart />
    {plan ? 'Запланировать вдвоём' : 'Добавить воспоминание'}</Button>;

  return <section aria-label="Наша история" ref={top} className="scroll-mt-3 pb-5 md:pt-4">
    {!current && <a className="mb-2 inline-flex min-h-11 items-center gap-2 text-sm text-stone-300 md:hidden" href="#life-book"><ArrowLeft size={16}/>Книга жизни</a>}
    {!current ? <div className="grid items-center gap-4 rounded-2xl border border-[#d6b783]/20 bg-[#171613] px-5 py-6 text-[#f9f2e6] sm:p-12 md:grid-cols-2 md:gap-10">
      <div className="relative mx-auto w-[min(42%,17dvh)] max-w-64 md:w-3/5">
        <div className="absolute inset-0 -rotate-12 rounded-lg border border-[#ad9170] bg-[#2b241f]" />
        <div className="absolute inset-0 rotate-12 rounded-lg border border-[#ad9170] bg-[#352d25]" />
        <img src={cover.picture} alt="Рубашка нашей колоды" className="relative w-full rounded-lg shadow-xl" />
      </div>
      <div className="text-center md:text-left">
        <p className="text-sm tracking-wide text-[#d3b88d]">The Story of Us</p>
        <h2 className="mt-1 font-serif text-4xl italic leading-tight sm:text-6xl">{cover.label}</h2>
        {cover.since && <p className="mt-2 text-sm text-stone-300">Вместе с {pretty(cover.since)} · {days.toLocaleString('ru-RU')} {plural === 'one' ? 'день' : plural === 'few' ? 'дня' : 'дней'}</p>}
        <p className="my-4 font-serif text-lg text-[#f0dfc7]">А следующий кадр мы ещё снимем.</p>
        <div className="mx-auto grid max-w-sm gap-2 md:ml-0">
          {!!deck.length && <Button className="h-12 justify-between bg-[#f3e8d6] text-zinc-950 hover:bg-white" onClick={()=>open(shuffle(deck))}>
            <span>За кадром · {deck.length} карт</span><Shuffle /></Button>}
          {!!replay.length && <Button variant="outline" className="h-12 justify-between border-[#ae9b7c]/50 bg-transparent" onClick={()=>open(replay)}>
            <span>Love Replay 2026</span><ArrowRight /></Button>}
          <Button variant="ghost" className="h-11" onClick={()=>edit('milestone')}>Добавить воспоминание</Button>
        </div>
      </div>
    </div> : <div className="mx-auto max-w-xl">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Button variant="ghost" className="h-11 px-2" onClick={()=>open([])}><ArrowLeft /> К обложке</Button>
        <span className="text-sm text-zinc-300" aria-live="polite">{photo ? suits[face.slice(-1)] : 'Love Replay'} · {index+1} / {pages.length}</span>
      </div>
      <div className="relative mx-auto flex touch-pan-y items-center justify-center"
        onTouchStart={e=>{const t=e.touches[0]; start.current=e.touches.length===1 ? {x:t.clientX,y:t.clientY} : undefined;}}
        onTouchCancel={()=>{start.current=undefined;}}
        onTouchEnd={e=>{
          const from=start.current;
          start.current=undefined;
          if (!from) return;
          const dx=e.changedTouches[0].clientX-from.x;
          if (Math.abs(dx)>50 && Math.abs(dx)>Math.abs(e.changedTouches[0].clientY-from.y)*1.5) move(dx<0?1:-1);
        }}>
        {photo ? <img key={current.position} src={current.picture} alt={current.label} draggable={false}
          className="max-h-[47dvh] max-w-full rounded-xl shadow-lg" /> :
          <div className="w-full max-w-[min(100%,46dvh)] overflow-hidden rounded-xl">
            {/* The original print footer dates the export. Explain its scope separately. */}
            <div className={index===0 || last ? 'aspect-[1.83/1] overflow-hidden' : 'aspect-[0.88] overflow-hidden'}>
              <img src={current.picture} className={'w-full '+(index===0 || last ? '-translate-y-[33%]' : '')} alt={index === 0 ? 'Два кота в одном сердце' : current.label} draggable={false} />
            </div>
          </div>}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Button variant="outline" className="size-11" aria-label="Предыдущая карта" onClick={()=>move(-1)} disabled={!index}><ChevronLeft /></Button>
        <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
          <div className="h-full bg-[#d6b783] motion-safe:transition-[width]" style={{width:((index+1)/pages.length*100)+'%'}} />
        </div>
        <Button variant="outline" className="size-11" aria-label="Следующая карта" disabled={last} onClick={()=>move(1)}><ChevronRight /></Button>
      </div>
      <div className="mt-4 space-y-3 text-center">
        {photo ? <>
          <h3 className="font-serif text-2xl text-[#f3e8d6]">{prompts[rank]}</h3>
          <p className="text-sm text-zinc-400">Отвечайте по очереди или вытяните другую карту.</p>
        </> : (index===0 || last) && <>
          <h3 className="font-serif text-3xl text-[#f3e8d6]">{last ? 'У нас ещё столько всего впереди' : 'Наш 2026-й в сообщениях'}</h3>
          <p className="text-sm text-zinc-300">{last ? 'Что из наших дней хочется запомнить навсегда?' : 'Кто чаще говорил «дя» и в какой час мы писали друг другу больше всего?'}</p>
        </>}
        {!photo && !index && <Button className="h-11" onClick={()=>move(1)}>Листать <ArrowRight /></Button>}
        {(photo || last) && <div className="flex flex-wrap justify-center gap-2">{action}
          {last && <Button className="h-11" variant="outline" onClick={()=>open(photo?shuffle(deck):replay)}>{photo?'Перемешать':'Сначала'}</Button>}</div>}
        {!photo && <details className="text-sm text-zinc-400">
          <summary className="cursor-pointer py-3">Как считали</summary>
          {replay[0]?.label}
        </details>}
      </div>
    </div>}
    {saved && <p role="status" className="mt-4 text-center text-sm">Сохранено для двоих. <a className="underline" href="#life-book/together">В общий календарь</a></p>}
    {editing && <BookEntryEditor client={client} userId={userId} view="together" initialKind={editing} pair={cover.pair_id} day={today}
      close={day=>{edit(undefined); report(Boolean(day));}} />}
  </section>;
}
