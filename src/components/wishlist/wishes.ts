import type { SupabaseClient } from '@supabase/supabase-js';

export const choices = { yes: 'За', discuss: 'Обсудить', no: 'Против' } as const;
export type Choice = keyof typeof choices;
type Vote = { voter_id: string; choice: Choice };
export interface Wish {
  id: string;
  owner_id: string;
  pair_id: string | null;
  title: string;
  price_kopeks: number | null;
  category: string;
  link: string;
  notes: string;
  favorite: boolean;
  purchased: boolean;
  revision: number;
  ballot: number;
  created_at: string;
  legacy_id: string | null;
  nexus_wish_votes: Vote[];
}

export function decision(votes: Vote[]) {
  if (votes.some(v => v.choice === 'no')) return 'Есть возражение';
  if (votes.some(v => v.choice === 'discuss')) return 'Обсудим';
  if (new Set(votes.map(v => v.voter_id)).size === 2) return 'Оба за';
  return votes.length ? 'Ждём второй голос' : 'Без голосов';
}

export function kopeks(raw: string) {
  const clean = raw.trim().replace(/[ \u00a0\u202f]/g, '');
  if (!clean) return null;
  if (!/^\d{1,9}([,.]\d{1,2})?$/.test(clean)) return NaN;
  const [whole, fraction = ''] = clean.split(/[,.]/);
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export async function fetchWishes(client: SupabaseClient, userId: string, signal: AbortSignal) {
  const { data: pair, error } = await client.from('nexus_savings_pair_members')
    .select('pair_id').eq('user_id', userId).abortSignal(signal).maybeSingle();
  if (error) throw error;
  const pairId: string | null = pair?.pair_id ?? null;
  const items: Wish[] = [];
  let after = '';
  for (;;) {
    let query = client.from('nexus_wishes').select(
      'id,owner_id,pair_id,title,price_kopeks,category,link,notes,favorite,purchased,revision,ballot,created_at,legacy_id,nexus_wish_votes(voter_id,choice)'
    ).order('id').limit(100);
    if (after) query = query.gt('id', after);
    const { data, error } = await query.abortSignal(signal);
    if (error) throw error;
    items.push(...data.filter(w => w.pair_id ? w.pair_id === pairId : w.owner_id === userId));
    if (data.length < 100) break;
    after = data[data.length - 1].id;
  }
  items.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  return { pairId, items };
}
