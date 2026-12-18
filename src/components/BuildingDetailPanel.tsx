import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronLeft,
  Clock,
  FileText,
  Flag,
  MoreHorizontal,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  AnnualSkill,
  BUILDING_CATALOG,
  BUILDING_STATUS_LABELS,
  BuildingModelType,
  BuildingStatus,
  ChecklistItem,
  ManualStatusOverride,
  Project,
  ProjectStage,
  ProjectTodo,
  StageRole,
  StageStatus,
} from '../types/projectCity';
import {
  computeProjectAutoStatus,
  formatHours,
  generateSafeId,
  getEffectiveBuildingStatus,
  sumProjectHours,
} from '../domain/cityRules';
import { BuildingPreviewSvg } from './BuildingPreviewSvg';

interface BuildingDetailPanelProps {
  project: Project;
  stages: ProjectStage[];
  todos: ProjectTodo[];
  availableSkills?: AnnualSkill[];
  initialStageId?: string | null;
  onClose: () => void;
  onUpdateProjectMeta: (
    projectId: string,
    patch: Partial<{
      name: string;
      modelType: BuildingModelType;
      plannedCompletionDate: string;
      manualStatusOverride: ManualStatusOverride;
      completionBoundaryStageId: string;
    }>,
  ) => Promise<void>;
  onDeleteProject: (projectId: string) => void;
  onCreateStage: (input: {
    projectId: string;
    name: string;
    role: StageRole;
    startDate: string;
    endDate: string;
    status: StageStatus;
  }) => Promise<string>;
  onUpdateStage: (
    stageId: string,
    patch: Partial<{
      name: string;
      order: number;
      role: StageRole;
      startDate: string;
      endDate: string;
      status: StageStatus;
    }>,
  ) => Promise<void>;
  onReorderStages: (projectId: string, orderedIds: string[]) => Promise<void>;
  onDeleteStage: (stageId: string) => Promise<void>;
  onCreateTodo: (input: {
    projectId: string;
    stageId: string;
    title: string;
    assignee: string;
    deliverable: string;
    dueDate: string;
    checklist: ChecklistItem[];
    skillIds?: string[];
  }) => Promise<string>;
  onToggleTodo: (todoId: string, completed: boolean) => Promise<void>;
  onSetTodoHours: (todoId: string, hours: number | null) => Promise<void>;
  onToggleTodoStar: (todoId: string, starred: boolean) => Promise<void>;
  onUpdateTodoDetails: (
    todoId: string,
    patch: Partial<{
      title: string;
      assignee: string;
      deliverable: string;
      dueDate: string;
      checklist: ChecklistItem[];
      skillIds: string[];
    }>,
  ) => Promise<void>;
  onDeleteTodo: (todoId: string) => Promise<void>;
}

const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  pending: '未開始',
  active: '進行中',
  completed: '已完成',
};

export const BuildingDetailPanel: React.FC<BuildingDetailPanelProps> = ({
  project,
  stages,
  todos,
  availableSkills = [],
  initialStageId,
  onClose,
  onUpdateProjectMeta,
  onDeleteProject,
  onCreateStage,
  onUpdateStage,
  onReorderStages,
  onDeleteStage,
  onCreateTodo,
  onToggleTodo,
  onSetTodoHours,
  onToggleTodoStar,
  onUpdateTodoDetails,
  onDeleteTodo,
}) => {
  const sortedStages = useMemo(
    () => [...stages].sort((a, b) => a.order - b.order),
    [stages],
  );

  const activeStages = useMemo(
    () => sortedStages.filter((s) => s.status === 'active'),
    [sortedStages],
  );

  // Pick default stage: initialStageId -> most recently active -> first pending -> last stage
  const defaultStageId = useMemo(() => {
    if (initialStageId && sortedStages.some((s) => s.id === initialStageId)) {
      return initialStageId;
    }
    if (activeStages.length > 0) {
      return activeStages[activeStages.length - 1].id;
    }
    const firstPending = sortedStages.find((s) => s.status === 'pending');
    return firstPending?.id ?? sortedStages[sortedStages.length - 1]?.id ?? '';
  }, [activeStages, initialStageId, sortedStages]);

  const [selectedStageId, setSelectedStageId] = useState<string>(defaultStageId);
  useEffect(() => {
    if (!sortedStages.some((s) => s.id === selectedStageId)) {
      setSelectedStageId(defaultStageId);
    }
  }, [defaultStageId, selectedStageId, sortedStages]);

  useEffect(() => {
    if (initialStageId && sortedStages.some((s) => s.id === initialStageId)) {
      setSelectedStageId(initialStageId);
    }
  }, [initialStageId, sortedStages]);

  const [showAppearanceModal, setShowAppearanceModal] = useState(false);
  const [showStageManager, setShowStageManager] = useState(false);
  const [showProjectMenu, setShowProjectMenu] = useState(false);
  const [editingProjectInfo, setEditingProjectInfo] = useState(false);
  const [editProjectName, setEditProjectName] = useState(project.name);
  const [editPlannedDate, setEditPlannedDate] = useState(project.plannedCompletionDate);

  // Inline quick work-hour entry state
  const [quickHourTodoId, setQuickHourTodoId] = useState<string | null>(null);
  const [hourDraft, setHourDraft] = useState<string>('1.5');

  // Expanded todo detail / checklist drawer
  const [expandedTodoId, setExpandedTodoId] = useState<string | null>(null);
  const [newCheckItemText, setNewCheckItemText] = useState('');

  // Add new todo inline form
  const [showAddTodo, setShowAddTodo] = useState(false);
  const [newTodoTitle, setNewTodoTitle] = useState('');
  const [newTodoAssignee, setNewTodoAssignee] = useState('我');
  const [newTodoDeliverable, setNewTodoDeliverable] = useState('');
  const [newTodoDueDate, setNewTodoDueDate] = useState('');
  const [newTodoSkillIds, setNewTodoSkillIds] = useState<string[]>([]);

  // Add custom stage inside Stage Manager
  const [newStageName, setNewStageName] = useState('');
  const [newStageRole, setNewStageRole] = useState<StageRole>('custom');
  const [newStageStart, setNewStageStart] = useState('');
  const [newStageEnd, setNewStageEnd] = useState('');

  const autoStatus = useMemo(
    () => computeProjectAutoStatus(project, sortedStages, todos),
    [project, sortedStages, todos],
  );
  const effectiveStatus = useMemo(
    () => getEffectiveBuildingStatus(project, sortedStages, todos),
    [project, sortedStages, todos],
  );
  const totalHours = useMemo(() => sumProjectHours(todos), [todos]);

  const currentStage = sortedStages.find((s) => s.id === selectedStageId) ?? sortedStages[0];

  const currentStageTodos = useMemo(() => {
    if (!currentStage) return [];
    return todos
      .filter((t) => t.stageId === currentStage.id)
      .sort((a, b) => {
        if (a.starred !== b.starred) return a.starred ? -1 : 1;
        if (a.completed !== b.completed) return a.completed ? 1 : -1;
        return a.title.localeCompare(b.title, 'zh-Hant');
      });
  }, [currentStage, todos]);

  const otherActiveCount = activeStages.filter((s) => s.id !== currentStage?.id).length;

  const handleToggleTodoRow = async (todo: ProjectTodo) => {
    const nextCompleted = !todo.completed;
    await onToggleTodo(todo.id, nextCompleted);
    if (nextCompleted) {
      // Open inline quick work-hour bar, prefilling existing hours if previously recorded!
      setQuickHourTodoId(todo.id);
      setHourDraft(todo.hoursLogged !== null ? String(todo.hoursLogged) : '1.0');
    } else if (quickHourTodoId === todo.id) {
      setQuickHourTodoId(null);
    }
  };

  const handleSaveQuickHours = async (todoId: string) => {
    const parsed = Number(hourDraft);
    if (Number.isNaN(parsed) || parsed < 0) return;
    await onSetTodoHours(todoId, parsed);
    setQuickHourTodoId(null);
  };

  const handleCreateTodoSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentStage || !newTodoTitle.trim()) return;
    await onCreateTodo({
      projectId: project.id,
      stageId: currentStage.id,
      title: newTodoTitle.trim(),
      assignee: newTodoAssignee.trim() || '我',
      deliverable: newTodoDeliverable.trim(),
      dueDate: newTodoDueDate,
      checklist: [],
      ...(newTodoSkillIds.length > 0 ? { skillIds: newTodoSkillIds } : {}),
    });
    setNewTodoTitle('');
    setNewTodoAssignee('我');
    setNewTodoDeliverable('');
    setNewTodoDueDate('');
    setNewTodoSkillIds([]);
    setShowAddTodo(false);
  };

  const handleAddCustomStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStageName.trim()) return;
    const newId = await onCreateStage({
      projectId: project.id,
      name: newStageName.trim(),
      role: newStageRole,
      startDate: newStageStart,
      endDate: newStageEnd,
      status: 'pending',
    });
    setNewStageName('');
    setNewStageStart('');
    setNewStageEnd('');
    setSelectedStageId(newId);
  };

  const handleMoveStageOrder = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= sortedStages.length) return;
    const ids = sortedStages.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(targetIdx, 0, moved);
    await onReorderStages(project.id, ids);
  };

  const handleSaveProjectInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateProjectMeta(project.id, {
      name: editProjectName.trim() || project.name,
      plannedCompletionDate: editPlannedDate,
    });
    setEditingProjectInfo(false);
  };

  const handleAddChecklistItem = async (todo: ProjectTodo) => {
    if (!newCheckItemText.trim()) return;
    const nextList: ChecklistItem[] = [
      ...todo.checklist,
      { id: generateSafeId('chk'), text: newCheckItemText.trim(), done: false },
    ];
    await onUpdateTodoDetails(todo.id, { checklist: nextList });
    setNewCheckItemText('');
  };

  const handleToggleChecklistItem = async (todo: ProjectTodo, itemId: string) => {
    const nextList = todo.checklist.map((c) =>
      c.id === itemId ? { ...c, done: !c.done } : c,
    );
    await onUpdateTodoDetails(todo.id, { checklist: nextList });
  };

  const handleRemoveChecklistItem = async (todo: ProjectTodo, itemId: string) => {
    const nextList = todo.checklist.filter((c) => c.id !== itemId);
    await onUpdateTodoDetails(todo.id, { checklist: nextList });
  };

  return (
    <aside
      className="fixed inset-0 md:inset-y-0 md:left-auto md:right-0 md:w-[460px] z-40 flex flex-col bg-[#F7F6F2] dark:bg-[#1B2436] text-[#2B2D2F] dark:text-[#F3F5F8] md:border-l md:border-black/10 md:dark:border-white/10 shadow-2xl"
      aria-label="專案建築詳情"
    >
      {/* Top Bar: "< 返回城市" + "⋯" */}
      <div className="shrink-0 flex items-center justify-between px-4 h-14 border-b border-black/8 dark:border-white/10 bg-[#F7F6F2] dark:bg-[#1B2436]">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 min-h-[44px] pr-3 text-base font-bold hover:opacity-75 transition-opacity whitespace-nowrap"
        >
          <ChevronLeft className="w-5 h-5" />
          返回城市
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowProjectMenu((v) => !v)}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
            aria-label="專案更多選項"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>

          {showProjectMenu && (
            <div className="absolute right-0 mt-1 w-48 rounded-2xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/12 shadow-xl py-1.5 z-50">
              <button
                type="button"
                onClick={() => {
                  setEditProjectName(project.name);
                  setEditPlannedDate(project.plannedCompletionDate);
                  setEditingProjectInfo(true);
                  setShowProjectMenu(false);
                }}
                className="w-full text-left px-4 py-2.5 text-sm hover:bg-black/5 dark:hover:bg-white/8"
              >
                編輯專案名稱與完工日
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowStageManager(true);
                  setShowProjectMenu(false);
                }}
                className="w-full text-left px-4 py-2.5 text-sm hover:bg-black/5 dark:hover:bg-white/8"
              >
                管理階段與完工分界
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowAppearanceModal(true);
                  setShowProjectMenu(false);
                }}
                className="w-full text-left px-4 py-2.5 text-sm hover:bg-black/5 dark:hover:bg-white/8"
              >
                建築外觀與狀態設定
              </button>
              <div className="my-1 border-t border-black/8 dark:border-white/10" />
              <button
                type="button"
                onClick={() => {
                  setShowProjectMenu(false);
                  onDeleteProject(project.id);
                }}
                className="w-full text-left px-4 py-2.5 text-sm text-[#D1644B] hover:bg-[#D1644B]/10"
              >
                刪除此專案
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Scrollable Card Area (faithful to user's full-screen wireframe) */}
      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-24">
        <div className="rounded-3xl bg-white dark:bg-[#232E42] p-5 shadow-sm border border-black/6 dark:border-white/10">
          {/* Project Title + Planned Completion Date */}
          {editingProjectInfo ? (
            <form onSubmit={handleSaveProjectInfo} className="space-y-3 mb-4">
              <input
                type="text"
                value={editProjectName}
                onChange={(e) => setEditProjectName(e.target.value)}
                maxLength={120}
                className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3 py-2 text-base font-bold"
                placeholder="專案名稱"
                required
              />
              <div className="flex items-center gap-2">
                <label className="text-xs text-[#6E7278] dark:text-[#A2AFC2] whitespace-nowrap">
                  預定完成時間
                </label>
                <input
                  type="date"
                  value={editPlannedDate}
                  onChange={(e) => setEditPlannedDate(e.target.value)}
                  className="flex-1 rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3 py-1.5 text-sm font-mono-num"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingProjectInfo(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-black/15 dark:border-white/15"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-[#5CA6A8] text-white"
                >
                  儲存
                </button>
              </div>
            </form>
          ) : (
            <div className="mb-1">
              <h2 className="text-xl font-bold tracking-tight">{project.name}</h2>
              {project.plannedCompletionDate && (
                <p className="mt-0.5 text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
                  預定完成 {project.plannedCompletionDate}
                </p>
              )}
            </div>
          )}

          {/* Centered Clickable 3D Miniature Preview -> Switch Appearance & Status */}
          <div className="flex flex-col items-center py-3">
            <button
              type="button"
              onClick={() => setShowAppearanceModal(true)}
              className="group relative flex flex-col items-center rounded-2xl px-6 py-2 hover:bg-[#FAF9F6] dark:hover:bg-[#1B2436]/60 transition-colors"
              title="點擊切換建築造型與狀態"
            >
              <BuildingPreviewSvg modelType={project.modelType} status={effectiveStatus} size={126} />
              <span className="mt-1 text-xs text-[#6E7278] dark:text-[#A2AFC2] group-hover:text-[#5CA6A8] transition-colors">
                點擊建築切換外觀與狀態
                {project.manualStatusOverride !== 'auto' ? '（手動）' : '（自動）'}
              </span>
            </button>
          </div>

          {/* Summary Row 1: Building Status & Current Stage Switcher */}
          <div className="mt-2 pt-3 border-t border-black/8 dark:border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#5CA6A8]">
                {BUILDING_STATUS_LABELS[effectiveStatus]}
              </span>
              <button
                type="button"
                onClick={() => setShowStageManager(true)}
                className="inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/8 text-sm font-semibold transition-colors whitespace-nowrap"
              >
                <span className="truncate max-w-[180px]">
                  {currentStage ? currentStage.name : '尚未建立階段'}
                </span>
                {otherActiveCount > 0 && (
                  <span className="text-xs font-normal text-[#6E7278] dark:text-[#A2AFC2]">
                    （+{otherActiveCount} 進行中）
                  </span>
                )}
                <ChevronDown className="w-4 h-4 shrink-0 text-[#6E7278]" />
              </button>
            </div>

            {/* Summary Row 2: Total Logged Work Hours */}
            <div className="flex items-center justify-between pt-2 border-t border-black/6 dark:border-white/8">
              <span className="text-sm text-[#6E7278] dark:text-[#A2AFC2]">目前工時</span>
              <span className="text-base font-bold font-mono-num">
                {formatHours(totalHours)} HR
              </span>
            </div>
          </div>

          {/* Stage Quick Switcher Strip (if user wants 1-tap toggle between active/nearby stages) */}
          {currentStage && (
            <div className="mt-4 pt-3 border-t border-black/8 dark:border-white/10">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold">階段清單</h3>
                  <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                    · {STAGE_STATUS_LABELS[currentStage.status]}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={currentStage.status}
                    onChange={(e) =>
                      onUpdateStage(currentStage.id, { status: e.target.value as StageStatus })
                    }
                    className="text-xs rounded-lg border border-black/12 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-2 py-1"
                    aria-label="切換當前階段狀態"
                  >
                    <option value="pending">未開始</option>
                    <option value="active">進行中</option>
                    <option value="completed">已完成</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowStageManager(true)}
                    className="text-xs font-semibold text-[#5CA6A8] hover:underline whitespace-nowrap"
                  >
                    全部 {sortedStages.length} 階段
                  </button>
                </div>
              </div>

              {/* Dark Charcoal Task Rows matching user's wireframe */}
              {currentStageTodos.length === 0 ? (
                <div className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436]/70 px-4 py-6 text-center">
                  <p className="text-sm text-[#6E7278] dark:text-[#A2AFC2]">
                    「{currentStage.name}」目前還沒有待辦細項
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowAddTodo(true)}
                    className="mt-2.5 text-xs font-semibold text-[#5CA6A8] hover:underline"
                  >
                    ＋ 新增第一筆待辦工作
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {currentStageTodos.map((todo) => {
                    const chkTotal = todo.checklist.length;
                    const chkDone = todo.checklist.filter((c) => c.done).length;
                    const isQuickOpen = quickHourTodoId === todo.id;
                    const isExpanded = expandedTodoId === todo.id;
                    const isMissingHours = todo.completed && todo.hoursLogged === null;

                    return (
                      <div key={todo.id} className="space-y-1.5">
                        <div className="rounded-2xl bg-[#3A3B3C] dark:bg-[#2A3549] text-white px-3.5 py-3 transition-colors">
                          <div className="flex items-start gap-3">
                            {/* Circular Completion Button */}
                            <button
                              type="button"
                              onClick={() => handleToggleTodoRow(todo)}
                              className={`mt-0.5 shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                                todo.completed
                                  ? 'border-[#5CA6A8] bg-[#5CA6A8] text-white'
                                  : 'border-white/55 hover:border-white'
                              }`}
                              aria-label={todo.completed ? '取消完成' : '標記完成'}
                            >
                              {todo.completed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </button>

                            {/* Middle Content */}
                            <button
                              type="button"
                              onClick={() => setExpandedTodoId(isExpanded ? null : todo.id)}
                              className="flex-1 min-w-0 text-left"
                            >
                              <p
                                className={`text-sm font-semibold leading-snug ${
                                  todo.completed ? 'line-through text-white/75' : 'text-white'
                                }`}
                              >
                                {todo.title}
                              </p>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/70 font-mono-num">
                                {chkTotal > 0 && (
                                  <span>
                                    {chkDone} / {chkTotal}
                                  </span>
                                )}
                                {todo.deliverable && (
                                  <span className="inline-flex items-center gap-0.5 text-white/70">
                                    <FileText className="w-3 h-3" />
                                  </span>
                                )}
                                {todo.assignee !== '我' && (
                                  <span className="font-sans">負責：{todo.assignee}</span>
                                )}
                                {todo.dueDate && <span>期限 {todo.dueDate.slice(5)}</span>}
                                {todo.completed && (
                                  <span
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setQuickHourTodoId(isQuickOpen ? null : todo.id);
                                      setHourDraft(
                                        todo.hoursLogged !== null ? String(todo.hoursLogged) : '1.0',
                                      );
                                    }}
                                    className={`cursor-pointer font-sans font-semibold ${
                                      isMissingHours
                                        ? 'text-[#F0A875] underline underline-offset-2'
                                        : 'text-[#8FD1D3] font-mono-num'
                                    }`}
                                  >
                                    {isMissingHours ? '工時待補' : `${todo.hoursLogged}h`}
                                  </span>
                                )}
                              </div>
                            </button>

                            {/* Star Pin Button */}
                            <button
                              type="button"
                              onClick={() => onToggleTodoStar(todo.id, !todo.starred)}
                              className="shrink-0 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10 transition-colors"
                              aria-label={todo.starred ? '取消重要置頂' : '設為重要置頂'}
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  todo.starred
                                    ? 'fill-[#E69C6C] text-[#E69C6C]'
                                    : 'text-white/55 hover:text-white'
                                }`}
                              />
                            </button>
                          </div>

                          {/* Expanded Checklist & Deliverable Details */}
                          {isExpanded && (
                            <div className="mt-3 pt-3 border-t border-white/12 space-y-3 text-xs">
                              {todo.deliverable && (
                                <p className="text-white/85 leading-relaxed">
                                  交付成果：{todo.deliverable}
                                </p>
                              )}

                              <div className="space-y-1.5">
                                <p className="text-white/60 font-semibold">檢核清單</p>
                                {todo.checklist.map((item) => (
                                  <div
                                    key={item.id}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleToggleChecklistItem(todo, item.id)}
                                      className="flex items-center gap-2 text-left flex-1 min-w-0"
                                    >
                                      <span
                                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                          item.done
                                            ? 'bg-[#5CA6A8] border-[#5CA6A8]'
                                            : 'border-white/45'
                                        }`}
                                      >
                                        {item.done && <Check className="w-3 h-3 text-white" />}
                                      </span>
                                      <span
                                        className={`truncate ${
                                          item.done ? 'line-through text-white/55' : 'text-white/90'
                                        }`}
                                      >
                                        {item.text}
                                      </span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveChecklistItem(todo, item.id)}
                                      className="text-white/45 hover:text-[#F0A875] p-1"
                                      aria-label="移除檢核項目"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ))}

                                <div className="flex gap-1.5 pt-1">
                                  <input
                                    type="text"
                                    value={newCheckItemText}
                                    onChange={(e) => setNewCheckItemText(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddChecklistItem(todo);
                                      }
                                    }}
                                    placeholder="新增檢核項目..."
                                    className="flex-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-white placeholder:text-white/45 border border-white/15 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleAddChecklistItem(todo)}
                                    className="px-2.5 py-1.5 rounded-lg bg-white/18 hover:bg-white/25 text-white font-semibold"
                                  >
                                    加入
                                  </button>
                                </div>
                              </div>

                              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQuickHourTodoId(todo.id);
                                    setHourDraft(
                                      todo.hoursLogged !== null ? String(todo.hoursLogged) : '1.0',
                                    );
                                  }}
                                  className="inline-flex items-center gap-1 text-[#8FD1D3] hover:underline"
                                >
                                  <Clock className="w-3.5 h-3.5" />
                                  {todo.hoursLogged !== null
                                    ? `修改工時（目前 ${todo.hoursLogged}h）`
                                    : '補填實際工時'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDeleteTodo(todo.id)}
                                  className="inline-flex items-center gap-1 text-[#F0A875] hover:underline"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  刪除
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Inline Warm-Cream Quick Work-Hour Bar */}
                        {isQuickOpen && (
                          <div className="rounded-2xl bg-[#F5EFE6] dark:bg-[#2B384F] px-3.5 py-3 border border-[#E69C6C]/30">
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-xs font-bold text-[#2B2D2F] dark:text-[#F3F5F8]">
                                順手填寫實際工時（{currentStage.name}）
                              </span>
                              <button
                                type="button"
                                onClick={() => setQuickHourTodoId(null)}
                                className="text-xs text-[#6E7278] dark:text-[#A2AFC2] hover:underline"
                              >
                                稍後補填
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {['0.5', '1', '2'].map((preset) => (
                                <button
                                  key={preset}
                                  type="button"
                                  onClick={() => setHourDraft(preset)}
                                  className={`px-2.5 py-1.5 rounded-lg text-xs font-mono-num font-semibold border transition-colors ${
                                    hourDraft === preset
                                      ? 'bg-[#3A3B3C] text-white border-[#3A3B3C]'
                                      : 'bg-white dark:bg-[#1B2436] border-black/12 dark:border-white/15'
                                  }`}
                                >
                                  {preset}h
                                </button>
                              ))}
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                max="9999"
                                value={hourDraft}
                                onChange={(e) => setHourDraft(e.target.value)}
                                className="w-16 rounded-lg bg-white dark:bg-[#1B2436] border border-black/15 dark:border-white/20 px-2 py-1.5 text-xs font-mono-num text-center"
                                aria-label="自訂小時數"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveQuickHours(todo.id)}
                                className="ml-auto px-3.5 py-1.5 rounded-lg bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white text-xs font-semibold hover:opacity-90 whitespace-nowrap"
                              >
                                儲存工時
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Inline Add Todo Form */}
              {showAddTodo && (
                <form
                  onSubmit={handleCreateTodoSubmit}
                  className="mt-3 rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] p-3.5 border border-black/10 dark:border-white/12 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">新增至「{currentStage.name}」</span>
                    <button
                      type="button"
                      onClick={() => setShowAddTodo(false)}
                      className="text-xs text-[#6E7278]"
                    >
                      取消
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newTodoTitle}
                    onChange={(e) => setNewTodoTitle(e.target.value)}
                    placeholder="工作名稱（例如：製作教育訓練簡報）"
                    maxLength={160}
                    required
                    className="w-full rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={newTodoDeliverable}
                    onChange={(e) => setNewTodoDeliverable(e.target.value)}
                    placeholder="要交付的內容（選填）"
                    maxLength={500}
                    className="w-full rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-2 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newTodoAssignee}
                      onChange={(e) => setNewTodoAssignee(e.target.value)}
                      placeholder="負責人（預設：我）"
                      maxLength={40}
                      className="rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-1.5 text-xs"
                    />
                    <input
                      type="date"
                      value={newTodoDueDate}
                      onChange={(e) => setNewTodoDueDate(e.target.value)}
                      className="rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-1.5 text-xs font-mono-num"
                    />
                  </div>
                  {availableSkills.length > 0 && (
                    <div className="space-y-1">
                      <span className="block text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                        對應能力（選填，未選則依關鍵字自動累積經驗值）
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {availableSkills.map((sk) => {
                          const active = newTodoSkillIds.includes(sk.id);
                          return (
                            <button
                              key={sk.id}
                              type="button"
                              onClick={() =>
                                setNewTodoSkillIds((prev) =>
                                  prev.includes(sk.id)
                                    ? prev.filter((id) => id !== sk.id)
                                    : prev.length < 3
                                      ? [...prev, sk.id]
                                      : prev,
                                )
                              }
                              className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                                active
                                  ? 'border-[#5CA6A8] bg-[#5CA6A8]/15 text-[#5CA6A8]'
                                  : 'border-black/12 dark:border-white/15 text-[#6E7278] dark:text-[#A2AFC2]'
                              }`}
                            >
                              {sk.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <button
                    type="submit"
                    className="w-full py-2 rounded-xl bg-[#5CA6A8] text-white text-sm font-semibold hover:opacity-95"
                  >
                    確認新增工作
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Full-Width Primary CTA ("+ 新增工作") */}
      <div className="shrink-0 p-4 pb-safe bg-[#F7F6F2] dark:bg-[#1B2436] border-t border-black/6 dark:border-white/10">
        <button
          type="button"
          onClick={() => setShowAddTodo(true)}
          className="w-full h-12 rounded-2xl bg-[#5CA6A8] text-white font-bold text-sm inline-flex items-center justify-center gap-1.5 shadow-sm hover:opacity-95 active:scale-[0.99] transition-transform"
        >
          <Plus className="w-4 h-4 stroke-[2.5]" />
          新增工作
        </button>
      </div>

      {/* Sub-Modal 1: Building Appearance & Manual/Auto Status Override */}
      {showAppearanceModal && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#232E42] p-5 shadow-2xl max-h-[88vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold">建築外觀與狀態設定</h3>
              <button
                type="button"
                onClick={() => setShowAppearanceModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2] mb-2">
                  外觀判定模式（手動覆寫不影響真實階段與待辦紀錄）
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ['auto', `自動判定（目前：${BUILDING_STATUS_LABELS[autoStatus]}）`],
                      ['ready', '手動：準備開工'],
                      ['started', '手動：開工'],
                      ['construction', '手動：施工中'],
                      ['completed', '手動：完工'],
                    ] as [ManualStatusOverride, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        onUpdateProjectMeta(project.id, { manualStatusOverride: val })
                      }
                      className={`px-3 py-2.5 rounded-xl text-xs font-semibold border text-left transition-colors ${
                        project.manualStatusOverride === val
                          ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white border-transparent'
                          : 'border-black/12 dark:border-white/15 hover:bg-black/5 dark:hover:bg-white/5'
                      } ${val === 'auto' ? 'col-span-2' : ''}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2] mb-2">
                  更換建築造型（6 款微縮模型）
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {BUILDING_CATALOG.map((spec) => (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() => onUpdateProjectMeta(project.id, { modelType: spec.id })}
                      className={`flex flex-col items-center p-2.5 rounded-2xl border transition-colors ${
                        project.modelType === spec.id
                          ? 'border-[#5CA6A8] bg-[#5CA6A8]/10'
                          : 'border-black/10 dark:border-white/12 hover:bg-black/4 dark:hover:bg-white/5'
                      }`}
                    >
                      <BuildingPreviewSvg modelType={spec.id} status="completed" size={68} />
                      <span className="mt-1 text-xs font-semibold">{spec.name}</span>
                      <span className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                        {spec.footprintLabel}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Modal 2: 12+ Stages Manager (Add Custom Stage, Reorder, Dates, Completion Boundary) */}
      {showStageManager && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 p-3 md:p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#232E42] p-5 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between mb-3 shrink-0">
              <div>
                <h3 className="text-base font-bold">階段管理與完工分界</h3>
                <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                  點選階段可切換檢視待辦，並可增刪、重排、設定重疊日期與指定完工分界
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowStageManager(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {sortedStages.map((stage, idx) => {
                const isBoundary = stage.id === project.completionBoundaryStageId;
                const stageTodosCount = todos.filter((t) => t.stageId === stage.id).length;
                const stageDoneCount = todos.filter(
                  (t) => t.stageId === stage.id && t.completed,
                ).length;

                return (
                  <div
                    key={stage.id}
                    className={`rounded-2xl p-3 border transition-colors ${
                      stage.id === selectedStageId
                        ? 'border-[#5CA6A8] bg-[#5CA6A8]/8'
                        : 'border-black/10 dark:border-white/12 bg-[#FAF9F6] dark:bg-[#1B2436]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedStageId(stage.id);
                          setShowStageManager(false);
                        }}
                        className="flex-1 text-left min-w-0"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono-num text-[#6E7278] dark:text-[#A2AFC2]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="text-sm font-bold truncate">{stage.name}</span>
                          {isBoundary && (
                            <span className="text-[11px] font-semibold text-[#E69C6C] whitespace-nowrap">
                              · 完工分界
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2] font-mono-num mt-0.5">
                          待辦 {stageDoneCount}/{stageTodosCount}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <select
                          value={stage.status}
                          onChange={(e) =>
                            onUpdateStage(stage.id, { status: e.target.value as StageStatus })
                          }
                          className="text-xs rounded-lg border border-black/12 dark:border-white/15 bg-white dark:bg-[#232E42] px-1.5 py-1"
                        >
                          <option value="pending">未開始</option>
                          <option value="active">進行中</option>
                          <option value="completed">已完成</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateProjectMeta(project.id, {
                              completionBoundaryStageId: stage.id,
                            })
                          }
                          title="設為完工分界點"
                          className={`p-1.5 rounded-lg transition-colors ${
                            isBoundary
                              ? 'text-[#E69C6C] bg-[#E69C6C]/15'
                              : 'text-[#6E7278] hover:bg-black/5 dark:hover:bg-white/10'
                          }`}
                        >
                          <Flag className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveStageOrder(idx, -1)}
                          className="p-1.5 rounded-lg text-[#6E7278] disabled:opacity-30 hover:bg-black/5"
                          aria-label="上移階段"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === sortedStages.length - 1}
                          onClick={() => handleMoveStageOrder(idx, 1)}
                          className="p-1.5 rounded-lg text-[#6E7278] disabled:opacity-30 hover:bg-black/5"
                          aria-label="下移階段"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteStage(stage.id)}
                          className="p-1.5 rounded-lg text-[#6E7278] hover:text-[#D1644B]"
                          aria-label="刪除階段"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Overlapping Date Range Inputs */}
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <input
                        type="date"
                        value={stage.startDate}
                        onChange={(e) => onUpdateStage(stage.id, { startDate: e.target.value })}
                        className="rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#232E42] px-2 py-1 text-xs font-mono-num"
                        aria-label={`${stage.name} 開始日期`}
                      />
                      <input
                        type="date"
                        value={stage.endDate}
                        onChange={(e) => onUpdateStage(stage.id, { endDate: e.target.value })}
                        className="rounded-lg border border-black/10 dark:border-white/12 bg-white dark:bg-[#232E42] px-2 py-1 text-xs font-mono-num"
                        aria-label={`${stage.name} 結束日期`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Manually Add Custom Stage Form */}
            <form
              onSubmit={handleAddCustomStage}
              className="mt-3 pt-3 border-t border-black/10 dark:border-white/12 space-y-2 shrink-0"
            >
              <p className="text-xs font-bold">手動新增自訂階段</p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newStageName}
                  onChange={(e) => setNewStageName(e.target.value)}
                  placeholder="階段名稱（例如：資安弱掃複測）"
                  maxLength={80}
                  required
                  className="flex-1 rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3 py-2 text-xs"
                />
                <select
                  value={newStageRole}
                  onChange={(e) => setNewStageRole(e.target.value as StageRole)}
                  className="rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-2.5 py-2 text-xs"
                >
                  <option value="planning">規劃期</option>
                  <option value="production">製作期</option>
                  <option value="training">教育訓練</option>
                  <option value="maintenance">維護期</option>
                  <option value="custom">自訂</option>
                </select>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={newStageStart}
                  onChange={(e) => setNewStageStart(e.target.value)}
                  className="flex-1 rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-2.5 py-1.5 text-xs font-mono-num"
                />
                <input
                  type="date"
                  value={newStageEnd}
                  onChange={(e) => setNewStageEnd(e.target.value)}
                  className="flex-1 rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-2.5 py-1.5 text-xs font-mono-num"
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-xl bg-[#5CA6A8] text-white text-xs font-semibold whitespace-nowrap"
                >
                  ＋ 新增階段
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </aside>
  );
};
