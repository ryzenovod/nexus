import { describe, it, expect } from 'vitest';
import { decision, kopeks, type Choice } from './wishes';

describe('wishlist', () => {
  const vote = (voter_id: string, choice: Choice) => ({ voter_id, choice });
  it('requires two distinct positive votes', () => {
    const yes = vote('a', 'yes');
    expect(decision([])).toBe('Без голосов');
    expect(decision([yes, yes])).toBe('Ждём второй голос');
    expect(decision([yes, vote('b', 'yes')])).toBe('Оба за');
    expect(decision([yes, vote('b', 'discuss')])).toBe('Обсудим');
    expect(decision([vote('b', 'no'), vote('a', 'discuss')])).toBe('Есть возражение');
  });
  it('distinguishes no price, zero and fractional prices', () => {
    expect(kopeks('')).toBeNull();
    expect(kopeks('0')).toBe(0);
    expect(kopeks('1 290,01')).toBe(129001);
    expect(kopeks('4.5')).toBe(450);
    expect(kopeks('999999999.99')).toBe(99999999999);
  });
  it.each(['-3', '4.999', '1e4', '1000000000', 'руб'])('rejects invalid price %s', invalid => {
    expect(kopeks(invalid)).toBeNaN();
  });
});
