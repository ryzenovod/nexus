import type { CashbackCard } from '@/types/nexus';

export function isTBank(value: string) {
  return /^(?:[тt](?:банк|bank)|тинькоф{1,2}|tinkoff)(?:банк|bank)?(?:black|блэк)?$/u
    .test(value.toLowerCase().replace(/[\s\p{Pd}]/gu, ''));
}

export function archivedCard(card: Pick<CashbackCard, 'id' | 'user' | 'bankName'>) {
  return card.user === 'egor' && (card.id === 'cb-tbank' || isTBank(card.bankName));
}
