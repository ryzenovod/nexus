import type { NexusState } from '@/store/useNexusStore';
import { initialBudget, initialCoupleGamification } from '@/data/nexusInitialData';
import { visibleProject, type Member } from './member';

type Entry = Record<string, unknown> | null;
export type RecordsMap = Record<string, Entry>;
export type Checkpoint = { revision: number; records: RecordsMap };
export type Conflict = { key: string; local: Entry; cloud: Entry };

const collections = ['tasks','studyWorkItems','customStudySpaces','hseCalculators','rudnSubjects',
  'cashbackCards','utilityBills','blueprintPins'] as const;
export const fields = [...collections, 'customColumnMeta','budget','transactions','gamification',
  'gpbCashbackClaimed','pomodoroCompletedSessions'] as const;

export const labels: Record<string, string> = {
  tasks: 'Задача', studyWorkItems: 'Проект', customStudySpaces: 'Направление',
  hseCalculators: 'Оценки', rudnSubjects: 'Оценки', cashbackCards: 'Кэшбэк',
  utilityBills: 'ЖКХ', blueprintPins: 'Дом', column: 'Название раздела',
  wallet: 'Ручной бюджет и операции', gamification: 'Котик', focus: 'Сеансы фокуса'
};

// JSONB does not preserve object key order. Arrays retain their order.
export const stable = (value: unknown) => JSON.stringify(value, (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
const same = (a: unknown, b: unknown) => stable(a) === stable(b);
const columnIds = (member: Member) => member === 'egor' ? ['work-projects','hse-egor']
  : ['work-projects','rudn-anya','yaprofi-dfo'];

function syncCardFields(card: NexusState['cashbackCards'][number]) {
  const { id, user, bankName, bankColor, categories, activeMonth, claimed, claimDeadline,
    actionRequired, specialFeature, gradientPreset } = card;
  return { id, user, bankName, bankColor, activeMonth, claimed, claimDeadline, actionRequired,
    specialFeature, gradientPreset, categories: categories.map(({ category, percent, note }) => ({ category, percent, note })) };
}

// Only use the member projection. Device settings, sessions, card details, raw bank
// imports, Telegram, legacy wishes and UI state never enter the document.
export function project(state: NexusState, defaults: NexusState, member: Member): RecordsMap {
  const records: RecordsMap = {};
  for (const group of collections) {
    if (group === 'hseCalculators' && member !== 'egor' || group === 'rudnSubjects' && member !== 'anya') continue;
    for (const row of state[group]) {
      if (group === 'tasks' && 'assignee' in row && ![member,'all','together'].includes(row.assignee)) continue;
      if (group === 'studyWorkItems' && 'space' in row && !visibleProject(member, row)) continue;
      if (group === 'customStudySpaces' && 'user' in row && row.user !== member && row.user !== 'together') continue;
      if ('bankName' in row && (row.id === 'cb-placeholder' || (row.user !== member && row.user !== 'joint'))) continue;
      const key = group + ':' + row.id;
      if (Object.hasOwn(records, key)) throw Error('Duplicate id');
      records[key] = 'bankName' in row ? syncCardFields(row) : { ...row };
    }
  }
  for (const id of columnIds(member)) {
    const meta = state.customColumnMeta?.[id];
    if (meta && !same(meta, defaults.customColumnMeta?.[id])) records['column:' + id] = { title: meta.title, subtitle: meta.subtitle };
  }
  const budget = { ...state.budget };
  if (member === 'egor') {
    budget.anyaContribution = 0;
    delete budget.anyaTarget;
    delete budget.anyaNote;
  } else {
    budget.egorContribution = 0;
    delete budget.egorTarget;
    delete budget.egorNote;
  }
  const transactions = state.transactions.filter(t => t.paidBy === member || t.paidBy === 'joint');
  // Keep the manual balance and its transactions together when resolving a conflict.
  if (!same(budget, initialBudget) || transactions.length || state.gpbCashbackClaimed)
    records.wallet = { budget, transactions, claimed: state.gpbCashbackClaimed };
  if (!same(state.gamification, initialCoupleGamification)) records.gamification = { ...state.gamification };
  if (state.pomodoroCompletedSessions) records.focus = { count: state.pomodoroCompletedSessions };
  return records;
}

export function merge(base: RecordsMap, local: RecordsMap, remote: RecordsMap, choices: (Conflict & { keep: 'local' | 'cloud' })[] = []) {
  const records: RecordsMap = {};
  const conflicts: Conflict[] = [];
  for (const key of new Set([...Object.keys(local), ...Object.keys(remote), ...Object.keys(base)])) {
    const choice = choices.find(c => c.key === key);
    const here = local[key] ?? null;
    const there = remote[key] ?? null;
    const old = base[key] ?? null;
    // Keep an explicit deletion marker for an older device joining for the first time.
    if (same(here, there) || same(here, old)) records[key] = there;
    else if (same(there, old) && !(remote[key] === null && !(key in base))) records[key] = here;
    else if (choice?.key === key && same(here, choice.local) && same(there, choice.cloud)) {
      records[key] = choice.keep === 'local' ? here : there;
    } else {
      conflicts.push({ key, local: here, cloud: there });
      records[key] = there;
    }
  }
  return { records, conflicts };
}

// Rebuild only allow-listed fields. Never spread a remote document into Zustand.
export function materialize(records: RecordsMap, state: NexusState, defaults: NexusState, member: Member) {
  const data: Partial<NexusState> = {};
  for (const key of Object.keys(records)) {
    if (!Object.hasOwn(labels, key.split(':')[0])) throw Error('Unknown workspace format');
  }
  for (const group of collections) {
    const rows = Object.entries(records).filter(([k, v]) => k.startsWith(group + ':') && v !== null)
      .map(([k, v]) => {
        if (!v || typeof v.id !== 'string' || group + ':' + v.id !== k) throw Error('Invalid item');
        if (['tasks','studyWorkItems','customStudySpaces','blueprintPins'].includes(group) && typeof v.title !== 'string')
          throw Error('Invalid title');
        if (group === 'cashbackCards') {
          if (!Array.isArray(v.categories) || typeof v.bankName !== 'string') throw Error('Invalid categories');
          const card = state.cashbackCards.find(c => c.id === v.id);
          return { ...v, digits: card?.digits, expiry: card?.expiry, cardHolder: card?.cardHolder };
        }
        return v;
      });
    // Preserve current list order on this device. Remote additions appear first.
    const positions = new Map(state[group].map((r, i) => [r.id, i]));
    rows.sort((a, b) => (positions.get(String(a.id)) ?? -1) - (positions.get(String(b.id)) ?? -1));
    if (!same(rows, state[group].filter(r => r.id !== 'cb-placeholder'))) Object.assign(data, { [group]: rows });
  }
  const meta = { ...state.customColumnMeta };
  for (const id of columnIds(member)) {
    const value = records['column:' + id] ?? defaults.customColumnMeta?.[id];
    if (value) meta[id] = value;
  }
  if (!same(meta, state.customColumnMeta)) data.customColumnMeta = meta;
  const wallet = records.wallet;
  if (wallet && (!Array.isArray(wallet.transactions) || !wallet.budget || typeof wallet.budget !== 'object')) throw Error('Invalid budget');
  data.budget = (wallet?.budget ?? initialBudget) as NexusState['budget'];
  data.transactions = (wallet?.transactions ?? []) as NexusState['transactions'];
  data.gpbCashbackClaimed = !!wallet?.claimed;
  data.gamification = (records.gamification ?? initialCoupleGamification) as NexusState['gamification'];
  data.pomodoroCompletedSessions = Number(records.focus?.count ?? 0);
  const check = project({ ...state, ...data }, defaults, member);
  const present = Object.fromEntries(Object.entries(records).filter(([,v]) => v !== null));
  if (!same(check, present)) throw Error('Unsupported or mismatched workspace');
  return data;
}
