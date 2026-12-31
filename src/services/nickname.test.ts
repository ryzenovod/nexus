import { describe, expect, it } from 'vitest';
import { displayNickname, loginAlias } from './nickname';

describe('nickname authentication', () => {
  it('maps a normalized nickname to one internal alias', () => {
    expect(loginAlias('  EGOR ')).toBe('egor@login.nexus.invalid');
    expect(displayNickname(loginAlias('Anya')!)).toBe('anya');
    expect(displayNickname('a@example.org')).toBe('Мой профиль');
  });
  it('rejects addresses and deceptive lookalikes', () => {
    for (const value of ['egor@example.test', 'еgor', 'anya/../', 'a', ' ', 'a'.repeat(33)]) {
      expect(loginAlias(value)).toBeNull();
    }
  });
});
