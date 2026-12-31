import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
function read(relativePath: string) {
  return readFileSync(new URL(relativePath, root), 'utf8');
}

describe('NEXUS public build security contract', () => {
  it('never embeds an unauthenticated public task/calendar snapshot', () => {
    expect(existsSync(new URL('public/live-data.json', root))).toBe(false);
    expect(read('src/store/useNexusStore.ts')).not.toContain("fetch('./live-data.json'");
  });

  it('has no open USING(true) database policies in deployment SQL', () => {
    for (const filename of ['supabase/schema.sql', 'supabase/security_migration.sql']) {
      const sql = read(filename).toLowerCase();
      expect(sql).not.toMatch(/using\s*\(\s*true\s*\)/);
      expect(sql).toContain('auth.uid()');
      expect(sql).toContain('revoke all');
      expect(sql).toContain('nexus_members');
    }
  });

  it('keeps partially initialized databases safe and skips absent legacy tables', () => {
    const migration = read('supabase/security_migration.sql').toLowerCase();
    expect(migration).toContain("to_regclass(format('public.%i', t)) is null");
    expect(migration).toContain("array['nexus_members'");
    expect(migration).toContain('revoke all on public.%i from public, anon, authenticated');
    expect(migration).toContain('create policy nexus_members_self_read');
    expect(migration).not.toMatch(/using\s*\(\s*true\s*\)/);
  });

  it('keeps expense ownership and visibility immutable and closes legacy cloud tables', () => {
    const migration = read('supabase/security_migration.sql');
    expect(read('supabase/schema.sql')).toContain(migration);
    expect(migration).toContain("'nexus_finances','nexus_study_work','nexus_sync'");
    expect(migration).not.toContain("scope = 'shared' or paid_by");
    expect(migration).toContain("scope = 'shared' and pair_id in (select p.pair_id from public.nexus_savings_pair_members p)");
    expect(migration).toContain('nexus_expense_assign_pair');
    expect(migration).toContain('grant insert (id, scope, spent_on, amount_kopeks, category, description)');
    expect(migration).toContain('grant update (spent_on, amount_kopeks, category, description)');
  });

  it('does not send legacy app state or bank ledger rows to cloud tables', () => {
    const store = read('src/store/useNexusStore.ts');
    const client = read('src/services/supabaseClient.ts');
    expect(store).not.toContain('pendingTickTickCompletions:');
    expect(store).not.toContain('supabaseClient');
    expect(client).not.toContain('nexus_sync');
    expect(read('src/finance/storage.ts')).not.toContain('supabase');
  });

  it('requires explicit CSV recovery and archives the original encrypted payload', () => {
    const ui = read('src/components/finances/NexusFinanceHub.tsx');
    const store = read('src/finance/storage.ts');
    expect(ui).toContain('rebuildLockedLedgerFromCSV(rows, chosen)');
    expect(ui).toContain("recoveryPhraseRef.current?.value.trim() !== 'ВОССТАНОВИТЬ'");
    expect(ui).toContain('replacementAcknowledged');
    expect(ui).toContain('Checkbox checked={replacementAcknowledged}');
    expect(store).toContain('archive-before-password-recovery-v1');
    expect(store).toContain('store.put(current, RECOVERY_ARCHIVE_KEY)');
    expect(store).toContain('store.put(replacement, KEY)');
  });

  it('checks autosave failures before locking or exporting encrypted backups', () => {
    const component = read('src/components/finances/NexusFinanceHub.tsx');
    expect(component).toContain('const saveFailure = useRef<Error | null>(null)');
    expect(component).toContain('if (saveFailure.current) throw saveFailure.current');
    expect(component).toContain('await ensureSaved()');
    expect(component).toContain('Не закрывай вкладку');
  });

  it('does not include public write bridge or browser bot token requests', () => {
    const server = read('vite.config.ts');
    expect(server).toContain("host: '127.0.0.1'");
    expect(server).not.toContain('api/ticktick/create');
    expect(server).not.toContain('api/ticktick/complete');
    expect(server).not.toContain('api/save-supabase-env');
    expect(server).not.toContain('exec(');
    expect(read('src/services/telegramBotService.ts')).not.toContain('api.telegram.org/bot');
  });

  it('has restrictive CSP and no embedded credential notes', () => {
    expect(read('vite.config.ts')).toContain('Content-Security-Policy');
    expect(read('vite.config.ts')).toContain("object-src 'none'");
    const source = read('src/data/nexusInitialData.ts');
    expect(source).not.toMatch(/Пароль:/i);
    expect(source).not.toMatch(/Логин:/i);
    expect(source).toContain('initialTasks: NexusTask[] = []');
  });
});
