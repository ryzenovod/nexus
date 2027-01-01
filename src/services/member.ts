export type Member = 'egor' | 'anya';

// Presentation only. Authentication and row access use the Supabase user UUID.
export function memberOf(account: { user: { app_metadata: Record<string, unknown> } } | null): Member | null {
  const role = account?.user.app_metadata.nexus;
  return role === 'egor' || role === 'anya' ? role : null;
}

export function visibleProject(member: Member | null, item: { space: string; user: string }) {
  if (!member || (item.user !== member && item.user !== 'together')) return false;
  if (['work-egor', 'hse', 'hse-egor'].includes(item.space)) return member === 'egor';
  if (['projects-anya', 'rudn', 'rudn-anya', 'yaprofi-dfo', 'yaprofi-cfo', 'yaprofi'].includes(item.space)) return member === 'anya';
  return true;
}
