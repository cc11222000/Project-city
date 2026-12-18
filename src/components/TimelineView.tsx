import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Flag,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  BUILDING_STATUS_LABELS,
  CityStatusFilter,
  Project,
  ProjectStage,
  ProjectTodo,
  StageStatus,
} from '../types/projectCity';
import {
  addDaysIso,
  getEffectiveBuildingStatus,
  matchesCityFilter,
} from '../domain/cityRules';

interface TimelineViewProps {
  projects: Project[];
  stages: ProjectStage[];
  todos: ProjectTodo[];
  todayIso: string;
  onSelectProjectStage: (projectId: string, stageId: string) => void;
}

type StageFilter = 'all' | 'active' | 'pending' | 'completed' | 'overdue';

const PROJECT_FILTER_OPTIONS: { id: CityStatusFilter; label: string }[] = [
  { id: 'all', label: '全部專案' },
  { id: 'active', label: '進行中' },
  { id: 'ready', label: '準備開工' },
  { id: 'completed', label: '已完工' },
];

const STAGE_FILTER_OPTIONS: { id: StageFilter; label: string }[] = [
  { id: 'all', label: '全部階段' },
  { id: 'active', label: '進行中階段' },
  { id: 'overdue', label: '已逾期' },
  { id: 'pending', label: '未開始' },
  { id: 'completed', label: '已完成' },
];

const STAGE_STATUS_TEXT: Record<StageStatus, string> = {
  pending: '未開始',
  active: '進行中',
  completed: '已完成',
};

const DAY_WIDTH = 22; // px per day on desktop Gantt

function parseIsoDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function dayToYearMonth(day: number): { year: number; month: number } {
  const dt = new Date(day * 86400000);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1 };
}

function monthStartDay(year: number, month: number): number {
  return Math.floor(Date.UTC(year, month - 1, 1) / 86400000);
}

function monthEndDay(year: number, month: number): number {
  return Math.floor(Date.UTC(year, month, 0) / 86400000);
}

function formatMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function formatMonthLabel(year: number, month: number): string {
  return `${year}年 ${month}月`;
}

function shiftYearMonth(year: number, month: number, deltaMonths: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + deltaMonths;
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12 + 1,
  };
}

function formatShortDate(iso: string): string {
  if (!iso || iso.length < 10) return '';
  return `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
}

interface PlacedStageLane {
  stage: ProjectStage;
  startDay: number;
  endDay: number;
  lane: number;
}

/**
 * Greedily assigns overlapping/parallel stages to non-colliding horizontal lanes
 * so simultaneous stages remain completely visible on desktop Gantt view.
 */
function assignStageLanes(stages: ProjectStage[]): {
  placed: PlacedStageLane[];
  laneCount: number;
} {
  const valid = stages
    .filter((s) => s.startDate && s.endDate)
    .map((stage) => {
      const startDay = parseIsoDay(stage.startDate);
      const rawEnd = parseIsoDay(stage.endDate);
      return { stage, startDay, endDay: Math.max(startDay, rawEnd) };
    })
    .sort((a, b) => a.startDay - b.startDay || a.stage.order - b.stage.order);

  const laneEnds: number[] = [];
  const placed: PlacedStageLane[] = [];

  for (const item of valid) {
    let laneIdx = laneEnds.findIndex((endDay) => item.startDay > endDay);
    if (laneIdx === -1) {
      laneIdx = laneEnds.length;
      laneEnds.push(item.endDay);
    } else {
      laneEnds[laneIdx] = item.endDay;
    }
    placed.push({ ...item, lane: laneIdx });
  }

  return { placed, laneCount: Math.max(1, laneEnds.length) };
}

function stageBarTone(status: StageStatus, isBoundary: boolean, isOverdue: boolean): string {
  if (isOverdue) {
    return 'bg-[#D1644B] text-white';
  }
  if (status === 'completed') {
    return 'bg-[#5CA6A8] text-white';
  }
  if (status === 'active') {
    return 'bg-[#E69C6C] text-white';
  }
  if (isBoundary) {
    return 'bg-[#3A3B3C]/85 dark:bg-[#495B7A] text-white';
  }
  return 'bg-[#DDE3E7] dark:bg-[#2F3E58] text-[#2B2D2F] dark:text-[#E7EDF6]';
}

function isStageOverdue(stage: ProjectStage, todayIso: string): boolean {
  return stage.status !== 'completed' && Boolean(stage.endDate) && stage.endDate < todayIso;
}

function matchesStageFilter(stage: ProjectStage, filter: StageFilter, todayIso: string): boolean {
  if (filter === 'all') return true;
  if (filter === 'overdue') return isStageOverdue(stage, todayIso);
  return stage.status === filter;
}

export const TimelineView: React.FC<TimelineViewProps> = ({
  projects,
  stages,
  todos,
  todayIso,
  onSelectProjectStage,
}) => {
  const todayDay = parseIsoDay(todayIso);
  const todayYM = useMemo(() => dayToYearMonth(todayDay), [todayDay]);

  const [projectFilter, setProjectFilter] = useState<CityStatusFilter>('all');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<{ year: number; month: number }>(todayYM);
  const [monthOnlyMobile, setMonthOnlyMobile] = useState(false);

  const [hiddenProjectIds, setHiddenProjectIds] = useState<string[]>(() => {
    try {
      const raw = window.localStorage.getItem('project_city_hidden_timeline_projects_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  });
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);

  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(todayYM.year);
  const [scrollRequest, setScrollRequest] = useState<{ targetDay: number; seq: number }>({
    targetDay: Math.max(monthStartDay(todayYM.year, todayYM.month), todayDay - 6),
    seq: 1,
  });

  const ganttScrollRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef(false);
  const monthPickerRef = useRef<HTMLDivElement | null>(null);
  const projectPickerRef = useRef<HTMLDivElement | null>(null);
  const mobileSectionRefs = useRef<Record<string, HTMLElement | null>>({});

  const updateHiddenProjectIds = (updater: (prev: string[]) => string[]) => {
    setHiddenProjectIds((prev) => {
      const next = Array.from(new Set(updater(prev)));
      try {
        window.localStorage.setItem(
          'project_city_hidden_timeline_projects_v1',
          JSON.stringify(next),
        );
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const toggleProjectVisibility = (projectId: string) => {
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

  // Close popovers on outside click or Escape
  useEffect(() => {
    if (!monthPickerOpen && !projectPickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (monthPickerOpen && monthPickerRef.current && !monthPickerRef.current.contains(target)) {
        setMonthPickerOpen(false);
      }
      if (
        projectPickerOpen &&
        projectPickerRef.current &&
        !projectPickerRef.current.contains(target)
      ) {
        setProjectPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMonthPickerOpen(false);
        setProjectPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [monthPickerOpen, projectPickerOpen]);

  // Identify months that contain at least one stage (for dots inside the month picker)
  const monthsWithActivity = useMemo(() => {
    const activeSet = new Set<string>();
    for (const s of stages) {
      if (!s.startDate && !s.endDate) continue;
      const start = parseIsoDay(s.startDate || s.endDate);
      const end = Math.max(start, parseIsoDay(s.endDate || s.startDate));
      let cur = dayToYearMonth(start);
      const last = dayToYearMonth(end);
      let safety = 0;
      while (
        (cur.year < last.year || (cur.year === last.year && cur.month <= last.month)) &&
        safety < 120
      ) {
        activeSet.add(formatMonthKey(cur.year, cur.month));
        cur = shiftYearMonth(cur.year, cur.month, 1);
        safety++;
      }
    }
    return activeSet;
  }, [stages]);

  const selectedMonthRange = useMemo(
    () => ({
      startDay: monthStartDay(selectedMonth.year, selectedMonth.month),
      endDay: monthEndDay(selectedMonth.year, selectedMonth.month),
      key: formatMonthKey(selectedMonth.year, selectedMonth.month),
    }),
    [selectedMonth],
  );

  const hasActiveFilters =
    projectFilter !== 'all' ||
    stageFilter !== 'all' ||
    searchQuery.trim().length > 0 ||
    hiddenExistingCount > 0;

  const timelineData = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    // Always cover the full selected year + today's surroundings so month navigation feels instantaneous
    let minDay = Math.min(
      todayDay - 14,
      monthStartDay(selectedMonth.year, 1),
      monthStartDay(todayYM.year, todayYM.month),
    );
    let maxDay = Math.max(
      todayDay + 45,
      monthEndDay(selectedMonth.year, 12),
      monthEndDay(todayYM.year, todayYM.month),
    );

    const rows = projects
      .map((project) => {
        if (hiddenSet.has(project.id)) {
          return null;
        }
        const allProjectStages = stages
          .filter((s) => s.projectId === project.id)
          .sort((a, b) => a.order - b.order);
        const pTodos = todos.filter((t) => t.projectId === project.id);
        const status = getEffectiveBuildingStatus(project, allProjectStages, pTodos);

        if (!matchesCityFilter(status, projectFilter)) {
          return null;
        }

        const projectNameMatches = q.length > 0 && project.name.toLowerCase().includes(q);
        const filteredStages = allProjectStages.filter((stage) => {
          if (!matchesStageFilter(stage, stageFilter, todayIso)) return false;
          if (q.length > 0 && !projectNameMatches) {
            return stage.name.toLowerCase().includes(q);
          }
          return true;
        });

        // When search or stage filter is active, hide projects with zero matching stages (unless project name matched & stageFilter === 'all')
        if (q.length > 0 && !projectNameMatches && filteredStages.length === 0) {
          return null;
        }
        if (stageFilter !== 'all' && filteredStages.length === 0) {
          return null;
        }

        const { placed, laneCount } = assignStageLanes(filteredStages);

        for (const item of placed) {
          if (item.startDay < minDay) minDay = item.startDay;
          if (item.endDay > maxDay) maxDay = item.endDay;
        }
        const plannedDay = project.plannedCompletionDate
          ? parseIsoDay(project.plannedCompletionDate)
          : null;
        if (plannedDay !== null) {
          if (plannedDay < minDay) minDay = plannedDay;
          if (plannedDay > maxDay) maxDay = plannedDay;
        }

        const overlapsSelectedMonth = placed.some(
          (item) =>
            item.startDay <= selectedMonthRange.endDay &&
            item.endDay >= selectedMonthRange.startDay,
        );

        return {
          project,
          pStages: filteredStages,
          status,
          placed,
          laneCount,
          plannedDay,
          overlapsSelectedMonth,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    // Align range cleanly to full month boundaries so month headers never cut awkwardly
    const minYM = dayToYearMonth(minDay);
    const maxYM = dayToYearMonth(maxDay);
    minDay = monthStartDay(minYM.year, minYM.month);
    maxDay = monthEndDay(maxYM.year, maxYM.month);

    const totalDays = Math.max(28, maxDay - minDay + 1);

    // Build month segments for top header bar & column highlighting
    const monthSegments: {
      key: string;
      year: number;
      month: number;
      label: string;
      startDay: number;
      endDay: number;
      leftPx: number;
      widthPx: number;
    }[] = [];

    let curYM = { ...minYM };
    let guard = 0;
    while (
      (curYM.year < maxYM.year || (curYM.year === maxYM.year && curYM.month <= maxYM.month)) &&
      guard < 120
    ) {
      const mStart = Math.max(minDay, monthStartDay(curYM.year, curYM.month));
      const mEnd = Math.min(maxDay, monthEndDay(curYM.year, curYM.month));
      monthSegments.push({
        key: formatMonthKey(curYM.year, curYM.month),
        year: curYM.year,
        month: curYM.month,
        label: formatMonthLabel(curYM.year, curYM.month),
        startDay: mStart,
        endDay: mEnd,
        leftPx: (mStart - minDay) * DAY_WIDTH,
        widthPx: (mEnd - mStart + 1) * DAY_WIDTH,
      });
      curYM = shiftYearMonth(curYM.year, curYM.month, 1);
      guard++;
    }

    // Build weekly date ticks anchored on 1st, 8th, 15th, 22nd of each month for crisp readability
    const ticks: { day: number; label: string; isMonthStart: boolean }[] = [];
    for (const seg of monthSegments) {
      for (const offset of [0, 7, 14, 21]) {
        const d = seg.startDay + offset;
        if (d > seg.endDay) continue;
        const iso = addDaysIso('1970-01-01', d);
        ticks.push({
          day: d,
          label: formatShortDate(iso),
          isMonthStart: offset === 0,
        });
      }
    }

    return { rows, minDay, maxDay, totalDays, monthSegments, ticks };
  }, [
    hiddenSet,
    projectFilter,
    projects,
    searchQuery,
    selectedMonth.year,
    selectedMonthRange.endDay,
    selectedMonthRange.startDay,
    stageFilter,
    stages,
    todayDay,
    todayIso,
    todayYM.month,
    todayYM.year,
    todos,
  ]);

  // Smoothly scroll desktop Gantt viewport when user picks a month, clicks "回到今日", or on first mount with rows
  useEffect(() => {
    const scroller = ganttScrollRef.current;
    if (!scroller || timelineData.rows.length === 0) return;
    const rawLeft = (scrollRequest.targetDay - timelineData.minDay) * DAY_WIDTH;
    const clampedLeft = Math.max(0, rawLeft - 12);
    const isInitial = !didInitialScrollRef.current;
    didInitialScrollRef.current = true;
    scroller.scrollTo({
      left: clampedLeft,
      behavior: isInitial ? 'auto' : 'smooth',
    });
  }, [scrollRequest, timelineData.minDay, timelineData.rows.length]);

  const jumpToMonth = (year: number, month: number) => {
    setSelectedMonth({ year, month });
    setPickerYear(year);
    setMonthPickerOpen(false);
    const targetDay = monthStartDay(year, month);
    setScrollRequest((prev) => ({ targetDay, seq: prev.seq + 1 }));

    // On mobile, also scroll to the first project overlapping the chosen month
    const mStart = monthStartDay(year, month);
    const mEnd = monthEndDay(year, month);
    const matchingRow = timelineData.rows.find((row) =>
      row.placed.some((item) => item.startDay <= mEnd && item.endDay >= mStart),
    );
    if (matchingRow) {
      const el = mobileSectionRefs.current[matchingRow.project.id];
      if (el) {
        window.requestAnimationFrame(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    }
  };

  const jumpToToday = () => {
    setSelectedMonth(todayYM);
    setPickerYear(todayYM.year);
    setMonthPickerOpen(false);
    setScrollRequest((prev) => ({ targetDay: Math.max(timelineData.minDay, todayDay - 6), seq: prev.seq + 1 }));
  };

  const resetFilters = () => {
    setProjectFilter('all');
    setStageFilter('all');
    setSearchQuery('');
    setMonthOnlyMobile(false);
    updateHiddenProjectIds(() => []);
  };

  const chartWidth = Math.max(760, timelineData.totalDays * DAY_WIDTH);
  const todayOffsetPx = (todayDay - timelineData.minDay) * DAY_WIDTH;
  const activeMonthSegment = timelineData.monthSegments.find(
    (seg) => seg.key === selectedMonthRange.key,
  );

  const mobileRows = useMemo(() => {
    if (!monthOnlyMobile) return timelineData.rows;
    return timelineData.rows.filter((row) => row.overlapsSelectedMonth);
  }, [monthOnlyMobile, timelineData.rows]);

  return (
    <div className="h-full overflow-y-auto bg-[#FAF9F6] dark:bg-[#1B2436] text-[#2B2D2F] dark:text-[#F3F5F8] pt-16 md:pt-20 pb-28 md:pb-12 px-4 md:px-8">
      <div className="max-w-6xl mx-auto space-y-4">
        {/* Header & Quick Month Jump Controls */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">專案時程</h1>
            <p className="mt-1 text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>顯示 {timelineData.rows.length} / {projects.length} 個專案</span>
              {hiddenExistingCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#E69C6C] font-semibold">
                    已隱藏 {hiddenExistingCount} 個
                  </span>
                  <button
                    type="button"
                    onClick={() => updateHiddenProjectIds(() => [])}
                    className="text-[#5CA6A8] font-bold hover:underline"
                  >
                    全部顯示
                  </button>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>點選階段條可直接開啟待辦</span>
            </p>
          </div>

          {/* Quick Month Selector Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div ref={monthPickerRef} className="relative flex items-center">
              <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/12 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const prev = shiftYearMonth(selectedMonth.year, selectedMonth.month, -1);
                    jumpToMonth(prev.year, prev.month);
                  }}
                  aria-label="上一個月"
                  title="上一個月"
                  className="w-9 h-9 flex items-center justify-center rounded-lg text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8 hover:text-[#2B2D2F] dark:hover:text-white transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPickerYear(selectedMonth.year);
                    setMonthPickerOpen((open) => !open);
                  }}
                  aria-expanded={monthPickerOpen}
                  aria-haspopup="dialog"
                  className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg text-sm font-bold text-[#2B2D2F] dark:text-[#F3F5F8] hover:bg-black/5 dark:hover:bg-white/8 transition-colors whitespace-nowrap font-mono-num"
                >
                  <Calendar className="w-4 h-4 text-[#5CA6A8] shrink-0" />
                  <span>{formatMonthLabel(selectedMonth.year, selectedMonth.month)}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#6E7278] transition-transform ${
                      monthPickerOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const next = shiftYearMonth(selectedMonth.year, selectedMonth.month, 1);
                    jumpToMonth(next.year, next.month);
                  }}
                  aria-label="下一個月"
                  title="下一個月"
                  className="w-9 h-9 flex items-center justify-center rounded-lg text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8 hover:text-[#2B2D2F] dark:hover:text-white transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Anchored Month Picker Popover */}
              {monthPickerOpen && (
                <div
                  role="dialog"
                  aria-label="選擇顯示月份"
                  className="absolute left-0 lg:left-auto lg:right-0 top-full mt-2 z-30 w-[264px] rounded-2xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/15 shadow-xl p-3 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setPickerYear((y) => y - 1)}
                      aria-label="前一年"
                      className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#6E7278] dark:text-[#A2AFC2]"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="text-sm font-bold font-mono-num">{pickerYear} 年</span>
                    <button
                      type="button"
                      onClick={() => setPickerYear((y) => y + 1)}
                      aria-label="後一年"
                      className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#6E7278] dark:text-[#A2AFC2]"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => {
                      const key = formatMonthKey(pickerYear, m);
                      const isSelected =
                        selectedMonth.year === pickerYear && selectedMonth.month === m;
                      const isCurrentMonth =
                        todayYM.year === pickerYear && todayYM.month === m;
                      const hasStages = monthsWithActivity.has(key);

                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => jumpToMonth(pickerYear, m)}
                          className={`relative h-10 rounded-xl text-xs font-semibold font-mono-num transition-colors flex flex-col items-center justify-center ${
                            isSelected
                              ? 'bg-[#5CA6A8] text-white'
                              : isCurrentMonth
                                ? 'bg-[#5CA6A8]/12 text-[#3F8486] dark:text-[#7FD0D2] hover:bg-[#5CA6A8]/20'
                                : 'text-[#2B2D2F] dark:text-[#E7EDF6] hover:bg-black/5 dark:hover:bg-white/10'
                          }`}
                        >
                          <span>{m}月</span>
                          {hasStages && (
                            <span
                              className={`mt-0.5 w-1 h-1 rounded-full ${
                                isSelected ? 'bg-white' : 'bg-[#E69C6C]'
                              }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-black/8 dark:border-white/10 text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                    <span>圓點表示該月有排程階段</span>
                    <button
                      type="button"
                      onClick={jumpToToday}
                      className="font-bold text-[#5CA6A8] hover:underline whitespace-nowrap"
                    >
                      回到本月
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={jumpToToday}
              className="h-10 px-3.5 rounded-xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/12 text-xs font-bold text-[#2B2D2F] dark:text-[#F3F5F8] hover:border-[#5CA6A8] hover:text-[#5CA6A8] transition-colors whitespace-nowrap"
            >
              回到今日
            </button>
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="flex flex-col gap-3 pb-3 border-b border-black/8 dark:border-white/10">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
            {/* Project Status Segmented Filter */}
            <div className="flex items-center gap-1 overflow-x-auto">
              {PROJECT_FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setProjectFilter(opt.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    projectFilter === opt.id
                      ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white'
                      : 'text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Project Visibility Picker + Stage Filter + Search Box */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              {projects.length > 0 && (
                <div ref={projectPickerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setProjectPickerOpen((v) => !v)}
                    aria-expanded={projectPickerOpen}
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
                        projectPickerOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {projectPickerOpen && (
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
                              onClick={() => toggleProjectVisibility(p.id)}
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
                    </div>
                  )}
                </div>
              )}

              <div className="relative flex items-center">
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#6E7278] absolute left-3 pointer-events-none" />
                <select
                  aria-label="篩選階段狀態"
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value as StageFilter)}
                  className="w-full sm:w-auto h-10 pl-8 pr-7 rounded-xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/12 text-xs font-semibold text-[#2B2D2F] dark:text-[#F3F5F8] focus:outline-none focus:border-[#5CA6A8]"
                >
                  {STAGE_FILTER_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative sm:w-64">
                <Search className="w-4 h-4 text-[#6E7278] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="搜尋專案或階段名稱..."
                  className="w-full h-10 pl-9 pr-8 rounded-xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/12 text-sm focus:outline-none focus:border-[#5CA6A8]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="清除搜尋文字"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center rounded-md text-[#6E7278] hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="h-10 px-3 rounded-xl text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2] hover:text-[#2B2D2F] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/8 inline-flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  重設
                </button>
              )}
            </div>
          </div>

          {/* Legend & Mobile Month Filter Switch */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6E7278] dark:text-[#A2AFC2]">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#E69C6C]" />
                進行中
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#5CA6A8]" />
                已完成
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#D1644B]" />
                已逾期
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#DDE3E7] dark:bg-[#2F3E58]" />
                未開始
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Flag className="w-3 h-3 text-[#D1644B]" />
                預定完成日
              </span>
            </div>

            <button
              type="button"
              onClick={() => setMonthOnlyMobile((v) => !v)}
              className={`md:hidden px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                monthOnlyMobile
                  ? 'bg-[#5CA6A8] text-white'
                  : 'bg-black/5 dark:bg-white/8 text-[#6E7278] dark:text-[#A2AFC2]'
              }`}
            >
              {monthOnlyMobile
                ? `僅看 ${selectedMonth.month}月（點此看全部）`
                : `只看 ${selectedMonth.month}月 排程`}
            </button>
          </div>
        </div>

        {timelineData.rows.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/6 dark:border-white/10 p-10 text-center space-y-3">
            <p className="text-sm text-[#6E7278] dark:text-[#A2AFC2]">
              {projects.length === 0
                ? '目前還沒有專案時程資料'
                : '目前的搜尋或篩選條件下沒有符合的專案與階段'}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2 rounded-xl bg-[#5CA6A8] text-white text-xs font-bold hover:opacity-95"
              >
                清除篩選條件
              </button>
            )}
          </div>
        ) : (
          <>
            {/* DESKTOP VIEW: Horizontal Gantt Chart with Month Header & Stacked Parallel Lanes */}
            <div className="hidden md:block rounded-3xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 shadow-sm overflow-hidden">
              <div ref={ganttScrollRef} className="overflow-x-auto">
                <div style={{ width: `${220 + chartWidth}px` }}>
                  {/* Gantt Two-Tier Header Row */}
                  <div className="flex border-b border-black/8 dark:border-white/10 bg-[#F7F6F2] dark:bg-[#202B3F]">
                    <div className="w-[220px] shrink-0 px-4 py-3 text-xs font-bold text-[#6E7278] dark:text-[#A2AFC2] border-r border-black/8 dark:border-white/10 sticky left-0 z-20 bg-[#F7F6F2] dark:bg-[#202B3F] flex items-center">
                      專案名稱
                    </div>
                    <div className="relative" style={{ width: `${chartWidth}px` }}>
                      {/* Tier 1: Month Bands */}
                      <div className="relative h-7 border-b border-black/6 dark:border-white/8">
                        {timelineData.monthSegments.map((seg) => {
                          const isFocused = seg.key === selectedMonthRange.key;
                          return (
                            <button
                              key={seg.key}
                              type="button"
                              onClick={() => jumpToMonth(seg.year, seg.month)}
                              style={{ left: `${seg.leftPx}px`, width: `${seg.widthPx}px` }}
                              className={`absolute top-0 bottom-0 border-l border-black/8 dark:border-white/10 px-2.5 flex items-center text-[11px] font-bold font-mono-num whitespace-nowrap transition-colors ${
                                isFocused
                                  ? 'bg-[#5CA6A8]/15 text-[#3B7C7E] dark:text-[#86D5D7]'
                                  : 'text-[#4F545A] dark:text-[#C4D0E2] hover:bg-black/4 dark:hover:bg-white/6'
                              }`}
                            >
                              {seg.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Tier 2: Weekly Ticks + Today Marker */}
                      <div className="relative h-8">
                        {timelineData.ticks.map((tick) => {
                          const leftPx = (tick.day - timelineData.minDay) * DAY_WIDTH;
                          return (
                            <div
                              key={tick.day}
                              style={{ left: `${leftPx}px` }}
                              className={`absolute top-0 bottom-0 pl-1.5 flex items-center text-[11px] font-mono-num whitespace-nowrap ${
                                tick.isMonthStart
                                  ? 'border-l border-black/12 dark:border-white/14 font-semibold text-[#2B2D2F] dark:text-[#E7EDF6]'
                                  : 'border-l border-black/5 dark:border-white/6 text-[#6E7278] dark:text-[#A2AFC2]'
                              }`}
                            >
                              {tick.label}
                            </div>
                          );
                        })}
                        {/* Today label */}
                        <div
                          style={{ left: `${todayOffsetPx}px` }}
                          className="absolute top-1 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#D1644B] text-white text-[10px] font-bold whitespace-nowrap z-10 font-mono-num"
                        >
                          今日 {formatShortDate(todayIso)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Project Gantt Rows */}
                  {timelineData.rows.map(({ project, status, placed, laneCount, plannedDay }) => {
                    const rowHeight = Math.max(64, laneCount * 32 + 24);
                    const plannedLeftPx =
                      plannedDay !== null ? (plannedDay - timelineData.minDay) * DAY_WIDTH : null;

                    return (
                      <div
                        key={project.id}
                        className="flex border-b last:border-b-0 border-black/6 dark:border-white/8"
                        style={{ minHeight: `${rowHeight}px` }}
                      >
                        {/* Sticky Left Project Column */}
                        <div className="group/row w-[220px] shrink-0 px-4 py-3 border-r border-black/8 dark:border-white/10 sticky left-0 z-10 bg-white dark:bg-[#232E42] flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-bold leading-snug truncate" title={project.name}>
                              {project.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
                              {BUILDING_STATUS_LABELS[status]}
                              {project.plannedCompletionDate
                                ? ` · 完工 ${formatShortDate(project.plannedCompletionDate)}`
                                : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleProjectVisibility(project.id)}
                            aria-label={`隱藏專案 ${project.name}`}
                            title="隱藏此專案"
                            className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg text-[#6E7278]/70 hover:text-[#2B2D2F] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 opacity-70 group-hover/row:opacity-100 transition-opacity"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Horizontal Timeline Canvas */}
                        <div
                          className="relative"
                          style={{ width: `${chartWidth}px`, minHeight: `${rowHeight}px` }}
                        >
                          {/* Highlighted Selected Month Column */}
                          {activeMonthSegment && (
                            <div
                              style={{
                                left: `${activeMonthSegment.leftPx}px`,
                                width: `${activeMonthSegment.widthPx}px`,
                              }}
                              className="absolute top-0 bottom-0 bg-[#5CA6A8]/[0.05] dark:bg-[#5CA6A8]/[0.08] pointer-events-none"
                            />
                          )}

                          {/* Subtle vertical weekly & month boundary gridlines */}
                          {timelineData.ticks.map((tick) => (
                            <div
                              key={tick.day}
                              style={{ left: `${(tick.day - timelineData.minDay) * DAY_WIDTH}px` }}
                              className={`absolute top-0 bottom-0 pointer-events-none ${
                                tick.isMonthStart
                                  ? 'border-l border-black/10 dark:border-white/10'
                                  : 'border-l border-black/4 dark:border-white/5'
                              }`}
                            />
                          ))}

                          {/* Today Vertical Line */}
                          <div
                            style={{ left: `${todayOffsetPx}px` }}
                            className="absolute top-0 bottom-0 w-px bg-[#D1644B]/70 pointer-events-none z-[2]"
                          />

                          {/* Planned Completion Date Marker */}
                          {plannedLeftPx !== null && (
                            <div
                              style={{ left: `${plannedLeftPx}px` }}
                              title={`預定完成日：${project.plannedCompletionDate}`}
                              className="absolute top-0 bottom-0 border-l border-dashed border-[#D1644B]/55 pointer-events-none z-[1]"
                            >
                              <span className="absolute top-1 -left-[5px] w-2.5 h-2.5 rotate-45 bg-[#D1644B]" />
                            </div>
                          )}

                          {/* Stage Bars */}
                          {placed.map((item) => {
                            const leftPx = (item.startDay - timelineData.minDay) * DAY_WIDTH;
                            const widthPx = Math.max(
                              56,
                              (item.endDay - item.startDay + 1) * DAY_WIDTH,
                            );
                            const topPx = 12 + item.lane * 32;
                            const isBoundary =
                              item.stage.id === project.completionBoundaryStageId;
                            const overdue = isStageOverdue(item.stage, todayIso);

                            return (
                              <button
                                key={item.stage.id}
                                type="button"
                                onClick={() => onSelectProjectStage(project.id, item.stage.id)}
                                style={{
                                  left: `${leftPx}px`,
                                  width: `${widthPx}px`,
                                  top: `${topPx}px`,
                                }}
                                title={`${item.stage.name} (${item.stage.startDate} ~ ${item.stage.endDate})`}
                                className={`absolute h-6 rounded-lg px-2 text-left text-[11px] font-semibold flex items-center justify-between gap-1 overflow-hidden hover:opacity-90 transition-opacity z-[3] ${stageBarTone(
                                  item.stage.status,
                                  isBoundary,
                                  overdue,
                                )}`}
                              >
                                <span className="truncate">{item.stage.name}</span>
                                {widthPx > 105 && (
                                  <span className="shrink-0 text-[10px] opacity-80 font-mono-num">
                                    {formatShortDate(item.stage.startDate)}-
                                    {formatShortDate(item.stage.endDate)}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* MOBILE VIEW: Vertical Project Timeline Bars */}
            <div className="md:hidden space-y-4">
              {mobileRows.length === 0 ? (
                <div className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-8 text-center space-y-2.5">
                  <p className="text-sm text-[#6E7278] dark:text-[#A2AFC2]">
                    {formatMonthLabel(selectedMonth.year, selectedMonth.month)} 沒有排程中的專案階段
                  </p>
                  <button
                    type="button"
                    onClick={() => setMonthOnlyMobile(false)}
                    className="px-3.5 py-2 rounded-xl bg-[#5CA6A8] text-white text-xs font-bold"
                  >
                    顯示所有月份
                  </button>
                </div>
              ) : (
                mobileRows.map(({ project, pStages, status }) => {
                  const datedStages = pStages.filter((s) => s.startDate || s.endDate);
                  const baseStages = datedStages.length > 0 ? datedStages : pStages.slice(0, 5);
                  const visibleStages = monthOnlyMobile
                    ? baseStages.filter((stage) => {
                        if (!stage.startDate && !stage.endDate) return false;
                        const sDay = parseIsoDay(stage.startDate || stage.endDate);
                        const eDay = Math.max(sDay, parseIsoDay(stage.endDate || stage.startDate));
                        return (
                          sDay <= selectedMonthRange.endDay &&
                          eDay >= selectedMonthRange.startDay
                        );
                      })
                    : baseStages;

                  return (
                    <section
                      key={project.id}
                      ref={(el) => {
                        mobileSectionRefs.current[project.id] = el;
                      }}
                      className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-4 shadow-sm scroll-mt-20"
                    >
                      <div className="flex items-start justify-between gap-2 pb-3 border-b border-black/6 dark:border-white/8">
                        <div className="min-w-0">
                          <h2 className="text-base font-bold truncate">{project.name}</h2>
                          <p className="mt-0.5 text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5" />
                            {project.plannedCompletionDate
                              ? `預定完成 ${project.plannedCompletionDate}`
                              : '未定完工日'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-bold text-[#5CA6A8] whitespace-nowrap">
                            {BUILDING_STATUS_LABELS[status]}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleProjectVisibility(project.id)}
                            aria-label={`隱藏專案 ${project.name}`}
                            title="隱藏此專案"
                            className="w-8 h-8 flex items-center justify-center rounded-lg text-[#6E7278] hover:bg-black/5 dark:hover:bg-white/10"
                          >
                            <EyeOff className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 relative pl-4 space-y-2.5 before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-0.5 before:bg-black/10 dark:before:bg-white/12">
                        {visibleStages.map((stage) => {
                          const overdue = isStageOverdue(stage, todayIso);
                          const inSelectedMonth =
                            Boolean(stage.startDate || stage.endDate) &&
                            parseIsoDay(stage.startDate || stage.endDate) <=
                              selectedMonthRange.endDay &&
                            Math.max(
                              parseIsoDay(stage.startDate || stage.endDate),
                              parseIsoDay(stage.endDate || stage.startDate),
                            ) >= selectedMonthRange.startDay;

                          const dotColor = overdue
                            ? 'bg-[#D1644B]'
                            : stage.status === 'completed'
                              ? 'bg-[#5CA6A8]'
                              : stage.status === 'active'
                                ? 'bg-[#E69C6C]'
                                : 'bg-[#C4CDD4] dark:bg-[#495B7A]';

                          return (
                            <button
                              key={stage.id}
                              type="button"
                              onClick={() => onSelectProjectStage(project.id, stage.id)}
                              className={`relative w-full text-left rounded-2xl px-3 py-2.5 transition-colors ${
                                inSelectedMonth
                                  ? 'bg-[#5CA6A8]/10 dark:bg-[#5CA6A8]/16 ring-1 ring-[#5CA6A8]/35'
                                  : 'bg-[#FAF9F6] dark:bg-[#1B2436]/75 hover:bg-black/4 dark:hover:bg-white/8'
                              }`}
                            >
                              <span
                                className={`absolute -left-[15px] top-4 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-[#232E42] ${dotColor}`}
                              />
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-sm font-semibold truncate">{stage.name}</span>
                                <span
                                  className={`text-[11px] font-semibold whitespace-nowrap ${
                                    overdue
                                      ? 'text-[#D1644B]'
                                      : stage.status === 'active'
                                        ? 'text-[#E69C6C]'
                                        : stage.status === 'completed'
                                          ? 'text-[#5CA6A8]'
                                          : 'text-[#6E7278] dark:text-[#A2AFC2]'
                                  }`}
                                >
                                  {overdue ? '已逾期' : STAGE_STATUS_TEXT[stage.status]}
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
                                {stage.startDate || '未排起日'} → {stage.endDate || '未排訖日'}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
