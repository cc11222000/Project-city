import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, ChevronDown, Clock, Eye, EyeOff, Plus, Search, Trash2 } from 'lucide-react';
import {
  BUILDING_SPEC_MAP,
  BUILDING_STATUS_LABELS,
  CityStatusFilter,
  Project,
  ProjectStage,
  ProjectTodo,
} from '../types/projectCity';
import {
  formatHours,
  getEffectiveBuildingStatus,
  matchesCityFilter,
  sumProjectHours,
} from '../domain/cityRules';
import { BuildingPreviewSvg } from './BuildingPreviewSvg';

interface ProjectsViewProps {
  projects: Project[];
  stages: ProjectStage[];
  todos: ProjectTodo[];
  onSelectProject: (projectId: string) => void;
  onOpenNewProject: () => void;
  onRequestDeleteProject: (projectId: string) => void;
}

const FILTER_OPTIONS: { id: CityStatusFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'active', label: '進行中' },
  { id: 'ready', label: '準備開工' },
  { id: 'completed', label: '已完工' },
];

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  stages,
  todos,
  onSelectProject,
  onOpenNewProject,
  onRequestDeleteProject,
}) => {
  const [filter, setFilter] = useState<CityStatusFilter>('all');
  const [query, setQuery] = useState('');
  const [hiddenProjectIds, setHiddenProjectIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('project_city_hidden_projects_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });
  const [showHiddenProjects, setShowHiddenProjects] = useState(false);
  const [visibilityMenuOpen, setVisibilityMenuOpen] = useState(false);
  const visibilityMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!visibilityMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        visibilityMenuRef.current &&
        !visibilityMenuRef.current.contains(event.target as Node)
      ) {
        setVisibilityMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setVisibilityMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [visibilityMenuOpen]);

  const updateHiddenProjectIds = (updater: (prev: string[]) => string[]) => {
    setHiddenProjectIds((prev) => {
      const next = Array.from(new Set(updater(prev)));
      try {
        window.localStorage.setItem('project_city_hidden_projects_v1', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleProjectHidden = (projectId: string) => {
    updateHiddenProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId],
    );
  };

  const hiddenSet = useMemo(() => new Set(hiddenProjectIds), [hiddenProjectIds]);
  const hiddenExistingCount = useMemo(
    () => projects.filter((p) => hiddenSet.has(p.id)).length,
    [hiddenSet, projects],
  );
  const visibleProjectsCount = projects.length - hiddenExistingCount;

  const enrichedProjects = useMemo(() => {
    return projects
      .map((project) => {
        const pStages = stages
          .filter((s) => s.projectId === project.id)
          .sort((a, b) => a.order - b.order);
        const pTodos = todos.filter((t) => t.projectId === project.id);
        const status = getEffectiveBuildingStatus(project, pStages, pTodos);
        const activeStages = pStages.filter((s) => s.status === 'active');
        const completedStagesCount = pStages.filter((s) => s.status === 'completed').length;
        const missingHoursCount = pTodos.filter(
          (t) => t.completed && t.assignee === '我' && t.hoursLogged === null,
        ).length;
        const totalHours = sumProjectHours(pTodos);
        const isHidden = hiddenSet.has(project.id);
        return {
          project,
          pStages,
          pTodos,
          status,
          activeStages,
          completedStagesCount,
          missingHoursCount,
          totalHours,
          isHidden,
        };
      })
      .filter((item) => {
        if (item.isHidden && !showHiddenProjects) return false;
        if (!matchesCityFilter(item.status, filter)) return false;
        if (query.trim()) {
          const q = query.trim().toLowerCase();
          return item.project.name.toLowerCase().includes(q);
        }
        return true;
      });
  }, [filter, hiddenSet, projects, query, showHiddenProjects, stages, todos]);

  const totalAllHours = useMemo(() => sumProjectHours(todos), [todos]);

  return (
    <div className="h-full overflow-y-auto bg-[#FAF9F6] dark:bg-[#1B2436] text-[#2B2D2F] dark:text-[#F3F5F8] pt-16 md:pt-20 pb-28 md:pb-12 px-4 md:px-8">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">專案總覽</h1>
            <p className="mt-1 text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
              共 {projects.length} 個專案 · 累計專案工時 {formatHours(totalAllHours)} HR
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewProject}
            className="inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-2xl bg-[#5CA6A8] text-white text-sm font-bold shadow-sm hover:opacity-95 active:scale-[0.99] transition-transform whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            新增專案
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pb-2 border-b border-black/8 dark:border-white/10">
          <div className="flex items-center gap-1 overflow-x-auto">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFilter(opt.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  filter === opt.id
                    ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white'
                    : 'text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            {projects.length > 0 && (
              <div ref={visibilityMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setVisibilityMenuOpen((v) => !v)}
                  aria-expanded={visibilityMenuOpen}
                  aria-haspopup="dialog"
                  className={`w-full sm:w-auto h-10 px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-between sm:justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    hiddenExistingCount > 0
                      ? 'bg-[#5CA6A8]/12 border-[#5CA6A8]/50 text-[#3B7C7E] dark:text-[#86D5D7]'
                      : 'bg-white dark:bg-[#232E42] border-black/10 dark:border-white/12 text-[#2B2D2F] dark:text-[#F3F5F8] hover:border-[#5CA6A8]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-mono-num">
                    <Eye className="w-3.5 h-3.5 text-[#5CA6A8] shrink-0" />
                    顯示專案 {visibleProjectsCount}/{projects.length}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#6E7278] transition-transform ${
                      visibilityMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {visibilityMenuOpen && (
                  <div
                    role="dialog"
                    aria-label="選擇顯示或隱藏專案"
                    className="absolute left-0 sm:left-auto sm:right-0 top-full mt-2 z-30 w-64 rounded-2xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/15 shadow-xl p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold">顯示／隱藏專案</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateHiddenProjectIds(() => [])}
                          className="font-semibold text-[#5CA6A8] hover:underline"
                        >
                          全顯示
                        </button>
                        <button
                          type="button"
                          onClick={() => updateHiddenProjectIds(() => projects.map((p) => p.id))}
                          className="font-semibold text-[#6E7278] dark:text-[#A2AFC2] hover:underline"
                        >
                          全隱藏
                        </button>
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5">
                      {projects.map((p) => {
                        const isVisible = !hiddenSet.has(p.id);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => toggleProjectHidden(p.id)}
                            className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs hover:bg-black/4 dark:hover:bg-white/8 transition-colors"
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                                  isVisible
                                    ? 'bg-[#5CA6A8] border-[#5CA6A8] text-white'
                                    : 'border-black/20 dark:border-white/25'
                                }`}
                              >
                                {isVisible && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                              <span
                                className={`truncate font-semibold ${
                                  isVisible
                                    ? 'text-[#2B2D2F] dark:text-[#F3F5F8]'
                                    : 'text-[#6E7278] dark:text-[#A2AFC2] line-through'
                                }`}
                              >
                                {p.name}
                              </span>
                            </span>
                            <span className="shrink-0 text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                              {isVisible ? '顯示' : '隱藏'}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {hiddenExistingCount > 0 && (
                      <div className="pt-2 border-t border-black/8 dark:border-white/10 flex items-center justify-between text-xs">
                        <span className="text-[#6E7278] dark:text-[#A2AFC2]">在列表檢視已隱藏項目</span>
                        <button
                          type="button"
                          onClick={() => setShowHiddenProjects((v) => !v)}
                          className="font-bold text-[#5CA6A8] hover:underline"
                        >
                          {showHiddenProjects ? '收起已隱藏' : '一併顯示'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="relative sm:w-56">
              <Search className="w-4 h-4 text-[#6E7278] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜尋專案名稱..."
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/12 text-sm focus:outline-none focus:border-[#5CA6A8]"
              />
            </div>
          </div>
        </div>

        {/* Project Cards Grid */}
        {enrichedProjects.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/6 dark:border-white/10 p-10 text-center space-y-3">
            <p className="text-sm text-[#6E7278] dark:text-[#A2AFC2]">
              {projects.length === 0
                ? '城市裡還沒有專案建築，點擊右上角建立第一個專案吧'
                : hiddenExistingCount > 0 && visibleProjectsCount === 0
                  ? '目前所有專案都已隱藏'
                  : '目前篩選條件下沒有符合的專案'}
            </p>
            {hiddenExistingCount > 0 && (
              <button
                type="button"
                onClick={() => updateHiddenProjectIds(() => [])}
                className="px-4 py-2 rounded-xl bg-[#5CA6A8] text-white text-xs font-bold hover:opacity-95"
              >
                顯示全部專案（{hiddenExistingCount} 個已隱藏）
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {enrichedProjects.map(
              ({
                project,
                pStages,
                status,
                activeStages,
                completedStagesCount,
                missingHoursCount,
                totalHours,
                isHidden,
              }) => {
                const spec = BUILDING_SPEC_MAP[project.modelType];
                const progressPct =
                  pStages.length > 0
                    ? Math.round((completedStagesCount / pStages.length) * 100)
                    : 0;
                const activeStageLabel =
                  activeStages.length === 0
                    ? status === 'completed'
                      ? '已完工交付'
                      : '尚未啟動階段'
                    : activeStages.length === 1
                      ? activeStages[0].name
                      : `${activeStages[0].name}（+${activeStages.length - 1} 並行）`;

                return (
                  <div
                    key={project.id}
                    className={`group relative rounded-3xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-4 shadow-sm hover:border-[#5CA6A8]/60 transition-all flex flex-col ${
                      isHidden ? 'opacity-65' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectProject(project.id)}
                      className="flex-1 text-left flex flex-col"
                    >
                      <div className="flex items-start gap-3.5">
                        <div className="shrink-0 rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] p-1.5">
                          <BuildingPreviewSvg
                            modelType={project.modelType}
                            status={status}
                            size={68}
                          />
                        </div>
                        <div className="min-w-0 flex-1 pt-0.5 pr-14">
                          <div className="flex items-center gap-1.5 text-xs">
                            <span
                              className={`font-bold ${
                                status === 'completed'
                                  ? 'text-[#5CA6A8]'
                                  : status === 'ready'
                                    ? 'text-[#6E7278] dark:text-[#A2AFC2]'
                                    : 'text-[#E69C6C]'
                              }`}
                            >
                              {BUILDING_STATUS_LABELS[status]}
                            </span>
                            {isHidden && (
                              <span className="text-[#E69C6C] font-semibold">· 已隱藏</span>
                            )}
                            {project.manualStatusOverride !== 'auto' && (
                              <span className="text-[#6E7278] dark:text-[#A2AFC2]">· 手動</span>
                            )}
                            <span className="text-[#6E7278] dark:text-[#A2AFC2] truncate">
                              · {spec?.footprintLabel}
                            </span>
                          </div>
                          <h2 className="mt-1 text-base font-bold leading-snug line-clamp-2 group-hover:text-[#5CA6A8] transition-colors">
                            {project.name}
                          </h2>
                          <p className="mt-1 text-xs text-[#6E7278] dark:text-[#A2AFC2] truncate">
                            目前階段：{activeStageLabel}
                          </p>
                        </div>
                      </div>

                      {/* Stage Progress Bar */}
                      <div className="mt-4 space-y-1.5">
                        <div className="flex items-center justify-between text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
                          <span>
                            階段進度 {completedStagesCount}/{pStages.length}
                          </span>
                          <span>{progressPct}%</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#5CA6A8] transition-all"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Footer Metadata */}
                      <div className="mt-3.5 pt-3 border-t border-black/6 dark:border-white/8 flex items-center justify-between text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          {project.plannedCompletionDate || '未定完工日'}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#2B2D2F] dark:text-[#F3F5F8]">
                          <Clock className="w-3.5 h-3.5 text-[#5CA6A8]" />
                          {formatHours(totalHours)}h
                        </span>
                      </div>
                      {missingHoursCount > 0 && (
                        <p className="mt-1.5 text-xs font-semibold text-[#E69C6C]">
                          {missingHoursCount} 筆已完成待辦工時待補
                        </p>
                      )}
                    </button>

                    <div className="absolute top-3 right-3 flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleProjectHidden(project.id);
                        }}
                        className={`p-2 rounded-xl transition-colors ${
                          isHidden
                            ? 'text-[#5CA6A8] hover:bg-[#5CA6A8]/12'
                            : 'text-[#6E7278]/70 hover:text-[#2B2D2F] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
                        }`}
                        aria-label={isHidden ? `顯示專案 ${project.name}` : `隱藏專案 ${project.name}`}
                        title={isHidden ? '恢復顯示此專案' : '隱藏此專案'}
                      >
                        {isHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRequestDeleteProject(project.id);
                        }}
                        className="p-2 rounded-xl text-[#6E7278]/70 hover:text-[#D1644B] hover:bg-[#D1644B]/10 transition-colors"
                        aria-label={`刪除專案 ${project.name}`}
                        title="刪除專案"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              },
            )}
          </div>
        )}
      </div>
    </div>
  );
};
