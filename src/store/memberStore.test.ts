import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemberStore } from './useNexusStore';

const storage = new Map<string, string>();
beforeEach(() => {
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('account-scoped browser state', () => {
  it.each(['egor', 'anya'] as const)('isolates views, searches and favourites for %s', member => {
    const other = member === 'egor' ? 'anya' : 'egor';
    const scope = 'origin:user-' + member;
    const seed = {
      tasks: [member, other, 'together'].map(assignee => ({ assignee, title: assignee })),
      wishlist: [member, other].map(addedBy => ({ id: addedBy, addedBy, title: addedBy })),
      cashbackCards: [member, other, 'joint'].map(user => ({ user })),
      transactions: [member, other, 'joint'].map(paidBy => ({ paidBy })),
      studyWorkItems: [{ space: 'yaprofi-cfo', user: 'together' }, { space: 'hse', user: 'together' }],
    };
    storage.set('nexus-account-v1:' + scope, JSON.stringify({ state: seed, version: 0 }));
    const store = createMemberStore(scope, member);
    const view = store.getState();
    expect(view).toBe(store.getState());
    expect(view.tasks.map(t => t.title)).toEqual([member, 'together']);
    expect(view.cashbackCards.map(c => c.user)).toEqual([member, 'joint']);
    expect(view.transactions.map(t => t.paidBy)).toEqual([member, 'joint']);
    expect(view.studyWorkItems.map(i => i.space)).toEqual([member === 'anya' ? 'yaprofi-cfo' : 'hse']);
    expect(view.wishlist.map(w => w.title)).toEqual([member]);
    view.voteWishlist(member, other, 'yes');
    expect(store.getState()).toBe(view);
    view.voteWishlist(member, member, 'yes');
    const saved = createMemberStore(scope, member).getState().wishlist[0];
    expect(saved[member === 'egor' ? 'egorVote' : 'anyaVote']).toBe('yes');
    expect(saved[member === 'egor' ? 'anyaVote' : 'egorVote']).toBeNull();
    expect(createMemberStore('origin:user-' + other, other).getState().wishlist).toEqual([]);
  });

  it('keeps real values and task titles that happen to match old demo data after reload', () => {
    const store = createMemberStore('example', 'egor');
    store.getState().updateBudget({ totalTarget: 80000, currentBalance: 5000 });
    store.getState().addStudyWorkItem({
      title: 'Портфолио', user: 'egor', space: 'work-projects', status: 'in_progress', priority: 'medium',
    });
    const reopened = createMemberStore('example', 'egor').getState();
    expect(reopened.budget).toMatchObject({ totalTarget: 80000, currentBalance: 5000 });
    expect(reopened.studyWorkItems[0].title).toBe('Портфолио');
  });
});
