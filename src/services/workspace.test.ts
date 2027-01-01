import { describe, expect, it } from 'vitest';
import { initialBudget, initialCoupleGamification } from '@/data/nexusInitialData';
import type { NexusState } from '@/store/useNexusStore';
import { materialize, merge, project, stable } from './workspace';

const defaults = {
  tasks: [], studyWorkItems: [], customStudySpaces: [], cashbackCards: [], transactions: [],
  blueprintPins: [], hseCalculators: [], rudnSubjects: [], utilityBills: [], customColumnMeta: {},
  budget: initialBudget, gamification: initialCoupleGamification, pomodoroCompletedSessions: 0,
  gpbCashbackClaimed: false,
} as unknown as NexusState;

describe('private workspace', () => {
  it('does not upload defaults, UI state, credentials or card details', () => {
    expect(project(defaults, defaults, 'anya')).toEqual({});
    const state = { ...defaults, searchQuery: 'private', telegramConfig: { botToken: 'private' },
      wishlist: [{ title: 'private' }], customColumnMeta: { 'hse-egor': { title: 'private' } },
      cashbackCards: [{ id: 'one', bankName: 'Bank', user: 'anya', categories: [], digits: 'private', expiry: 'private', cardHolder: 'private' }],
      tasks: [{ id: '2', title: 'private', assignee: 'egor' }],
      studyWorkItems: [{ id: '3', space: 'hse', user: 'together', title: 'private' }],
      budget: { ...initialBudget, egorNote: 'private' }
    } as unknown as NexusState;
    const projected = project(state, defaults, 'anya');
    expect(Object.keys(projected)).toEqual(['cashbackCards:one']);
    expect(stable(projected)).not.toContain('private');
    const card = materialize(projected, defaults, defaults, 'anya').cashbackCards![0];
    expect(card.digits).toBeUndefined();
    expect(card.bankName).toBe('Bank');
  });

  it('does not silently replace records edited on both devices', () => {
    const base = { a: { x: 1 } }, local = { a: { x: 2 } }, cloud = { a: { x: 3 } };
    const { conflicts } = merge(base, local, cloud);
    expect(conflicts).toHaveLength(1);
    const keep = { ...conflicts[0], keep: 'local' as const };
    expect(merge(base, local, cloud, [keep]).records).toEqual(local);
    expect(merge(base, local, { a: { x: 4 } }, [keep]).conflicts).toHaveLength(1);
  });

  it('merges independent edits, deletes and new items', () => {
    const a = { x: 1 }, b = { x: 2 }, c = { x: 3 };
    expect(merge({ a,b }, { b,c }, { a,b:c })).toEqual({ conflicts: [], records: { a:null,b:c,c } });
    expect(merge({ a }, {}, { a:b }).conflicts).toHaveLength(1);
    expect(merge({}, { a }, { a:null }).conflicts).toHaveLength(1);
    expect(merge({ a:null }, {}, { a:null }).conflicts).toHaveLength(0);
  });

  it('never restores store methods or data from another profile', () => {
    expect(() => materialize({ addTask: {} }, defaults, defaults, 'egor')).toThrow();
    expect(() => materialize({ 'tasks:1': { id:'1', title:'x', assignee:'anya' } }, defaults, defaults, 'egor')).toThrow();
    expect(() => materialize({ 'tasks:1': { id:'2', title:'y', assignee:'egor' } }, defaults, defaults, 'egor')).toThrow();
  });

  it('preserves array order but ignores JSON object key order', () => {
    expect(stable({ b: 1, a: [2,3] })).toBe(stable({ a: [2,3], b: 1 }));
    expect(stable([2,3])).not.toBe(stable([3,2]));
  });
});
