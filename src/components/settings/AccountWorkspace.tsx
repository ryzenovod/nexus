import { WorkspaceSync } from './WorkspaceSync';
import { memberOf } from '@/services/member';
import { ChoosePassword } from './ChoosePassword';
import { displayNickname } from '@/services/nickname';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { Button } from '@/components/ui/button';
import { accountMode, authClient, clientForAccessToken, supabaseOrigin } from '@/services/supabaseClient';
import { createMemberStore, NexusStoreContext } from '@/store/useNexusStore';
import { createPrivateLedger, offlineLedger } from '@/finance/storage';
import { createPrivateFinanceOverview, offlineFinanceOverview } from '@/finance/privateOverview';
import { SupabaseAuthPanel } from './SupabaseAuthPanel';

interface Account {
  user: User;
  client: SupabaseClient;
}

type Access =
  | { status: 'checking' | 'anonymous' | 'denied' | 'error' }
  | { status: 'member'; account: Account };

const AccountContext = createContext<Account | null>(null);
const FinanceContext = createContext({ ledger: offlineLedger, overview: offlineFinanceOverview });
export const useAccount = () => useContext(AccountContext);
export const useLocalFinance = () => useContext(FinanceContext);

function MemberWorkspace({ account, children, signOut }: { account: Account; children: ReactNode; signOut: () => void }) {
  const member = memberOf(account);
  const flush = useRef<() => Promise<void>>(async () => {});
  const [leaving, setLeaving] = useState(false);
  async function leave() {
    setLeaving(true);
    // Keep an offline sign-out possible even if the request stalls.
    await Promise.race([flush.current(), new Promise(resolve => setTimeout(resolve, 2000))]);
    signOut();
  }
  const [resources] = useState(() => {
    const scope = supabaseOrigin + ':' + account.user.id;
    return {
      store: createMemberStore(scope, memberOf(account)),
      finance: { ledger: createPrivateLedger(scope), overview: createPrivateFinanceOverview() },
    };
  });

  return <AccountContext.Provider value={account}>
    <NexusStoreContext.Provider value={resources.store}>
      <FinanceContext.Provider value={resources.finance}>
        <div className="flex flex-wrap items-center justify-end gap-2 border-b border-white/10 bg-zinc-950 px-4 py-1 text-xs text-zinc-300">
          {member && <WorkspaceSync flush={flush} store={resources.store} client={account.client} userId={account.user.id} member={member} />}
          <span className="break-all">{displayNickname(account.user.email)}</span>
          <Button size="sm" variant="ghost" disabled={leaving} onClick={leave}>Выйти</Button>
        </div>
        {children}
      </FinanceContext.Provider>
    </NexusStoreContext.Provider>
  </AccountContext.Provider>;
}

export function AccountWorkspace({ children }: { children: ReactNode }) {
  const [access, setAccess] = useState<Access>({ status: 'checking' });
  const [signOutError, setSignOutError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const signingOut = useRef(false);

  useEffect(() => {
    if (!authClient) return;
    const client = authClient;
    let live = true;
    let version = 0;
    let timer: ReturnType<typeof setTimeout>;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, session: Session | null) => {
      clearTimeout(timer);
      const current = ++version;
      if (!session) {
        setAccess({ status: 'anonymous' });
        return;
      }

      if (signingOut.current) return;
      setAccess(previous =>
        previous.status === 'member' && previous.account.user.id === session.user.id
          ? previous : { status: 'checking' }
      );
      // Do network requests outside the Auth callback lock.
      timer = setTimeout(async () => {
        try {
          const { data: { user }, error } = await client.auth.getUser(session.access_token);
          if (!live || current !== version || signingOut.current) return;
          if (error || !user || user.id !== session.user.id) {
            setAccess({ status: 'error' });
            return;
          }
          const scopedClient = clientForAccessToken(session.access_token);
          const membership = await scopedClient.from('nexus_members').select('user_id').eq('user_id', user.id).maybeSingle();
          if (!live || current !== version || signingOut.current) return;
          if (membership.error) setAccess({ status: 'error' });
          else if (!membership.data) setAccess({ status: 'denied' });
          else setAccess({ status: 'member', account: { user, client: scopedClient } });
        } catch {
          if (live && current === version && !signingOut.current) setAccess({ status: 'error' });
        }
      }, 0);
    });
    return () => {
      live = false;
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [attempt]);

  const signOut = async () => {
    if (!authClient || signingOut.current) return;
    signingOut.current = true;
    setAccess({ status: 'checking' });
    setSignOutError(false);
    try {
      const { error } = await authClient.auth.signOut({ scope: 'local' });
      if (error) throw error;
      setAccess({ status: 'anonymous' });
    } catch {
      setSignOutError(true);
      setAccess({ status: 'error' });
    } finally {
      signingOut.current = false;
    }
  };

  if (!accountMode) return children;
  if (access.status === 'member') {
    const { account } = access;
    if (account.user.user_metadata.choose_password === true) {
      return <ChoosePassword name={displayNickname(account.user.email)} signOut={signOut} />;
    }
    return <MemberWorkspace key={account.user.id} account={account} signOut={signOut}>
      {children}
    </MemberWorkspace>;
  }

  return <main className="mx-auto max-w-md space-y-3 px-4 py-14 text-zinc-100">
    {!authClient ? <p role="alert">Проверь настройки подключения к Supabase.</p>
      : access.status === 'anonymous' ? <SupabaseAuthPanel />
      : access.status === 'checking' ? <p role="status">Проверяем доступ…</p>
      : <>
        <p role="alert">{access.status === 'denied' ? 'Аккаунт не входит в пространство NEXUS.'
          : signOutError ? 'Не удалось выйти. Повтори попытку.' : 'Не удалось подтвердить доступ.'}</p>
        {access.status === 'error' && !signOutError && <Button onClick={() => {
          setAccess({ status: 'checking' });
          setAttempt(value => value + 1);
        }}>Повторить проверку</Button>}
        <Button variant="outline" onClick={signOut}>Выйти</Button>
      </>}
  </main>;
}
