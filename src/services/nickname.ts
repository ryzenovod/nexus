// GoTrue needs a login identifier. Aliases under .invalid cannot receive mail.
// Authorisation always uses the verified auth UUID and PostgreSQL membership.
export function loginAlias(input: string) {
  const name = input.trim().toLowerCase();
  if (!/^[a-z][a-z0-9_]{2,31}$/.test(name)) return null;
  return name + '@login.nexus.invalid';
}

export function displayNickname(email?: string) {
  return email?.endsWith('@login.nexus.invalid') ? email.split('@')[0] : 'Мой профиль';
}
