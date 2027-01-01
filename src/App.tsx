import React, { useState, useEffect } from 'react';
import { useNexusStore } from './store/useNexusStore';
import { useAccount } from './components/settings/AccountWorkspace';
import { Navbar, DashboardTab } from './components/layout/Navbar';
import type { NexusTask } from './types/nexus';

// Open-source React.lazy code splitting. Heavy routes and dialogs load on demand.
const ShadcnOverview = React.lazy(() => import('./components/dashboard/ShadcnOverview').then(m => ({ default: m.ShadcnOverview })));
const NexusFinanceHub = React.lazy(() => import('./components/finances/NexusFinanceHub').then(m => ({ default: m.NexusFinanceHub })));
const ShadcnWishlist = React.lazy(() => import('./components/wishlist/ShadcnWishlist').then(m => ({ default: m.ShadcnWishlist })));
const ShadcnStudyWork = React.lazy(() => import('./components/study-work/ShadcnStudyWork').then(m => ({ default: m.ShadcnStudyWork })));
const LifeBook = React.lazy(() => import('./components/life-book/LifeBook').then(m => ({ default: m.LifeBook })));
const ShadcnTaskDialog = React.lazy(() => import('./components/command-center/ShadcnTaskDialog').then(m => ({ default: m.ShadcnTaskDialog })));
const CatRoomDialog = React.lazy(() => import('./components/visual/CatRoomDialog').then(m => ({ default: m.CatRoomDialog })));
const CommandPalette = React.lazy(() => import('./components/command-palette/CommandPalette').then(m => ({ default: m.CommandPalette })));
const SettingsModal = React.lazy(() => import('./components/settings/SettingsModal').then(m => ({ default: m.SettingsModal })));

export const App: React.FC = () => {
  const account = useAccount();
  const {
    tasks,
    selectedAssignee,
    setSelectedAssignee,
    activeWeekOffset,
    setActiveWeekOffset,
    toggleTaskCompletion,
    addTask,
    updateTask,
    deleteTask,
    syncWithLivePipeline,
  } = useNexusStore();

  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [hash, setHash] = useState(() => window.location.hash);
  const [activeTaskDialog, setActiveTaskDialog] = useState(false);
  const [activeCatRoom, setActiveCatRoom] = useState(false);
  const [selectedTaskToEdit, setSelectedTaskToEdit] = useState<NexusTask | null>(null);
  const [initialTaskDate, setInitialTaskDate] = useState<string>('inbox');
  const [activeCommandPalette, setActiveCommandPalette] = useState(false);
  const [activeSettings, setActiveSettings] = useState(false);

  useEffect(() => {
    const readLocation = () => setHash(window.location.hash);
    window.addEventListener('hashchange', readLocation);
    return () => window.removeEventListener('hashchange', readLocation);
  }, []);

  const bookRoute = /^#life-book(?:\/([a-z][a-z0-9-]{0,59}))?$/.exec(hash);
  const showBook = Boolean(account && bookRoute);
  const taskArea = hash === '#work-tasks' ? 'work' : hash === '#study-tasks' ? 'study' : undefined;
  const visibleTab = hash === '#home' ? 'wishlist' : taskArea ? 'study-work' : activeTab;
  const navigateTab = (tab: DashboardTab) => {
    if (/^#(?:home$|life-book(?:\/|$)|(?:work|study)-tasks$)/.test(window.location.hash)) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      setHash('');
    }
    setActiveTab(tab);
  };

  // Background live data sync on mount
  useEffect(() => {
    if (!account) void syncWithLivePipeline();
  }, [account, syncWithLivePipeline]);

  // Global hotkeys: 1-4 for tabs, 'n' for new task, ⌘K for search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setActiveCommandPalette(true);
        return;
      }

      if (e.key === '1') navigateTab('overview');
      if (e.key === '2') navigateTab('finances');
      if (e.key === '3') navigateTab('wishlist');
      if (e.key === '4') navigateTab('study-work');
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setInitialTaskDate('inbox');
        setSelectedTaskToEdit(null);
        setActiveTaskDialog(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleOpenNewTask = (date: string = 'inbox') => {
    setInitialTaskDate(date);
    setSelectedTaskToEdit(null);
    setActiveTaskDialog(true);
  };

  const handleTaskClick = (task: NexusTask) => {
    setSelectedTaskToEdit(task);
    setActiveTaskDialog(true);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col antialiased">
      <div className="relative z-10 flex flex-col flex-1">
        {/* ── Official shadcn/ui Navbar ── */}
        <Navbar
          activeTab={visibleTab}
          bookOpen={showBook}
          onTabChange={navigateTab}
          onOpenNewTask={() => handleOpenNewTask('inbox')}
          onOpenSearch={() => setActiveCommandPalette(true)}
          onOpenCatRoom={() => setActiveCatRoom(true)}
          onOpenSettings={() => setActiveSettings(true)}
        />

        {/* ── Main Viewport ── */}
        <main className="flex-1 flex flex-col relative z-10 max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pb-24 w-full pt-7 md:pt-9">
          <React.Suspense fallback={<div role="status" className="flex min-h-48 items-center justify-center text-sm text-zinc-400">Загрузка раздела NEXUS…</div>}>
          {showBook ? <LifeBook slug={bookRoute?.[1] ?? null} onOpenTasks={area => {
            window.location.hash = area + '-tasks';
            window.scrollTo(0, 0);
          }} /> : (
          <div key={visibleTab} className="animate-in fade-in slide-in-from-bottom-2 duration-500 ease-out w-full">
            {visibleTab === 'overview' && (
              <ShadcnOverview
                tasks={tasks}
                onToggleTask={toggleTaskCompletion}
                onTaskClick={handleTaskClick}
                onAddTask={(date) => handleOpenNewTask(date || 'inbox')}
                onDeleteTask={deleteTask}
                activeWeekOffset={activeWeekOffset}
                onOffsetChange={setActiveWeekOffset}
                selectedAssignee={selectedAssignee}
                onAssigneeChange={setSelectedAssignee}
                onNavigateTab={navigateTab}
              />
            )}

            {visibleTab === 'finances' && <NexusFinanceHub />}

            {visibleTab === 'wishlist' && <ShadcnWishlist />}

            {visibleTab === 'study-work' && <ShadcnStudyWork key={taskArea ?? 'all'} area={taskArea} />}
          </div>
          )}
          </React.Suspense>
        </main>
      </div>

      <React.Suspense fallback={null}>
      {/* ── shadcn Task Modal Dialog ── */}
      {activeTaskDialog && <ShadcnTaskDialog
        isOpen={activeTaskDialog}
        taskToEdit={selectedTaskToEdit}
        initialDate={initialTaskDate}
        onClose={() => {
          setActiveTaskDialog(false);
          setSelectedTaskToEdit(null);
        }}
        onSave={(data) => {
          addTask(data);
          setActiveTaskDialog(false);
          setSelectedTaskToEdit(null);
        }}
        onUpdate={(id, updates) => {
          updateTask(id, updates);
          setActiveTaskDialog(false);
          setSelectedTaskToEdit(null);
        }}
        onDelete={(id) => {
          deleteTask(id);
          setActiveTaskDialog(false);
          setSelectedTaskToEdit(null);
        }}
      />}

      {/* ── Room of Cyber Cat Mascot Dialog ── */}
      {activeCatRoom && <CatRoomDialog
        isOpen={activeCatRoom}
        onClose={() => setActiveCatRoom(false)}
      />}

      {/* ── Command Palette (⌘K) ── */}
      {activeCommandPalette && <CommandPalette
        isOpen={activeCommandPalette}
        onClose={() => setActiveCommandPalette(false)}
        onSelectTab={(tab) => {
          if (tab === 'command-center') navigateTab('overview');
          else if (tab === 'finances') navigateTab('finances');
          else if (tab === 'wishlist') navigateTab('wishlist');
          else if (tab === 'study-work') navigateTab('study-work');
        }}
        onToggleWidgetMode={() => {}}
        onOpenSettings={() => setActiveSettings(true)}
      />}

      {/* ── Settings & Supabase Modal ── */}
      {activeSettings && <SettingsModal
        isOpen={activeSettings}
        onClose={() => setActiveSettings(false)}
      />}
      </React.Suspense>
    </div>
  );
};

export default App;
