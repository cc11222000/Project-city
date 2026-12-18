import React, { useMemo, useState } from 'react';
import { BarChart3, Check, Clock, Plus, Sprout, Star, Trash2, Trees } from 'lucide-react';
import {
  AnnualReview,
  AnnualSkill,
  NonProjectTask,
  Project,
  ProjectStage,
  ProjectTodo,
} from '../types/projectCity';
import { addDaysIso, countMyCompletedWork, formatHours } from '../domain/cityRules';
import { AnnualAnalyticsView } from './AnnualAnalyticsView';

interface MyWorkViewProps {
  projects: Project[];
  stages: ProjectStage[];
  todos: ProjectTodo[];
  nonProjectTasks: NonProjectTask[];
  annualReviews: AnnualReview[];
  todayIso: string;
  onOpenNewNonProject: () => void;
  onToggleNonProject: (taskId: string, completed: boolean) => Promise<void>;
  onSetNonProjectHours: (taskId: string, hours: number | null) => Promise<void>;
  onDeleteNonProject: (taskId: string) => Promise<void>;
  onSetTodoHours: (todoId: string, hours: number | null) => Promise<void>;
  onSelectProjectStage: (projectId: string, stageId: string) => void;
  onSaveAnnualReview: (
    year: number,
    patch: Partial<Pick<AnnualReview, 'titleLine' | 'keywords' | 'summary' | 'skills'>>,
  ) => Promise<void>;
  onAddAnnualSkill: (year: number, skill: Omit<AnnualSkill, 'id'>) => Promise<void>;
  onUpdateAnnualSkill: (
    year: number,
    skillId: string,
    patch: Partial<Omit<AnnualSkill, 'id'>>,
  ) => Promise<void>;
  onDeleteAnnualSkill: (year: number, skillId: string) => Promise<void>;
}

type WorkTab = 'pending' | 'completed' | 'analytics';
type SourceFilter = 'all' | 'project' | 'nonProject';

interface CompletedWorkRow {
  uid: string;
  source: 'project' | 'nonProject';
  id: string;
  title: string;
  contextLabel: string;
  deliverable: string;
  completedAt: string | null;
  monthKey: string; // YYYY-MM or ''
  hoursLogged: number | null;
  projectId?: string;
  stageId?: string;
  treeVariant?: 'round' | 'conical';
}

export const MyWorkView: React.FC<MyWorkViewProps> = ({
  projects,
  stages,
  todos,
  nonProjectTasks,
  annualReviews,
  todayIso,
  onOpenNewNonProject,
  onToggleNonProject,
  onSetNonProjectHours,
  onDeleteNonProject,
  onSetTodoHours,
  onSelectProjectStage,
  onSaveAnnualReview,
  onAddAnnualSkill,
  onUpdateAnnualSkill,
  onDeleteAnnualSkill,
}) => {
  const [tab, setTab] = useState<WorkTab>('pending');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [timeFilter, setTimeFilter] = useState<string>('all'); // 'all' | 'week' | 'month' | 'YYYY-MM'
  const [editingHoursKey, setEditingHoursKey] = useState<string | null>(null);
  const [hourDraft, setHourDraft] = useState<string>('1.0');

  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const stageMap = useMemo(() => new Map(stages.map((s) => [s.id, s])), [stages]);

  const pendingNonProject = useMemo(
    () =>
      nonProjectTasks
        .filter((t) => !t.completed)
        .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99')),
    [nonProjectTasks],
  );

  // All completed independent work belonging to '我' (project todos assigned to '我' + completed non-project tasks)
  const allCompletedRows = useMemo<CompletedWorkRow[]>(() => {
    const rows: CompletedWorkRow[] = [];

    for (const todo of todos) {
      if (!todo.completed || todo.assignee !== '我') continue;
      const proj = projectMap.get(todo.projectId);
      const stg = stageMap.get(todo.stageId);
      const isoDate = todo.completedAt ? todo.completedAt.slice(0, 10) : '';
      rows.push({
        uid: `proj:${todo.id}`,
        source: 'project',
        id: todo.id,
        title: todo.title,
        contextLabel: `${proj?.name ?? '專案'} · ${stg?.name ?? '階段'}`,
        deliverable: todo.deliverable,
        completedAt: todo.completedAt,
        monthKey: isoDate ? isoDate.slice(0, 7) : '',
        hoursLogged: todo.hoursLogged,
        projectId: todo.projectId,
        stageId: todo.stageId,
      });
    }

    for (const task of nonProjectTasks) {
      if (!task.completed) continue;
      const isoDate = task.completedAt ? task.completedAt.slice(0, 10) : '';
      rows.push({
        uid: `np:${task.id}`,
        source: 'nonProject',
        id: task.id,
        title: task.title,
        contextLabel: `非專案 · ${task.category}`,
        deliverable: task.deliverable,
        completedAt: task.completedAt,
        monthKey: isoDate ? isoDate.slice(0, 7) : '',
        hoursLogged: task.hoursLogged,
        treeVariant: task.treeVariant,
      });
    }

    return rows.sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''));
  }, [nonProjectTasks, projectMap, stageMap, todos]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const r of allCompletedRows) {
      if (r.monthKey) set.add(r.monthKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allCompletedRows]);

  const filteredCompleted = useMemo(() => {
    const weekStartIso = addDaysIso(todayIso, -6);
    const currentMonthKey = todayIso.slice(0, 7);

    return allCompletedRows.filter((row) => {
      if (sourceFilter !== 'all' && row.source !== sourceFilter) return false;
      const rowDate = row.completedAt ? row.completedAt.slice(0, 10) : '';
      if (timeFilter === 'week') {
        return rowDate >= weekStartIso && rowDate <= todayIso;
      }
      if (timeFilter === 'month') {
        return row.monthKey === currentMonthKey;
      }
      if (timeFilter !== 'all') {
        return row.monthKey === timeFilter;
      }
      return true;
    });
  }, [allCompletedRows, sourceFilter, timeFilter, todayIso]);

  const filteredHoursTotal = useMemo(
    () =>
      filteredCompleted.reduce(
        (acc, r) => acc + (typeof r.hoursLogged === 'number' ? r.hoursLogged : 0),
        0,
      ),
    [filteredCompleted],
  );

  const totalCompletedCount = useMemo(
    () => countMyCompletedWork(todos, nonProjectTasks),
    [nonProjectTasks, todos],
  );

  const missingHoursTotal = useMemo(
    () => allCompletedRows.filter((r) => r.hoursLogged === null).length,
    [allCompletedRows],
  );

  const handleTogglePendingNonProject = async (task: NonProjectTask) => {
    await onToggleNonProject(task.id, true);
    setTab('completed');
    setEditingHoursKey(`np:${task.id}`);
    setHourDraft(task.hoursLogged !== null ? String(task.hoursLogged) : '1.0');
  };

  const handleSaveInlineHours = async (row: CompletedWorkRow) => {
    const parsed = Number(hourDraft);
    if (Number.isNaN(parsed) || parsed < 0) return;
    if (row.source === 'project') {
      await onSetTodoHours(row.id, parsed);
    } else {
      await onSetNonProjectHours(row.id, parsed);
    }
    setEditingHoursKey(null);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#FAF9F6] dark:bg-[#1B2436] text-[#2B2D2F] dark:text-[#F3F5F8] pt-16 md:pt-20 pb-28 md:pb-12 px-4 md:px-8">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">我的工作</h1>
            <p className="mt-1 text-xs text-[#6E7278] dark:text-[#A2AFC2] flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono-num">
              <span className="inline-flex items-center gap-1 text-[#2B2D2F] dark:text-[#F3F5F8] font-semibold">
                <Star className="w-3.5 h-3.5 fill-[#E69C6C] text-[#E69C6C]" />
                已完成 {totalCompletedCount} 項（夜空亮起 {totalCompletedCount} 顆星星）
              </span>
              {missingHoursTotal > 0 && (
                <span className="text-[#E69C6C] font-sans font-semibold">
                  · {missingHoursTotal} 筆工時待補
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenNewNonProject}
            className="inline-flex items-center justify-center gap-1.5 h-11 px-4 rounded-2xl bg-[#5CA6A8] text-white text-sm font-bold shadow-sm hover:opacity-95 active:scale-[0.99] transition-transform whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            新增非專案工作
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-2 border-b border-black/8 dark:border-white/10 pb-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => setTab('pending')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
              tab === 'pending'
                ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white'
                : 'text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8'
            }`}
          >
            非專案待辦（{pendingNonProject.length}）
          </button>
          <button
            type="button"
            onClick={() => setTab('completed')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
              tab === 'completed'
                ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white'
                : 'text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8'
            }`}
          >
            已完成紀錄（{allCompletedRows.length}）
          </button>
          <button
            type="button"
            onClick={() => setTab('analytics')}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-sm font-bold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
              tab === 'analytics'
                ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white'
                : 'text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            數據分析
          </button>
        </div>

        {/* TAB 1: Pending Non-Project Tasks (Saplings) */}
        {tab === 'pending' && (
          <div className="space-y-3">
            <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
              每一筆非專案待辦都會在城市裡先種下一棵小樹苗；勾選完成後將順手補填工時，小樹苗也會在同一格長成大樹。
            </p>
            {pendingNonProject.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/6 dark:border-white/10 p-10 text-center">
                <p className="text-sm text-[#6E7278] dark:text-[#A2AFC2]">
                  目前沒有未完成的非專案待辦
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {pendingNonProject.map((task) => {
                  const isOverdue = Boolean(task.dueDate) && task.dueDate < todayIso;
                  return (
                    <div
                      key={task.id}
                      className="rounded-2xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 px-4 py-3.5 flex items-start gap-3 shadow-sm"
                    >
                      <button
                        type="button"
                        onClick={() => handleTogglePendingNonProject(task)}
                        className="mt-0.5 shrink-0 w-6 h-6 rounded-full border-2 border-[#5CA6A8] hover:bg-[#5CA6A8]/15 flex items-center justify-center transition-colors"
                        aria-label={`標記完成：${task.title}`}
                        title="勾選完成並讓小樹苗長成大樹"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                          <Sprout className="w-3.5 h-3.5 text-[#8FA97F]" />
                          <span>{task.category}</span>
                          <span>· 小樹苗</span>
                          {task.dueDate && (
                            <span
                              className={`font-mono-num ${
                                isOverdue ? 'text-[#D1644B] font-semibold' : ''
                              }`}
                            >
                              · {isOverdue ? `已逾期 ${task.dueDate}` : `期限 ${task.dueDate}`}
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-sm font-bold">{task.title}</p>
                        {task.deliverable && (
                          <p className="mt-0.5 text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                            交付成果：{task.deliverable}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteNonProject(task.id)}
                        className="shrink-0 p-2 rounded-xl text-[#6E7278] hover:text-[#D1644B] hover:bg-[#D1644B]/10 transition-colors"
                        aria-label={`刪除 ${task.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: Completed Work History + Month & Source Filters */}
        {tab === 'completed' && (
          <div className="space-y-4">
            {/* Filters & Summary Strip */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['all', '全部來源'],
                    ['project', '專案待辦'],
                    ['nonProject', '非專案工作'],
                  ] as [SourceFilter, string][]
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setSourceFilter(val)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                      sourceFilter === val
                        ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white'
                        : 'bg-[#FAF9F6] dark:bg-[#1B2436] text-[#6E7278] dark:text-[#A2AFC2]'
                    }`}
                  >
                    {label}
                  </button>
                ))}

                <select
                  value={timeFilter}
                  onChange={(e) => setTimeFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-xl bg-[#FAF9F6] dark:bg-[#1B2436] border border-black/10 dark:border-white/15 text-xs font-semibold"
                  aria-label="時間範圍篩選"
                >
                  <option value="all">全部時間</option>
                  <option value="week">本週（近 7 日）</option>
                  <option value="month">本月（{todayIso.slice(0, 7)}）</option>
                  {availableMonths.map((ym) => (
                    <option key={ym} value={ym}>
                      {ym} 月份
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-3 text-xs font-mono-num">
                <span className="text-[#6E7278] dark:text-[#A2AFC2]">
                  篩選計 {filteredCompleted.length} 項
                </span>
                <span className="font-bold text-sm text-[#5CA6A8] inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  {formatHours(filteredHoursTotal)} HR
                </span>
              </div>
            </div>

            {filteredCompleted.length === 0 ? (
              <div className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/6 dark:border-white/10 p-10 text-center text-sm text-[#6E7278] dark:text-[#A2AFC2]">
                此篩選條件下沒有已完成的工作紀錄
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredCompleted.map((row) => {
                  const isEditing = editingHoursKey === row.uid;
                  const isMissing = row.hoursLogged === null;

                  return (
                    <div key={row.uid} className="space-y-1.5">
                      <div className="rounded-2xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 px-4 py-3.5 flex items-start gap-3">
                        <div className="mt-0.5 shrink-0 w-6 h-6 rounded-full bg-[#5CA6A8] text-white flex items-center justify-center">
                          {row.source === 'nonProject' ? (
                            <Trees className="w-3.5 h-3.5" />
                          ) : (
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                            {row.source === 'project' && row.projectId && row.stageId ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectProjectStage(row.projectId!, row.stageId!)
                                }
                                className="hover:text-[#5CA6A8] hover:underline font-semibold text-left"
                              >
                                {row.contextLabel}
                              </button>
                            ) : (
                              <span className="font-semibold">{row.contextLabel}</span>
                            )}
                            {row.completedAt && (
                              <span className="font-mono-num">
                                · 完成於 {row.completedAt.slice(0, 10)}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-sm font-bold">{row.title}</p>
                          {row.deliverable && (
                            <p className="mt-0.5 text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                              交付：{row.deliverable}
                            </p>
                          )}
                        </div>

                        <div className="shrink-0 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (isEditing) {
                                setEditingHoursKey(null);
                              } else {
                                setEditingHoursKey(row.uid);
                                setHourDraft(
                                  row.hoursLogged !== null ? String(row.hoursLogged) : '1.0',
                                );
                              }
                            }}
                            className={`px-2.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${
                              isMissing
                                ? 'bg-[#F5EFE6] dark:bg-[#2B384F] text-[#E69C6C]'
                                : 'bg-[#FAF9F6] dark:bg-[#1B2436] text-[#5CA6A8] font-mono-num'
                            }`}
                          >
                            {isMissing ? '補填工時' : `${row.hoursLogged}h`}
                          </button>

                          {row.source === 'nonProject' && (
                            <button
                              type="button"
                              onClick={() => onToggleNonProject(row.id, false)}
                              className="text-xs text-[#6E7278] hover:text-[#2B2D2F] dark:hover:text-white px-2 py-1.5"
                              title="取消完成（退回小樹苗，保留原工時）"
                            >
                              退回
                            </button>
                          )}
                        </div>
                      </div>

                      {isEditing && (
                        <div className="rounded-2xl bg-[#F5EFE6] dark:bg-[#2B384F] px-4 py-3 border border-[#E69C6C]/30 flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold mr-1">實際工時</span>
                          {['0.5', '1', '2'].map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setHourDraft(p)}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-mono-num font-semibold border ${
                                hourDraft === p
                                  ? 'bg-[#3A3B3C] text-white border-[#3A3B3C]'
                                  : 'bg-white dark:bg-[#1B2436] border-black/12 dark:border-white/15'
                              }`}
                            >
                              {p}h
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
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveInlineHours(row)}
                            className="ml-auto px-3.5 py-1.5 rounded-lg bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white text-xs font-semibold"
                          >
                            儲存工時
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Annual Work Analytics, Radar Chart & Skill Growth */}
        {tab === 'analytics' && (
          <AnnualAnalyticsView
            projects={projects}
            stages={stages}
            todos={todos}
            nonProjectTasks={nonProjectTasks}
            annualReviews={annualReviews}
            todayIso={todayIso}
            onSaveAnnualReview={onSaveAnnualReview}
            onAddAnnualSkill={onAddAnnualSkill}
            onUpdateAnnualSkill={onUpdateAnnualSkill}
            onDeleteAnnualSkill={onDeleteAnnualSkill}
          />
        )}
      </div>
    </div>
  );
};
