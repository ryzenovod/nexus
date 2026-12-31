import { describe, it, expect } from 'vitest';
import { asDate, daysBetween, exportPlan, importStartOptions, iso, plusDays, type Entry } from './calendarData';

const plan: Entry = { id: 'a', title: 'Встреча, вечер; у метро', detail: 'Не выгружать', kind: 'plan',
  day: '2024-02-29', pair_id: 'pair', owner_id: 'me', revision: 1, done: false };
const event = (date: string, extra = '') => ['BEGIN:VEVENT', 'SUMMARY:Частное событие',
  'DTSTART;VALUE=DATE:' + date, extra, 'END:VEVENT'].join('\r\n');

describe('Календарные даты без сдвига часового пояса', () => {
  it('сохраняет календарный день и учитывает високосный февраль', () => {
    expect(iso(asDate('2024-02-29'))).toBe('2024-02-29');
    expect(plusDays('2024-02-28', 2)).toBe('2024-03-01');
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
    expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2);
    expect(plusDays('2026-12-29', 89)).toBe('2027-03-28');
  });
  it('оставляет только уникальные разовые полнодневные даты до сегодняшнего дня включительно', () => {
    const file = ['BEGIN:VCALENDAR', event('20240229'), event('20240229'), event('20240230'), event('20240304'),
      event('20240301', 'RRULE:FREQ=MONTHLY'), event('20240302', 'STATUS:CANCELLED'),
      event('20240303'), event('20240302T233000Z'), 'END:VCALENDAR'].join('\r\n');
    expect(importStartOptions(file,'2024-03-03')).toEqual(['2024-03-03','2024-02-29']);
    expect(importStartOptions(file.replaceAll('\r', ''),'2024-03-03')).toHaveLength(2);
    expect(importStartOptions('не календарь','2024-03-03')).toEqual([]);
  });
  it('экспортирует ровно один план без описания и автора', () => {
    const file = exportPlan(plan);
    expect(file).toContain('SUMMARY:Встреча\\, вечер\\; у метро');
    expect(file).not.toContain(plan.detail);
    expect(file).not.toContain(plan.pair_id);
    expect(importStartOptions(file,'2025-01-01')).toEqual([plan.day]);
  });
  it('экранирует управляющие строки и переносит строки UTF-8 по границе символов', () => {
    const file = exportPlan({ ...plan, title: 'Я'.repeat(80) + '\nBEGIN:VEVENT' });
    expect(file.split('\r\n').filter(line => line === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(file.split('\r\n').every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
  });
  it.each(['note','decision','review','quarter','health','idea'] as const)('не выносит личный журнал %s', kind => {
    expect(() => exportPlan({ ...plan, kind })).toThrow();
  });
});
