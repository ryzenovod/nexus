import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authClient } from '@/services/supabaseClient';

export function ChoosePassword({name, signOut}: {name:string; signOut:()=>void}) {
  const [busy, setBusy] = useState(false);
  const [error,setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !authClient) return;
    const values = new FormData(event.currentTarget);
    const password = String(values.get('new') || '');
    if (password !== values.get('repeat')) return setError('Пароли не совпадают.');
    if (password.trim().length<12 || new TextEncoder().encode(password).length>72) {
      return setError('Нужно не меньше 12 символов и не больше 72 байт.');
    }
    setBusy(true);
    setError('');
    try {
      const result = await authClient.auth.updateUser({password, data:{choose_password:false}});
      if (result.error) throw result.error;
      window.location.replace(window.location.pathname+'#life-book/story');
    } catch {
      setError('Не удалось сохранить пароль. Выбери новый пароль или повтори вход.');
    } finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-md px-4 py-12 text-zinc-100">
    <form className="space-y-5 rounded-2xl border border-white/10 bg-zinc-900/60 p-6" onSubmit={submit}>
      <p className="text-sm text-zinc-400">NEXUS · {name}</p>
      <h1 className="text-2xl font-semibold">Задай личный пароль</h1>
      <p className="text-sm text-zinc-300">Минимум 12 символов. После сохранения временный пароль перестанет работать.</p>
      <input type="hidden" name="username" value={name} autoComplete="username" />
      <label className="block text-sm">Новый пароль<Input className="mt-2 h-11" name="new" type="password" minLength={12} autoComplete="new-password" required /></label>
      <label className="block text-sm">Повтори пароль<Input className="mt-2 h-11" name="repeat" type="password" minLength={12} autoComplete="new-password" required /></label>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <Button className="w-full h-11" type="submit" disabled={busy}>Сохранить и открыть подарок</Button>
      <Button className="w-full h-11" type="button" disabled={busy} variant="ghost" onClick={signOut}>Выйти</Button>
    </form>
  </main>;
}
