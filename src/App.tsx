import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CalendarRange,
  CheckSquare,
  ChevronDown,
  Grid3X3,
  LogOut,
  Map as MapIcon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ShieldAlert,
  Star,
  Trash2,
  Trees,
  User as UserIcon,
} from 'lucide-react';
import {
  AppView,
  CatReminderItem,
  CityStatusFilter,
  RotationDeg,
} from './types/projectCity';
import {
  computeCatReminders,
  countMyCompletedWork,
  getTaiwanClockInfo,
} from './domain/cityRules';
import { buildDefaultAnnualReview, extractYearFromDate } from './domain/analyticsEngine';
import { useCityStore } from './hooks/useCityStore';
import { CityCanvas3D } from './city3d/CityCanvas3D';
import { BuildingDetailPanel } from './components/BuildingDetailPanel';
import {
  DeleteConfirmModal,
  NewNonProjectModal,
  NewProjectModal,
  TreeInspectorModal,
} from './components/ProjectModals';
import { ProjectsView } from './components/ProjectsView';
import { TimelineView } from './components/TimelineView';
import { MyWorkView } from './components/MyWorkView';
import { CatAssistant } from './components/CatAssistant';
import { AccountModal } from './components/AccountModal';
import { getUserAccountLabel } from './services/firebase';

const FILTER_LABELS: Record<CityStatusFilter, string> = {
  all: '全部建築',
  active: '進行中',
  ready: '準備開工',
  completed: '已完工',
};

export default function App() {
  const store = useCityStore();

  // Live Taiwan clock (UTC+8): 06:00-17:59 Day, 18:00-05:59 Night
  const [clock, setClock] = useState(() => getTaiwanClockInfo());
  useEffect(() => {
    const syncClock = () => setClock(getTaiwanClockInfo());
    syncClock();
    const timer = window.setInterval(syncClock, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', clock.isNight);
  }, [clock.isNight]);

  const [activeView, setActiveView] = useState<AppView>('city');
  const [statusFilter, setStatusFilter] = useState<CityStatusFilter>('all');
  const [showFilterMenu, setShowFilterMenu] = useState(false);

  const [layoutMode, setLayoutMode] = useState(false);
  const [deleteMode, setDeleteMode] = useState(false);

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedInitialStageId, setSelectedInitialStageId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [deleteTargetProjectId, setDeleteTargetProjectId] = useState<string | null>(null);

  const [showNewProjectModal, setShowNewProjectModal] = useState(false);
  const [showNewNonProjectModal, setShowNewNonProjectModal] = useState(false);
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('project_city_nav_collapsed_v1') === '1';
    } catch {
      return false;
    }
  });

  const toggleNavCollapsed = () => {
    setNavCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('project_city_nav_collapsed_v1', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  // Clear open entity drawers when authMode changes (e.g., sign-out clears personal view)
  useEffect(() => {
    setSelectedProjectId(null);
    setSelectedInitialStageId(null);
    setSelectedTaskId(null);
    setDeleteTargetProjectId(null);
    setLayoutMode(false);
    setDeleteMode(false);
  }, [store.authMode]);

  const completedWorkCount = useMemo(
    () => countMyCompletedWork(store.todos, store.nonProjectTasks),
    [store.nonProjectTasks, store.todos],
  );

  const activeYearSkills = useMemo(() => {
    const year = extractYearFromDate(clock.todayIso) ?? 2026;
    const rev =
      store.annualReviews.find((r) => r.year === year) ??
      buildDefaultAnnualReview(year, store.user?.uid ?? 'demo_visitor');
    return rev.skills;
  }, [clock.todayIso, store.annualReviews, store.user?.uid]);

  const catReminders = useMemo(
    () =>
      computeCatReminders(
        store.projects,
        store.stages,
        store.todos,
        store.nonProjectTasks,
        clock.todayIso,
      ),
    [clock.todayIso, store.nonProjectTasks, store.projects, store.stages, store.todos],
  );

  const selectedProject = useMemo(
    () => store.projects.find((p) => p.id === selectedProjectId) ?? null,
    [selectedProjectId, store.projects],
  );

  const selectedProjectStages = useMemo(
    () =>
      selectedProject
        ? store.stages.filter((s) => s.projectId === selectedProject.id)
        : [],
    [selectedProject, store.stages],
  );

  const selectedProjectTodos = useMemo(
    () =>
      selectedProject
        ? store.todos.filter((t) => t.projectId === selectedProject.id)
        : [],
    [selectedProject, store.todos],
  );

  const selectedTask = useMemo(
    () => store.nonProjectTasks.find((t) => t.id === selectedTaskId) ?? null,
    [selectedTaskId, store.nonProjectTasks],
  );

  const deleteTargetProject = useMemo(
    () => store.projects.find((p) => p.id === deleteTargetProjectId) ?? null,
    [deleteTargetProjectId, store.projects],
  );

  const openProjectDetail = (projectId: string, stageId?: string | null) => {
    setSelectedTaskId(null);
    setSelectedInitialStageId(stageId ?? null);
    setSelectedProjectId(projectId);
  };

  const handleSelectProjectOnCanvas = (projectId: string) => {
    if (layoutMode) {
      // In Layout Mode, clicking selects the building for the floating 90° rotate button without opening drawer
      setSelectedProjectId((prev) => (prev === projectId ? null : projectId));
      return;
    }
    openProjectDetail(projectId, null);
  };

  const handleSelectReminder = (item: CatReminderItem) => {
    if (item.targetType === 'nonProject') {
      const exists = store.nonProjectTasks.some((t) => t.id === item.itemId);
      if (exists) {
        setSelectedProjectId(null);
        setSelectedTaskId(item.itemId);
      } else {
        setActiveView('my-work');
      }
      return;
    }
    if (item.projectId) {
      openProjectDetail(item.projectId, item.stageId ?? null);
    }
  };

  const handleToggleLayoutMode = () => {
    setDeleteMode(false);
    setLayoutMode((prev) => {
      const next = !prev;
      if (next) {
        setSelectedProjectId(null);
        setSelectedTaskId(null);
        store.showToast('已進入布置模式：拖曳對齊方格，放手自動儲存');
      } else {
        setSelectedProjectId(null);
      }
      return next;
    });
  };

  const handleToggleDeleteMode = () => {
    setLayoutMode(false);
    setSelectedProjectId(null);
    setSelectedTaskId(null);
    setDeleteMode((prev) => !prev);
  };

  const handleCommitProjectMove = (
    projectId: string,
    placement: { gridX: number; gridZ: number; rotation: RotationDeg },
  ) => {
    void store.moveProject(projectId, placement);
  };

  const handleCommitTaskMove = (taskId: string, placement: { gridX: number; gridZ: number }) => {
    void store.moveNonProjectTask(taskId, placement);
  };

  // Unauthorized Google account full-screen gate
  if (store.authMode === 'unauthorized') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF9F6] dark:bg-[#1B2436] text-[#2B2D2F] dark:text-[#F3F5F8] p-6">
        <div className="max-w-md w-full rounded-3xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/12 p-6 shadow-xl space-y-4 text-center">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#D1644B]/14 text-[#D1644B] flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold">此帳號沒有存取權限</h1>
          <p className="text-sm text-[#6E7278] dark:text-[#A2AFC2] leading-relaxed">
            「築日 Project City」為個人專屬城市工作區，僅授權指定擁有者帳號存取正式資料。
            目前登入帳號（{store.user?.email}）未在授權名單內。
          </p>
          <button
            type="button"
            onClick={() => store.signOutUser()}
            className="w-full h-11 rounded-2xl bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            登出並返回獨立示範城市
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#FAF9F6] dark:bg-[#1B2436] text-[#2B2D2F] dark:text-[#F3F5F8] select-none">
      {/* Persistent 3D Isometric City Layer */}
      <div className="absolute inset-0 z-0">
        <CityCanvas3D
          projects={store.projects}
          stages={store.stages}
          todos={store.todos}
          nonProjectTasks={store.nonProjectTasks}
          isNight={clock.isNight}
          completedWorkCount={completedWorkCount}
          statusFilter={statusFilter}
          layoutMode={layoutMode}
          deleteMode={deleteMode}
          selectedProjectId={selectedProjectId}
          selectedTaskId={selectedTaskId}
          onEnterLayoutMode={() => {
            setDeleteMode(false);
            setLayoutMode(true);
          }}
          onSelectProject={handleSelectProjectOnCanvas}
          onSelectTask={(taskId) => {
            if (layoutMode || deleteMode) return;
            setSelectedProjectId(null);
            setSelectedTaskId(taskId);
          }}
          onRequestDeleteProject={(projectId) => {
            setDeleteTargetProjectId(projectId);
          }}
          onCommitProjectMove={handleCommitProjectMove}
          onCommitTaskMove={handleCommitTaskMove}
          onInvalidDrop={(msg) => store.showToast(msg)}
        />
      </div>

      {/* Subviews Overlay (Projects / Timeline / My Work) */}
      {activeView === 'projects' && (
        <div
          className={`absolute inset-0 z-20 select-text transition-[padding] duration-200 ${
            navCollapsed ? 'md:pl-6' : 'md:pl-36'
          }`}
        >
          <ProjectsView
            projects={store.projects}
            stages={store.stages}
            todos={store.todos}
            onSelectProject={(projectId) => openProjectDetail(projectId, null)}
            onOpenNewProject={() => setShowNewProjectModal(true)}
            onRequestDeleteProject={(projectId) => setDeleteTargetProjectId(projectId)}
          />
        </div>
      )}

      {activeView === 'timeline' && (
        <div
          className={`absolute inset-0 z-20 select-text transition-[padding] duration-200 ${
            navCollapsed ? 'md:pl-6' : 'md:pl-36'
          }`}
        >
          <TimelineView
            projects={store.projects}
            stages={store.stages}
            todos={store.todos}
            todayIso={clock.todayIso}
            onSelectProjectStage={(projectId, stageId) => openProjectDetail(projectId, stageId)}
          />
        </div>
      )}

      {activeView === 'my-work' && (
        <div
          className={`absolute inset-0 z-20 select-text transition-[padding] duration-200 ${
            navCollapsed ? 'md:pl-6' : 'md:pl-36'
          }`}
        >
          <MyWorkView
            projects={store.projects}
            stages={store.stages}
            todos={store.todos}
            nonProjectTasks={store.nonProjectTasks}
            annualReviews={store.annualReviews}
            todayIso={clock.todayIso}
            onOpenNewNonProject={() => setShowNewNonProjectModal(true)}
            onToggleNonProject={store.toggleNonProjectTask}
            onSetNonProjectHours={store.setNonProjectHours}
            onDeleteNonProject={store.deleteNonProjectTask}
            onSetTodoHours={store.setTodoHours}
            onSelectProjectStage={(projectId, stageId) => openProjectDetail(projectId, stageId)}
            onSaveAnnualReview={store.saveAnnualReview}
            onAddAnnualSkill={store.addAnnualSkill}
            onUpdateAnnualSkill={store.updateAnnualSkill}
            onDeleteAnnualSkill={store.deleteAnnualSkill}
          />
        </div>
      )}

      {/* Top HUD Bar (Clean, Minimal, Unboxed Metadata) */}
      <header className="pointer-events-none fixed top-0 inset-x-0 z-30 flex items-start justify-between px-4 md:px-6 pt-3.5 md:pt-4">
        {/* Top-Left Brand + Automatic Taiwan Clock */}
        <div className="pointer-events-auto flex flex-col">
          <button
            type="button"
            onClick={() => {
              setActiveView('city');
              setShowFilterMenu(false);
            }}
            className="text-left group"
          >
            <span className="text-lg md:text-xl font-extrabold tracking-tight group-hover:text-[#5CA6A8] transition-colors">
              築日 <span className="font-semibold text-sm md:text-base opacity-80">Project City</span>
            </span>
          </button>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
            <span>
              {clock.timeLabel} {clock.periodLabel}
            </span>
            {clock.isNight && (
              <span className="inline-flex items-center gap-0.5 text-[#F2D188]">
                · <Star className="w-3 h-3 fill-[#F2D188] text-[#F2D188]" /> {completedWorkCount}
              </span>
            )}
            {store.authMode === 'demo' && (
              <span className="font-sans text-[#6E7278] dark:text-[#A2AFC2]">· 示範城市</span>
            )}
          </div>
        </div>

        {/* Top-Right Status Filter (City View) + Account Avatar */}
        <div className="pointer-events-auto flex items-center gap-2">
          {activeView === 'city' && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowFilterMenu((v) => !v)}
                className="h-10 px-3.5 rounded-2xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/14 shadow-sm text-xs font-bold inline-flex items-center gap-1.5 hover:border-[#5CA6A8] transition-colors whitespace-nowrap"
              >
                {FILTER_LABELS[statusFilter]}
                <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </button>

              {showFilterMenu && (
                <div className="absolute right-0 mt-1.5 w-36 rounded-2xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/14 shadow-xl py-1 z-40">
                  {(Object.keys(FILTER_LABELS) as CityStatusFilter[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setStatusFilter(key);
                        setShowFilterMenu(false);
                      }}
                      className={`w-full text-left px-3.5 py-2 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/8 ${
                        statusFilter === key ? 'text-[#5CA6A8]' : ''
                      }`}
                    >
                      {FILTER_LABELS[key]}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowAccountModal(true)}
            className="h-10 min-w-[40px] px-2.5 rounded-2xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/14 shadow-sm inline-flex items-center justify-center gap-2 hover:border-[#5CA6A8] transition-colors"
            aria-label="帳號與同步設定"
          >
            {store.user?.photoURL ? (
              <img
                src={store.user.photoURL}
                alt="帳號頭像"
                referrerPolicy="no-referrer"
                className="w-6 h-6 rounded-full object-cover"
              />
            ) : (
              <UserIcon className="w-4 h-4 text-[#3A3B3C] dark:text-[#E5EAF2]" />
            )}
            <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap max-w-[110px] truncate">
              {store.authMode === 'owner' ? getUserAccountLabel(store.user) || '已同步' : '登入'}
            </span>
          </button>
        </div>
      </header>

      {/* Active Mode Banner (Layout Mode / Delete Mode) */}
      {activeView === 'city' && layoutMode && (
        <div className="fixed top-[68px] left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 rounded-2xl bg-[#3A3B3C] dark:bg-[#2A3549] text-white px-4 py-2 shadow-lg border border-white/12 max-w-[92vw]">
          <span className="text-xs font-semibold truncate">
            布置模式 · 拖曳對齊方格，建築間隔 1–2 格自動生成街道
          </span>
          <button
            type="button"
            onClick={() => {
              setLayoutMode(false);
              setSelectedProjectId(null);
            }}
            className="shrink-0 px-3 py-1 rounded-xl bg-[#5CA6A8] text-white text-xs font-bold whitespace-nowrap"
          >
            完成布置
          </button>
        </div>
      )}

      {activeView === 'city' && deleteMode && (
        <div className="fixed top-[68px] left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 rounded-2xl bg-[#D1644B] text-white px-4 py-2 shadow-lg max-w-[92vw]">
          <span className="text-xs font-semibold truncate">
            刪除模式 · 點選欲刪除的建築（需二次確認）
          </span>
          <button
            type="button"
            onClick={() => setDeleteMode(false)}
            className="shrink-0 px-3 py-1 rounded-xl bg-white/20 hover:bg-white/30 text-white text-xs font-bold whitespace-nowrap"
          >
            取消
          </button>
        </div>
      )}

      {/* Desktop Left Floating Navigation Rail (Collapsible / Hideable) */}
      {navCollapsed ? (
        <button
          type="button"
          onClick={toggleNavCollapsed}
          aria-label="展開左側導覽頁籤"
          title="展開左側導覽頁籤"
          className="hidden md:flex fixed left-0 top-1/2 -translate-y-1/2 z-30 h-12 w-8 items-center justify-center rounded-r-2xl bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#E7EDF6] border border-l-0 border-black/12 dark:border-white/15 shadow-md hover:w-10 hover:text-[#5CA6A8] transition-all"
        >
          <PanelLeftOpen className="w-4 h-4 shrink-0" />
        </button>
      ) : (
        <nav
          aria-label="主導覽列"
          className="hidden md:flex fixed left-4 top-1/2 -translate-y-1/2 z-30 flex-col gap-2"
        >
          {(
            [
              ['city', '城市', MapIcon],
              ['projects', '專案', Building2],
              ['timeline', '時程', CalendarRange],
              ['my-work', '我的工作', CheckSquare],
            ] as [AppView, string, React.FC<{ className?: string }>][]
          ).map(([viewId, label, Icon]) => {
            const active = activeView === viewId;
            return (
              <button
                key={viewId}
                type="button"
                onClick={() => {
                  setActiveView(viewId);
                  if (viewId !== 'city') {
                    setLayoutMode(false);
                    setDeleteMode(false);
                  }
                }}
                className={`h-11 px-4 rounded-2xl border shadow-sm inline-flex items-center gap-2.5 text-sm font-bold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white border-transparent'
                    : 'bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#E7EDF6] border-black/10 dark:border-white/14 hover:border-[#5CA6A8]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </button>
            );
          })}

          <button
            type="button"
            onClick={toggleNavCollapsed}
            aria-label="收合左側導覽頁籤"
            title="收合左側導覽頁籤"
            className="mt-1 h-9 px-3 rounded-xl border border-black/10 dark:border-white/12 bg-white/90 dark:bg-[#232E42]/90 text-[#6E7278] dark:text-[#A2AFC2] hover:text-[#2B2D2F] dark:hover:text-white hover:border-[#5CA6A8] inline-flex items-center justify-center gap-1.5 text-xs font-semibold shadow-sm transition-colors whitespace-nowrap"
          >
            <PanelLeftClose className="w-3.5 h-3.5 shrink-0" />
            收合頁籤
          </button>
        </nav>
      )}

      {/* City Bottom-Center 4-Button Dock (Add Project, Add Non-Project Tree, Layout Mode, Delete Project) */}
      {activeView === 'city' && (
        <div className="fixed left-1/2 -translate-x-1/2 bottom-[72px] md:bottom-5 z-30 flex items-center gap-2 rounded-2xl bg-[#3A3B3C] dark:bg-[#2A3549] p-1.5 shadow-xl border border-white/12">
          <button
            type="button"
            onClick={() => {
              setLayoutMode(false);
              setDeleteMode(false);
              setShowNewProjectModal(true);
            }}
            className="min-w-[44px] h-11 px-3 rounded-xl text-white hover:bg-white/12 inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-colors whitespace-nowrap"
            title="新增專案"
            aria-label="新增專案"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span className="hidden sm:inline">新增專案</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setLayoutMode(false);
              setDeleteMode(false);
              setShowNewNonProjectModal(true);
            }}
            className="min-w-[44px] h-11 px-3 rounded-xl text-white hover:bg-white/12 inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-colors whitespace-nowrap"
            title="新增非專案工作（種下小樹苗）"
            aria-label="新增非專案工作"
          >
            <Trees className="w-4 h-4 text-[#A7C496]" />
            <span className="hidden sm:inline">非專案</span>
          </button>

          <button
            type="button"
            onClick={handleToggleLayoutMode}
            className={`min-w-[44px] h-11 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
              layoutMode
                ? 'bg-[#5CA6A8] text-white'
                : 'text-white hover:bg-white/12'
            }`}
            title="布置模式（顯示方格並拖曳旋轉）"
            aria-label="切換布置模式"
          >
            <Grid3X3 className="w-4 h-4" />
            <span className="hidden sm:inline">布置模式</span>
          </button>

          <button
            type="button"
            onClick={handleToggleDeleteMode}
            className={`min-w-[44px] h-11 px-3 rounded-xl inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
              deleteMode
                ? 'bg-[#D1644B] text-white'
                : 'text-white hover:bg-white/12'
            }`}
            title="刪除專案"
            aria-label="切換刪除專案模式"
          >
            <Trash2 className="w-4 h-4" />
            <span className="hidden sm:inline">刪除</span>
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Slim 56px, <= 10% viewport height) */}
      <nav
        aria-label="行動版主導覽"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-white dark:bg-[#232E42] border-t border-black/10 dark:border-white/12 grid grid-cols-4"
      >
        {(
          [
            ['city', '城市', MapIcon],
            ['projects', '專案', Building2],
            ['timeline', '時程', CalendarRange],
            ['my-work', '我的工作', CheckSquare],
          ] as [AppView, string, React.FC<{ className?: string }>][]
        ).map(([viewId, label, Icon]) => {
          const active = activeView === viewId;
          return (
            <button
              key={viewId}
              type="button"
              onClick={() => {
                setActiveView(viewId);
                if (viewId !== 'city') {
                  setLayoutMode(false);
                  setDeleteMode(false);
                }
              }}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition-colors ${
                active
                  ? 'text-[#5CA6A8]'
                  : 'text-[#6E7278] dark:text-[#A2AFC2]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="whitespace-nowrap">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom-Right Cat Assistant (Active while site is open) */}
      <CatAssistant reminders={catReminders} onSelectReminder={handleSelectReminder} />

      {/* Building Detail Slide-Over (Desktop) / Full-Screen Page (Mobile) */}
      {selectedProject && !layoutMode && (
        <BuildingDetailPanel
          project={selectedProject}
          stages={selectedProjectStages}
          todos={selectedProjectTodos}
          availableSkills={activeYearSkills}
          initialStageId={selectedInitialStageId}
          onClose={() => {
            setSelectedProjectId(null);
            setSelectedInitialStageId(null);
          }}
          onUpdateProjectMeta={store.updateProjectMeta}
          onDeleteProject={(projectId) => setDeleteTargetProjectId(projectId)}
          onCreateStage={store.createStage}
          onUpdateStage={store.updateStage}
          onReorderStages={store.reorderStages}
          onDeleteStage={store.deleteStage}
          onCreateTodo={store.createTodo}
          onToggleTodo={store.toggleTodo}
          onSetTodoHours={store.setTodoHours}
          onToggleTodoStar={store.toggleTodoStar}
          onUpdateTodoDetails={store.updateTodoDetails}
          onDeleteTodo={store.deleteTodo}
        />
      )}

      {/* Non-Project Tree / Sapling Inspector Modal */}
      {selectedTask && (
        <TreeInspectorModal
          task={selectedTask}
          onClose={() => setSelectedTaskId(null)}
          onToggleComplete={store.toggleNonProjectTask}
          onSetHours={store.setNonProjectHours}
          onDelete={store.deleteNonProjectTask}
        />
      )}

      {/* Modals */}
      {showNewProjectModal && (
        <NewProjectModal
          onClose={() => setShowNewProjectModal(false)}
          onSubmit={async (input) => {
            await store.createProject(input);
          }}
        />
      )}

      {showNewNonProjectModal && (
        <NewNonProjectModal
          availableSkills={activeYearSkills}
          existingCategories={store.nonProjectTasks.map((t) => t.category)}
          onClose={() => setShowNewNonProjectModal(false)}
          onSubmit={async (input) => {
            await store.createNonProjectTask(input);
          }}
        />
      )}

      {deleteTargetProject && (
        <DeleteConfirmModal
          project={deleteTargetProject}
          onCancel={() => setDeleteTargetProjectId(null)}
          onConfirm={async () => {
            await store.deleteProject(deleteTargetProject.id);
            if (selectedProjectId === deleteTargetProject.id) {
              setSelectedProjectId(null);
            }
            setDeleteMode(false);
          }}
        />
      )}

      {showAccountModal && (
        <AccountModal
          authMode={store.authMode}
          user={store.user}
          onClose={() => setShowAccountModal(false)}
          onSignInGoogle={store.signInWithGoogle}
          onSignInAccount={store.signInWithAccount}
          onRegisterAccount={store.registerWithAccount}
          onFetchPasswordHint={store.fetchPasswordHint}
          onSavePasswordHint={store.savePasswordHint}
          onSignOut={store.signOutUser}
        />
      )}

      {/* Quiet Toast Feedback (including Skill XP Gain Notifications) */}
      {(store.toastMessage || store.syncError) && (
        <div
          role="status"
          className="pointer-events-none fixed left-1/2 -translate-x-1/2 bottom-[136px] md:bottom-[80px] z-50 px-4 py-2.5 rounded-2xl bg-[#3A3B3C] dark:bg-[#232E42] text-white text-xs font-semibold shadow-xl border border-white/12 max-w-[92vw] sm:max-w-lg text-center leading-snug"
        >
          {store.syncError ? `同步提醒：${store.syncError}` : store.toastMessage}
        </div>
      )}
    </div>
  );
}
