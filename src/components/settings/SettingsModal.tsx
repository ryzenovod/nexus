import { memberOf } from '@/services/member';
import { useAccount } from '@/components/settings/AccountWorkspace';
import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { 
  X, 
  Cloud, 
  Upload, 
  Download, 
  RotateCcw, 
} from 'lucide-react';
import { useNexusStore } from '../../store/useNexusStore';
interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
}) => {
  const account = useAccount();
  const member = memberOf(account);
  const {
    resetToDefaultData,
    tasks,
    budget,
    transactions,
    wishlist,
    studyWorkItems,
    addTask,
  } = useNexusStore();

  // TickTick Import State
  const [ticktickText, setTicktickText] = useState('');
  const [importStatus, setImportStatus] = useState<string | null>(null);

  if (!isOpen) return null;

  // Export all state to JSON
  const handleExportBackup = () => {
    const localBudget = { ...budget };
    if (account && member !== 'egor') {
      localBudget.egorContribution = 0;
      delete localBudget.egorNote;
      delete localBudget.egorTarget;
    }
    if (account && member !== 'anya') {
      localBudget.anyaContribution = 0;
      delete localBudget.anyaNote;
      delete localBudget.anyaTarget;
    }
    const backupData = {
      exportedAt: new Date().toISOString(),
      tasks,
      budget: localBudget,
      transactions,
      wishlist,
      studyWorkItems,
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: 'application/json',
    });
    const downloadUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = `nexus-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(downloadUrl);
  };

  // TickTick CSV / JSON Parser
  const handleImportTickTick = () => {
    if (!ticktickText.trim()) return;

    try {
      let importedCount = 0;

      // Try JSON first
      if (ticktickText.trim().startsWith('[') || ticktickText.trim().startsWith('{')) {
        const parsed = JSON.parse(ticktickText);
        const items = Array.isArray(parsed) ? parsed : [parsed];

        items.forEach((item: any) => {
          if (item.title || item.Title) {
            addTask({
              title: item.title || item.Title,
              notes: item.content || item.notes || undefined,
              completed: !!(item.status === 2 || item.completed),
              bracketColor: 'active',
              category: 'Дом',
              room: 'Все',
              assignee: 'together',
              date: item.dueDate ? item.dueDate.slice(0, 10) : 'inbox',
            });
            importedCount++;
          }
        });
      } else {
        // Fallback to CSV format: Title, Date, Content, Priority, etc.
        const lines = ticktickText.split('\n').filter((l) => l.trim().length > 0);
        lines.forEach((line, index) => {
          if (index === 0 && line.toLowerCase().includes('title')) return; // skip header
          const cols = line.split(',').map((c) => c.replace(/^"|"$/g, '').trim());
          if (cols[0]) {
            addTask({
              title: cols[0],
              notes: cols[2] || undefined,
              completed: false,
              bracketColor: 'active',
              category: 'Дом',
              room: 'Все',
              assignee: 'together',
              date: cols[1] && cols[1].includes('-') ? cols[1].slice(0, 10) : 'inbox',
            });
            importedCount++;
          }
        });
      }

      setImportStatus(`Успешно импортировано ${importedCount} задач из TickTick!`);
      setTicktickText('');
    } catch (e) {
      setImportStatus('Ошибка при парсинге данных. Проверьте формат CSV или JSON.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 10 }}
        className="relative w-full min-w-0 max-w-2xl rounded-2xl border border-white/10 bg-[#12141a] p-6 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-bold text-white">
              Настройки NEXUS
            </h2>
          </div>
          <button
            type="button"
            aria-label="Закрыть настройки"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* 2. TICKTICK IMPORT */}
          <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Upload className="h-4 w-4 text-amber-400" />
              <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                Импорт задач из TickTick (CSV или JSON)
              </h3>
            </div>

            <p className="text-xs text-zinc-400">
              Экспортируйте задачи из настроек TickTick (Backup) и вставьте текст CSV или JSON в поле ниже:
            </p>

            <textarea
              rows={3}
              value={ticktickText}
              onChange={(e) => setTicktickText(e.target.value)}
              placeholder="Вставьте содержимое CSV или JSON из TickTick..."
              className="w-full rounded-lg border border-white/10 bg-black/50 p-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-amber-500/50"
            />

            {importStatus && (
              <div className="text-xs text-emerald-400 font-medium">
                {importStatus}
              </div>
            )}

            <button
              type="button"
              onClick={handleImportTickTick}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-black hover:bg-amber-400 transition-colors"
            >
              Импортировать в NEXUS
            </button>
          </div>

          {/* 3. BACKUP & SYSTEM RESET */}
          <div className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              {account ? 'Экспорт текущих данных' : 'Локальные данные профиля'}
            </h3>

            {account && <p className="text-xs text-zinc-400">Статус синхронизации и выбор версий — сверху рядом с ником. JSON содержит задачи, проекты, ручной бюджет, операции и старые желания с устройства.</p>}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleExportBackup}
                className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/10 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Скачать бэкап (JSON)</span>
              </button>

              {!account && <button
                type="button"
                onClick={() => {
                  if (confirm('Удалить локальные задачи, покупки, карты и настройки этого профиля? Данные в Supabase останутся.')) {
                    resetToDefaultData();
                    onClose();
                  }
                }}
                className="flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-300 hover:bg-red-500/20 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Сбросить локальные данные</span>
              </button>}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
