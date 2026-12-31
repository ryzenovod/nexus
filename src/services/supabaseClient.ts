import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
export const accountMode = Boolean(url || publishableKey);

function authOrigin() {
  if (!url || !publishableKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    if (parsed.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/i.test(parsed.hostname)) return parsed.origin;
    if (import.meta.env.MODE === 'personal' && parsed.origin === 'http://127.0.0.1:58440'
        && window.location.origin === parsed.origin) return parsed.origin;
    if (import.meta.env.DEV && import.meta.env.MODE === 'nexus-test'
        && parsed.protocol === 'http:' && parsed.hostname === '127.0.0.1') return parsed.origin;
  } catch {
    return null;
  }
  return null;
}

export const supabaseOrigin = authOrigin();
// Supabase also uses storageKey as a BroadcastChannel name. sessionStorage alone
// would still deliver another tab's session to our onAuthStateChange handler.
function tabKey(origin: string) {
  const name = 'nexus-tab:' + origin;
  const id = sessionStorage.getItem(name) ?? crypto.randomUUID();
  sessionStorage.setItem(name, id);
  return 'nexus-auth:' + id;
}

export const authClient = supabaseOrigin && publishableKey ? createClient(supabaseOrigin, publishableKey, {
  auth: { detectSessionInUrl: false, storage: window.sessionStorage, storageKey: tabKey(supabaseOrigin) },
}) : null;

// Bind each request to the session that opened the workspace. A pending action
// from that workspace cannot pick up another user's token after account switch.
export function clientForAccessToken(accessToken: string) {
  if (!supabaseOrigin || !publishableKey) throw new Error('Supabase не настроен');
  return createClient(supabaseOrigin, publishableKey, { accessToken: async () => accessToken });
}
