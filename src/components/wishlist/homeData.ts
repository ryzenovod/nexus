import type { SupabaseClient } from '@supabase/supabase-js';
import { asDate, fetchCalendar, iso, plusDays, type Entry } from '@/components/life-book/calendarData';
import { kopeks } from './wishes';

export type ItemKind = 'shopping' | 'chore' | 'bill';
export type Section = ItemKind | 'plan';
export const rhythms = { once: 'Один раз', daily: 'Каждый день', weekly: 'Каждую неделю', monthly: 'Каждый месяц', yearly: 'Каждый год' };
export const titles = { shopping: 'Покупки', chore: 'Обязанности', bill: 'Платежи', plan: 'Планы' };
export type Assignment = 'owner' | 'partner' | 'both';
export type HomeFields = {
  title: string; detail: string; assignee: Assignment;
  cadence: keyof typeof rhythms; due_on: string | null; amount_kopeks: number | null;
};
export type Mark = {
  by: string; at: string; due: string | null; title: string; revision: number;
  paid: string | null; amount: number | null; expense: string | null;
};
export type HomeItem = HomeFields & {
  id: string; owner_id: string; pair_id: string; kind: ItemKind; done: boolean;
  created_at: string; revision: number; history: Mark[];
};
export type HomeData = { pair: string | null; items: HomeItem[]; plans: Entry[] };
export type Payment = { op: 'mark' | 'book'; amount: number; paid: string };

export const money = (n: number) => (n / 100).toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ₽';
export function amountInKopeks(raw: string) {
  const value = kopeks(raw);
  return value && value > 0 && value <= 1000000000 ? value : null;
}

export function dayLabel(day: string, today: string) {
  if (day === today) return 'Сегодня';
  if (day === plusDays(today, 1)) return 'Завтра';
  return asDate(day).toLocaleDateString('ru-RU', {
    day: 'numeric', month: 'short', year: day.slice(0,4) === today.slice(0,4) ? undefined : 'numeric'
  });
}

export function responsible(item: Pick<HomeItem, 'owner_id' | 'assignee'>, me: string, partner: string) {
  if (item.assignee === 'both') return 'Вместе';
  return (item.owner_id === me) === (item.assignee === 'owner') ? 'Вы' : partner;
}

export function sortItems(a: HomeItem, b: HomeItem) {
  return Number(a.done) - Number(b.done)
    || (a.due_on ?? 'z').localeCompare(b.due_on ?? 'z')
    || b.created_at.localeCompare(a.created_at);
}

export const today = () => iso(new Date());
export const homeTable = 'nexus_home_items';
export async function fetchHome(client: SupabaseClient, signal: AbortSignal): Promise<HomeData> {
  const calendar = await fetchCalendar(client, 'together', signal);
  const pair = calendar.pair;
  const items: HomeItem[] = [];
  if (!pair) return { pair, items, plans: [] };
  let after = '';
  for (;;) {
    let query = client.from(homeTable)
      .select('id,owner_id,pair_id,kind,title,detail,assignee,due_on,cadence,amount_kopeks,done,revision,history,created_at')
      .eq('pair_id', pair).order('id').limit(100);
    if (after) query = query.gt('id', after);
    const { data, error } = await query.abortSignal(signal).returns<HomeItem[]>();
    if (error) throw error;
    items.push(...data);
    if (data.length < 100) break;
    after = data[data.length - 1].id;
  }
  return {
    pair, items: items.sort(sortItems),
    plans: calendar.entries.filter(e => e.pair_id === pair && e.kind === 'plan')
  };
}
