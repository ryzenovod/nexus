import { useState, type FormEvent } from 'react';
import { ArrowRight, BookOpen, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { authClient } from '@/services/supabaseClient';
import { loginAlias } from '@/services/nickname';

export function SupabaseAuthPanel() {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const signIn = async (event: FormEvent) => {
    event.preventDefault();
    if (!authClient || busy) return;
    const email = loginAlias(name);
    if (!email) return setError('Введи ник латиницей, без адреса почты.');
    setBusy(true);
    setError('');
    try {
      const result = await authClient.auth.signInWithPassword({ email, password });
      if (result.error) {
        setError(result.error.status === 429 ? 'Слишком много попыток. Попробуй позже.'
          : 'Не удалось войти. Проверь ник и пароль.');
        setPassword('');
        setVisible(false);
      }
    } catch {
      setError('Не удалось связаться с сервером входа.');
    } finally {
      setBusy(false);
    }
  };

  return <form className="space-y-6 rounded-2xl border border-white/10 bg-zinc-900/60 p-6 sm:p-8" onSubmit={signIn}>
    <header>
      <div className="flex items-center gap-2 text-sm font-medium tracking-widest text-zinc-400"><BookOpen size={18} />NEXUS</div>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight">Книга жизни</h1>
      <p className="mt-2 text-sm text-zinc-400">Войди, чтобы открыть свои страницы и общие планы.</p>
    </header>
    <div className="space-y-4">
      <label className="block text-sm" htmlFor="nickname">Ник
        <Input id="nickname" className="mt-2 h-11" name="username" required maxLength={32}
          autoComplete="username" autoCapitalize="none" spellCheck={false} value={name}
          onChange={event => setName(event.target.value)} />
      </label>
      <div className="relative">
        <label className="block text-sm" htmlFor="password">Пароль</label>
        <Input id="password" className="mt-2 h-11 pr-12" required type={visible ? 'text' : 'password'}
          name="password" autoComplete="current-password" value={password}
          onChange={event => setPassword(event.target.value)} />
        <Button type="button" variant="ghost" className="absolute bottom-0 right-0 size-11"
          aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'} onClick={() => setVisible(!visible)}>
          {visible ? <EyeOff /> : <Eye />}
        </Button>
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    <Button className="h-11 w-full bg-zinc-100 text-zinc-950 hover:bg-white" disabled={busy} type="submit">
      {busy ? 'Входим…' : 'Войти'} <ArrowRight />
    </Button>
    {import.meta.env.MODE === 'personal' && <p className="border-t border-white/10 pt-4 text-sm leading-5 text-zinc-400">
      Впервые здесь? Открой «Первый вход.command» в папке NEXUS-sandbox на этом Mac и задай пароль.
    </p>}
  </form>;
}
