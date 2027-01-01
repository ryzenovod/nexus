import { describe, expect, it } from 'vitest';
import { amountInKopeks, dayLabel, responsible, sortItems, type HomeItem } from './homeData';

describe('household', () => {
  it('resolves an assignment relative to the creator on both devices', () => {
    const owner = { owner_id: 'a', assignee: 'owner' as const };
    const partner = { ...owner, assignee: 'partner' as const };
    expect(responsible(owner, 'a', 'Partner')).toBe('Вы');
    expect(responsible(owner, 'b', 'Partner')).toBe('Partner');
    expect(responsible(partner, 'a', 'Partner')).toBe('Partner');
    expect(responsible(partner, 'b', 'Partner')).toBe('Вы');
    expect(responsible({ ...owner, assignee: 'both' }, 'a', 'Partner')).toBe('Вместе');
  });

  it('uses the same kopeck range as shared expenses', () => {
    expect(amountInKopeks('0,01')).toBe(1);
    expect(amountInKopeks('10 000 000,00')).toBe(1000000000);
    for (const raw of ['10 000 000,01', '0', '-1', '1e3', '2.345', '']) expect(amountInKopeks(raw)).toBeNull();
  });

  it('labels tomorrow across month, year and leap day boundaries', () => {
    expect(dayLabel('2028-02-29','2028-02-28')).toBe('Завтра');
    expect(dayLabel('2028-01-01','2027-12-31')).toBe('Завтра');
    expect(dayLabel('2028-03-01','2028-03-01')).toBe('Сегодня');
  });

  it('puts open dated work before undated and finished items', () => {
    const items = [
      {due_on:null,done:false}, {due_on:'2026-01-01',done:true},
      {due_on:'2027-03-01',done:false}, {due_on:'2027-02-01',done:false},
    ] as HomeItem[];
    expect(items.sort(sortItems).map(item => item.due_on)).toEqual(['2027-02-01','2027-03-01',null,'2026-01-01']);
  });
});
