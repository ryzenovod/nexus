import type { SupabaseClient } from '@supabase/supabase-js';
import { IcsScheduleParser } from '@/utils/icsParser';

export const views = { calendar: 'Мои планы', together: 'Вместе', journal: 'Журнал', cycle: 'Цикл' };
export type View = keyof typeof views;
export type CalendarProps = { client: SupabaseClient; userId: string; view: View };
export const kinds = {
  plan: 'План', milestone: 'Веха', note: 'Наблюдение', decision: 'Решение',
  review: 'Итоги недели', quarter: 'Цель на 90 дней', health: 'Здоровье', idea: 'Идея',
};
export type Kind = keyof typeof kinds;
export type Entry = {
  id: string; owner_id: string; pair_id: string | null; kind: Kind; day: string;
  title: string; detail: string; done: boolean; revision: number;
};
export type Start = { id: string; started_on: string; shared: boolean };
export type Access = { pair_id: string; owner_id: string; reader_id: string };
export type CalendarData = { pair: string | null; role: Access | null; starts: Start[]; entries: Entry[] };

export function iso(d: Date) {
  return [String(d.getFullYear()).padStart(4, '0'), String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0')].join('-');
}
export const asDate = (day: string) => new Date(day + 'T12:00:00');
export const pretty = (day: string) => asDate(day).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
export function plusDays(day: string, count: number) {
  const d = asDate(day);
  d.setDate(d.getDate() + count);
  return iso(d);
}
export function daysBetween(a: string, b: string) {
  return (Date.parse(b) - Date.parse(a)) / 86400000;
}

// Pick only an explicitly selected all-day start, never descriptions, attendees or predictions.
export function importStartOptions(content: string, today: string) {
  const dates = new Set<string>();
  for (const match of content.replace(/\r?\n[ \t]/g, '').matchAll(/^BEGIN:VEVENT\r?$\n[\s\S]*?^END:VEVENT\r?$/gm)) {
    if (/^(RRULE|RDATE|EXRULE|RECURRENCE-ID|EXDATE|STATUS:CANCELLED)\b/im.test(match[0])) continue;
    const start = IcsScheduleParser.parseIcs(match[0])[0];
    if (!start?.isAllDay || !/^\d{4}-\d{2}-\d{2}$/.test(start.startDate)) continue;
    const d = start.startDate;
    if (d >= '1900-01-01' && d <= today && iso(asDate(d)) === d) dates.add(d);
  }
  return [...dates].sort().reverse();
}

function fold(line: string) {
  const encoder = new TextEncoder();
  let length = 0, out = '';
  for (const c of line) {
    const bytes = encoder.encode(c).length;
    if (length + bytes > 75) { out += '\r\n '; length = 1; }
    length += bytes;
    out += c;
  }
  return out;
}

export function exportPlan(entry: Entry, now = new Date()) {
  if (!['plan', 'milestone'].includes(entry.kind)) throw new Error('Выгрузка доступна только для планов и вех.');
  const summary = entry.title.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[,;]/g, '\\$&');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NEXUS//Plans//RU', 'BEGIN:VEVENT',
    'UID:' + entry.id + '@nexus.invalid', 'DTSTAMP:' + now.toISOString().replace(/[-:]|\.\d{3}/g, ''),
    'DTSTART;VALUE=DATE:' + entry.day.replaceAll('-', ''), 'SUMMARY:' + summary,
    'CLASS:PRIVATE', 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
}

export async function fetchCalendar(client: SupabaseClient, view: View, signal: AbortSignal): Promise<CalendarData> {
  const result: CalendarData = { pair: null, role: null, starts: [], entries: [] };
  if (view === 'cycle') {
    const role = await client.from('nexus_cycle_access').select('pair_id,owner_id,reader_id').abortSignal(signal).maybeSingle<Access>();
    if (role.error) throw role.error;
    result.role = role.data;
    if (!result.role) return result;
    for (;;) {
      let query = client.from('nexus_cycle_starts').select('id,started_on,shared')
        .order('started_on', { ascending: false }).limit(200).abortSignal(signal);
      const before = result.starts.at(-1)?.started_on;
      if (before) query = query.lt('started_on', before);
      const starts = await query.returns<Start[]>();
      if (starts.error) throw starts.error;
      result.starts.push(...starts.data);
      if (starts.data.length < 200) return result;
    }
  }

  if (view === 'together') {
    const membership = await client.from('nexus_savings_pair_members').select('pair_id').abortSignal(signal).maybeSingle();
    if (membership.error) throw membership.error;
    result.pair = membership.data?.pair_id ?? null;
    if (!result.pair) return result;
  }
  let after = '';
  for (;;) {
    let query = client.from('nexus_book_entries').select('id,owner_id,pair_id,kind,day,title,detail,done,revision')
      .order('id').limit(200).abortSignal(signal);
    query = result.pair ? query.eq('pair_id', result.pair) : query.is('pair_id', null);
    query = view === 'journal' ? query.not('kind', 'in', '(plan,milestone)') : query.in('kind', ['plan','milestone']);
    if (after) query = query.gt('id', after);
    const { error, data } = await query.returns<Entry[]>();
    if (error) throw error;
    result.entries.push(...data);
    if (data.length < 200) break;
    after = data[data.length - 1].id;
  }
  result.entries.sort((a,b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title, 'ru'));
  return result;
}
