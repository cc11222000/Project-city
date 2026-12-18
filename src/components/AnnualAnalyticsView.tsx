import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  AnnualReview,
  AnnualSkill,
  NonProjectTask,
  Project,
  ProjectStage,
  ProjectTodo,
} from '../types/projectCity';
import {
  buildDefaultAnnualReview,
  computeAnnualAnalytics,
  extractYearFromDate,
  generateDeterministicSummary,
  getAvailableAnalyticsYears,
  RadarCategoryMetric,
} from '../domain/analyticsEngine';
import { formatHours } from '../domain/cityRules';

interface AnnualAnalyticsViewProps {
  projects: Project[];
  stages: ProjectStage[];
  todos: ProjectTodo[];
  nonProjectTasks: NonProjectTask[];
  annualReviews: AnnualReview[];
  todayIso: string;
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

function parseTagList(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[、,，\n]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  );
}

const RadarEffortChart: React.FC<{
  axes: RadarCategoryMetric[];
  useHours: boolean;
  activeKey: string | null;
  onSelectKey: (key: string | null) => void;
}> = ({ axes, useHours, activeKey, onSelectKey }) => {
  const cx = 180;
  const cy = 148;
  const maxR = 96;
  const count = axes.length;

  const rawValues = axes.map((a) => (useHours ? a.hours : a.taskCount));
  const maxVal = Math.max(1, ...rawValues);

  const angleFor = (idx: number) => -Math.PI / 2 + (idx * 2 * Math.PI) / count;
  const pointAt = (idx: number, ratio: number) => {
    const ang = angleFor(idx);
    return {
      x: cx + Math.cos(ang) * maxR * ratio,
      y: cy + Math.sin(ang) * maxR * ratio,
    };
  };

  const ringLevels = [0.25, 0.5, 0.75, 1];
  const dataPoints = axes.map((a, idx) => {
    const val = useHours ? a.hours : a.taskCount;
    const ratio = val > 0 ? Math.max(0.08, val / maxVal) : 0.04;
    return { ...pointAt(idx, ratio), axis: a };
  });

  const dataPath =
    dataPoints.map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ') +
    ' Z';

  return (
    <svg
      viewBox="0 0 360 300"
      className="w-full max-w-[360px] mx-auto select-none"
      role="img"
      aria-label="年度工作投入分布雷達圖"
    >
      {/* Concentric guide polygons */}
      {ringLevels.map((lvl) => {
        const pts = axes
          .map((_, idx) => {
            const p = pointAt(idx, lvl);
            return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
          })
          .join(' ');
        return (
          <polygon
            key={lvl}
            points={pts}
            fill="none"
            stroke="currentColor"
            strokeOpacity={lvl === 1 ? 0.18 : 0.1}
            strokeWidth={1}
          />
        );
      })}

      {/* Spoke lines */}
      {axes.map((a, idx) => {
        const outer = pointAt(idx, 1);
        const isActive = activeKey === a.key;
        return (
          <line
            key={a.key}
            x1={cx}
            y1={cy}
            x2={outer.x}
            y2={outer.y}
            stroke="currentColor"
            strokeOpacity={isActive ? 0.35 : 0.12}
            strokeWidth={isActive ? 1.5 : 1}
          />
        );
      })}

      {/* Filled effort polygon */}
      <path
        d={dataPath}
        fill="#5CA6A8"
        fillOpacity={0.24}
        stroke="#5CA6A8"
        strokeWidth={2.2}
        strokeLinejoin="round"
      />

      {/* Interactive vertices + axis labels */}
      {axes.map((a, idx) => {
        const pt = dataPoints[idx];
        const labelPt = pointAt(idx, 1.24);
        const isActive = activeKey === a.key;
        const textAnchor =
          Math.abs(labelPt.x - cx) < 12 ? 'middle' : labelPt.x > cx ? 'start' : 'end';

        return (
          <g
            key={a.key}
            className="cursor-pointer"
            onMouseEnter={() => onSelectKey(a.key)}
            onMouseLeave={() => onSelectKey(null)}
            onClick={() => onSelectKey(isActive ? null : a.key)}
          >
            <circle
              cx={pt.x}
              cy={pt.y}
              r={isActive ? 5.5 : 4}
              fill={isActive ? '#E69C6C' : '#5CA6A8'}
              stroke="#FFFFFF"
              strokeWidth={1.6}
            />
            <text
              x={labelPt.x}
              y={labelPt.y}
              textAnchor={textAnchor}
              dominantBaseline="middle"
              className={`text-[11px] font-semibold fill-current ${
                isActive ? 'opacity-100' : 'opacity-75'
              }`}
            >
              {a.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export const AnnualAnalyticsView: React.FC<AnnualAnalyticsViewProps> = ({
  projects,
  stages,
  todos,
  nonProjectTasks,
  annualReviews,
  todayIso,
  onSaveAnnualReview,
  onAddAnnualSkill,
  onUpdateAnnualSkill,
  onDeleteAnnualSkill,
}) => {
  const defaultYear = extractYearFromDate(todayIso) ?? 2026;
  const availableYears = useMemo(
    () =>
      getAvailableAnalyticsYears(
        projects,
        stages,
        todos,
        nonProjectTasks,
        annualReviews,
        todayIso,
      ),
    [annualReviews, nonProjectTasks, projects, stages, todayIso, todos],
  );

  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);

  const activeReview = useMemo<AnnualReview>(() => {
    const found = annualReviews.find((r) => r.year === selectedYear);
    if (found) return found;
    return buildDefaultAnnualReview(selectedYear, 'local');
  }, [annualReviews, selectedYear]);

  const analytics = useMemo(
    () =>
      computeAnnualAnalytics(
        selectedYear,
        projects,
        stages,
        todos,
        nonProjectTasks,
        activeReview,
      ),
    [activeReview, nonProjectTasks, projects, selectedYear, stages, todos],
  );

  const displaySummary = useMemo(
    () =>
      activeReview.summary.trim().length > 0
        ? activeReview.summary
        : generateDeterministicSummary(analytics, selectedYear),
    [activeReview.summary, analytics, selectedYear],
  );

  // Section 1: Summary edit state
  const [editingSummary, setEditingSummary] = useState(false);
  const [draftTitleLine, setDraftTitleLine] = useState(activeReview.titleLine);
  const [draftKeywords, setDraftKeywords] = useState(activeReview.keywords.join('、'));
  const [draftSummary, setDraftSummary] = useState(displaySummary);
  const [savingSummary, setSavingSummary] = useState(false);

  // Section 2: Expand deliverables breakdown
  const [showDeliverablesBreakdown, setShowDeliverablesBreakdown] = useState(false);

  // Section 3: Radar hover/select
  const [activeRadarKey, setActiveRadarKey] = useState<string | null>(null);

  // Section 4: Growth trend mode & Skills CRUD
  const [growthMode, setGrowthMode] = useState<'cumulative' | 'monthly'>('cumulative');
  const [showAddSkill, setShowAddSkill] = useState(false);
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillTargetXp, setNewSkillTargetXp] = useState('250');
  const [newSkillKeywords, setNewSkillKeywords] = useState('');
  const [addingSkill, setAddingSkill] = useState(false);

  const [editingSkillId, setEditingSkillId] = useState<string | null>(null);
  const [editSkillName, setEditSkillName] = useState('');
  const [editSkillTargetXp, setEditSkillTargetXp] = useState('250');
  const [editSkillKeywords, setEditSkillKeywords] = useState('');

  const [expandedSkillId, setExpandedSkillId] = useState<string | null>(null);

  const handleOpenEditSummary = () => {
    setDraftTitleLine(activeReview.titleLine);
    setDraftKeywords(activeReview.keywords.join('、'));
    setDraftSummary(displaySummary);
    setEditingSummary(true);
  };

  const handleSaveSummary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSummary) return;
    setSavingSummary(true);
    try {
      await onSaveAnnualReview(selectedYear, {
        titleLine: draftTitleLine.trim() || `${selectedYear} 年度工作總結｜設計師`,
        keywords: parseTagList(draftKeywords).slice(0, 12),
        summary: draftSummary.trim().slice(0, 1200),
      });
      setEditingSummary(false);
    } finally {
      setSavingSummary(false);
    }
  };

  const handleCreateSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSkillName.trim() || addingSkill) return;
    setAddingSkill(true);
    try {
      await onAddAnnualSkill(selectedYear, {
        name: newSkillName.trim(),
        keywords: parseTagList(newSkillKeywords),
        targetXp: Math.max(50, Math.min(10000, Math.round(Number(newSkillTargetXp) || 250))),
      });
      setNewSkillName('');
      setNewSkillTargetXp('250');
      setNewSkillKeywords('');
      setShowAddSkill(false);
    } finally {
      setAddingSkill(false);
    }
  };

  const handleStartEditSkill = (sk: AnnualSkill) => {
    setEditingSkillId(sk.id);
    setEditSkillName(sk.name);
    setEditSkillTargetXp(String(sk.targetXp));
    setEditSkillKeywords(sk.keywords.join('、'));
  };

  const handleSaveEditSkill = async (skillId: string) => {
    if (!editSkillName.trim()) return;
    await onUpdateAnnualSkill(selectedYear, skillId, {
      name: editSkillName.trim(),
      targetXp: Math.max(50, Math.min(10000, Math.round(Number(editSkillTargetXp) || 250))),
      keywords: parseTagList(editSkillKeywords),
    });
    setEditingSkillId(null);
  };

  const hasLoggedHours = analytics.totalLoggedHours > 0;
  const maxGrowthVal = Math.max(
    10,
    ...analytics.monthlyGrowth.map((m) => (growthMode === 'cumulative' ? m.cumulativeXp : m.xp)),
  );

  return (
    <div className="space-y-6">
      {/* Top Year Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
            回顧年度工作成果、工時投入分布、跨域支援與個人能力經驗值成長
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="analytics-year-select" className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
            分析年度
          </label>
          <select
            id="analytics-year-select"
            value={selectedYear}
            onChange={(e) => {
              setSelectedYear(Number(e.target.value));
              setEditingSummary(false);
              setShowDeliverablesBreakdown(false);
            }}
            className="h-9 px-3 rounded-xl bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/15 text-sm font-bold font-mono-num"
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y} 年度
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SECTION 1: 年度工作摘要 */}
      <section className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-5 md:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-bold tracking-wide text-[#5CA6A8]">01 · 年度工作摘要</p>
            {!editingSummary && (
              <h2 className="text-xl md:text-2xl font-extrabold tracking-tight">
                {activeReview.titleLine}
              </h2>
            )}
          </div>
          {!editingSummary && (
            <button
              type="button"
              onClick={handleOpenEditSummary}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-black/10 dark:border-white/15 text-xs font-semibold hover:border-[#5CA6A8] transition-colors whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              編輯摘要
            </button>
          )}
        </div>

        {editingSummary ? (
          <form onSubmit={handleSaveSummary} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1 text-[#6E7278] dark:text-[#A2AFC2]">
                年度與姓名／職稱
              </label>
              <input
                type="text"
                value={draftTitleLine}
                onChange={(e) => setDraftTitleLine(e.target.value)}
                maxLength={120}
                placeholder={`${selectedYear} 年度工作總結｜設計師`}
                className="w-full rounded-xl border border-black/12 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-2 text-sm font-bold"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-[#6E7278] dark:text-[#A2AFC2]">
                年度工作關鍵字（以頓號「、」或逗號分隔）
              </label>
              <input
                type="text"
                value={draftKeywords}
                onChange={(e) => setDraftKeywords(e.target.value)}
                placeholder="介面設計、視覺整合、專案推進"
                className="w-full rounded-xl border border-black/12 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
                  年度總結（建議 2～3 句）
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDraftSummary(generateDeterministicSummary(analytics, selectedYear))
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#5CA6A8] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  依今年紀錄帶入草稿
                </button>
              </div>
              <textarea
                value={draftSummary}
                onChange={(e) => setDraftSummary(e.target.value)}
                rows={3}
                maxLength={1200}
                placeholder="以 2～3 句說明今年主要負責的工作、代表成果與成長..."
                className="w-full rounded-xl border border-black/12 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-2.5 text-sm leading-relaxed resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingSummary(false)}
                className="px-3.5 py-2 rounded-xl border border-black/12 dark:border-white/15 text-xs font-semibold"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={savingSummary}
                className="px-4 py-2 rounded-xl bg-[#5CA6A8] text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
              >
                {savingSummary ? '儲存中...' : '儲存年度摘要'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs">
              <span className="font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
                年度工作關鍵字
              </span>
              <span className="font-semibold text-[#2B2D2F] dark:text-[#F3F5F8]">
                {activeReview.keywords.length > 0
                  ? activeReview.keywords.join('、')
                  : '尚未設定關鍵字'}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[#2B2D2F]/90 dark:text-[#E5EAF2]/90">
              {displaySummary}
            </p>
          </div>
        )}
      </section>

      {/* SECTION 2: 年度成果總覽 (6 KPI Cards + Expandable Deliverables Breakdown) */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-bold">
            <span className="text-[#5CA6A8] mr-1.5">02</span>
            年度成果總覽
          </h3>
          <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
            {selectedYear}-01-01 至 {selectedYear}-12-31
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Card 1: 參與專案數 */}
          <div className="rounded-2xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-4 flex flex-col justify-between">
            <span className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
              參與專案數
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl md:text-3xl font-extrabold font-mono-num">
                {analytics.participatedProjectsCount}
              </span>
              <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">個專案</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#6E7278] dark:text-[#A2AFC2] truncate">
              {analytics.participatedProjectNames.length > 0
                ? analytics.participatedProjectNames.slice(0, 2).join('、') +
                  (analytics.participatedProjectNames.length > 2 ? ' 等' : '')
                : '含跨年度實際投入專案'}
            </p>
          </div>

          {/* Card 2: 完成專案數 */}
          <div className="rounded-2xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-4 flex flex-col justify-between">
            <span className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
              完成專案數
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl md:text-3xl font-extrabold font-mono-num text-[#5CA6A8]">
                {analytics.completedProjectsCount}
              </span>
              <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">件結案</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#6E7278] dark:text-[#A2AFC2] truncate">
              {analytics.completedProjectNames.length > 0
                ? analytics.completedProjectNames.join('、')
                : '年度內完成結案之專案'}
            </p>
          </div>

          {/* Card 3: 設計交付件數 (Clickable to Expand Types) */}
          <button
            type="button"
            onClick={() => setShowDeliverablesBreakdown((v) => !v)}
            className={`text-left rounded-2xl bg-white dark:bg-[#232E42] border p-4 flex flex-col justify-between transition-colors ${
              showDeliverablesBreakdown
                ? 'border-[#5CA6A8]'
                : 'border-black/8 dark:border-white/10 hover:border-[#5CA6A8]'
            }`}
          >
            <div className="flex items-center justify-between w-full">
              <span className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
                設計交付件數
              </span>
              {showDeliverablesBreakdown ? (
                <ChevronUp className="w-4 h-4 text-[#5CA6A8]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#6E7278]" />
              )}
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl md:text-3xl font-extrabold font-mono-num">
                {analytics.deliverablesCount}
              </span>
              <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">件成果</span>
            </div>
            <p className="mt-1.5 text-[11px] font-semibold text-[#5CA6A8]">
              {showDeliverablesBreakdown ? '收合交付類型明細' : '點此展開查看類型'}
            </p>
          </button>

          {/* Card 4: 完成工作數 */}
          <div className="rounded-2xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-4 flex flex-col justify-between">
            <span className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
              完成工作數
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl md:text-3xl font-extrabold font-mono-num">
                {analytics.completedWorkCount}
              </span>
              <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">項待辦</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
              專案 {analytics.projectCompletedCount} · 非專案 {analytics.nonProjectSupportCount}
            </p>
          </div>

          {/* Card 5: 累計投入工時 */}
          <div className="rounded-2xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-4 flex flex-col justify-between">
            <span className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
              累計投入工時
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl md:text-3xl font-extrabold font-mono-num text-[#E69C6C]">
                {formatHours(analytics.totalLoggedHours)}
              </span>
              <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">HR</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
              年度內已記錄實際工時
            </p>
          </div>

          {/* Card 6: 非專案支援數 */}
          <div className="rounded-2xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-4 flex flex-col justify-between">
            <span className="text-xs font-semibold text-[#6E7278] dark:text-[#A2AFC2]">
              非專案支援數
            </span>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-2xl md:text-3xl font-extrabold font-mono-num text-[#8FA97F]">
                {analytics.nonProjectSupportCount}
              </span>
              <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">項支援</span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
              平面、展覽素材與跨域協助
            </p>
          </div>
        </div>

        {/* Expandable Deliverable Types Breakdown */}
        {showDeliverablesBreakdown && (
          <div className="rounded-2xl bg-white dark:bg-[#232E42] border border-[#5CA6A8]/40 p-4 md:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold">設計交付成果類型明細（共 {analytics.deliverablesCount} 件）</h4>
              <button
                type="button"
                onClick={() => setShowDeliverablesBreakdown(false)}
                className="text-xs text-[#6E7278] hover:text-[#2B2D2F] dark:hover:text-white"
              >
                收合
              </button>
            </div>

            {analytics.deliverableGroups.length === 0 ? (
              <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                {selectedYear} 年度尚未記錄含「交付成果」說明的已完成工作。
              </p>
            ) : (
              <div className="space-y-4">
                {analytics.deliverableGroups.map((group) => (
                  <div key={group.type} className="space-y-2">
                    <div className="flex items-baseline justify-between border-b border-black/6 dark:border-white/8 pb-1.5">
                      <span className="text-xs font-bold text-[#5CA6A8]">{group.type}</span>
                      <span className="text-xs font-mono-num text-[#6E7278] dark:text-[#A2AFC2]">
                        {group.count} 件
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {group.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold">{item.title}</span>
                            <span className="text-[#6E7278] dark:text-[#A2AFC2]">
                              {' '}
                              · {item.deliverable}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono-num text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                            {item.sourceLabel} · {item.date}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* SECTION 3: 年度工作投入分布｜雷達圖 */}
      <section className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs font-bold tracking-wide text-[#5CA6A8]">
              03 · 年度工作投入分布｜雷達圖
            </p>
            <h3 className="mt-0.5 text-base font-bold">各類型工作實際投入比重</h3>
          </div>
          <span className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
            {hasLoggedHours
              ? `依實際記錄工時（共 ${formatHours(analytics.totalLoggedHours)} HR）計算`
              : '尚未填寫工時，暫以完成件數呈現'}
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-6">
            <RadarEffortChart
              axes={analytics.radarAxes}
              useHours={hasLoggedHours}
              activeKey={activeRadarKey}
              onSelectKey={setActiveRadarKey}
            />
          </div>

          <div className="lg:col-span-6 space-y-2.5">
            {analytics.radarAxes.map((axis) => {
              const isActive = activeRadarKey === axis.key;
              return (
                <div
                  key={axis.key}
                  onMouseEnter={() => setActiveRadarKey(axis.key)}
                  onMouseLeave={() => setActiveRadarKey(null)}
                  className={`rounded-xl px-3 py-2 transition-colors ${
                    isActive
                      ? 'bg-[#5CA6A8]/10'
                      : 'bg-[#FAF9F6] dark:bg-[#1B2436]/60'
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="font-bold">{axis.label}</span>
                    <div className="flex items-baseline gap-2.5 font-mono-num">
                      <span className="text-[#6E7278] dark:text-[#A2AFC2]">
                        {axis.taskCount} 項
                      </span>
                      <span className="font-bold text-[#2B2D2F] dark:text-[#F3F5F8]">
                        {formatHours(axis.hours)} HR
                      </span>
                      <span className="w-9 text-right font-bold text-[#5CA6A8]">
                        {axis.percentage}%
                      </span>
                    </div>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full rounded-full bg-black/6 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#5CA6A8] transition-all duration-300"
                      style={{ width: `${Math.max(axis.percentage > 0 ? 4 : 0, axis.percentage)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 4: 年度能力總結 (Custom Skills, XP Growth Curve & Progression) */}
      <section className="rounded-3xl bg-white dark:bg-[#232E42] border border-black/8 dark:border-white/10 p-5 md:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold tracking-wide text-[#5CA6A8]">04 · 年度能力總結</p>
            <h3 className="mt-0.5 text-base font-bold">
              年初自訂能力目標與全年經驗值成長
            </h3>
            <p className="mt-0.5 text-xs text-[#6E7278] dark:text-[#A2AFC2]">
              年度累計{' '}
              <span className="font-mono-num font-bold text-[#2B2D2F] dark:text-white">
                {analytics.totalAnnualXp} EXP
              </span>{' '}
              · 完成工作自動累積經驗值並跳出提示（基礎 +20 EXP，每記錄 1 小時 +10 EXP）
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddSkill((v) => !v)}
            className="shrink-0 inline-flex items-center justify-center gap-1.5 h-10 px-3.5 rounded-xl bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white text-xs font-bold hover:opacity-95 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            新增年度能力
          </button>
        </div>

        {/* Add New Skill Inline Form */}
        {showAddSkill && (
          <form
            onSubmit={handleCreateSkill}
            className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] border border-black/10 dark:border-white/12 p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">定義 {selectedYear} 年度新能力項目</span>
              <button
                type="button"
                onClick={() => setShowAddSkill(false)}
                className="text-xs text-[#6E7278]"
              >
                取消
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold mb-1 text-[#6E7278] dark:text-[#A2AFC2]">
                  能力名稱
                </label>
                <input
                  type="text"
                  value={newSkillName}
                  onChange={(e) => setNewSkillName(e.target.value)}
                  placeholder="例如：動態設計與影音敘事"
                  maxLength={60}
                  required
                  className="w-full rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold mb-1 text-[#6E7278] dark:text-[#A2AFC2]">
                  年度目標經驗值 (EXP)
                </label>
                <input
                  type="number"
                  min={50}
                  max={10000}
                  step={50}
                  value={newSkillTargetXp}
                  onChange={(e) => setNewSkillTargetXp(e.target.value)}
                  className="w-full rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-2 text-sm font-mono-num"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold mb-1 text-[#6E7278] dark:text-[#A2AFC2]">
                自動對應關鍵字（選填，以頓號或逗號分隔；完成含關鍵字的工作會自動獲得此能力 EXP）
              </label>
              <input
                type="text"
                value={newSkillKeywords}
                onChange={(e) => setNewSkillKeywords(e.target.value)}
                placeholder="例如：動畫、剪輯、片頭、Motion"
                className="w-full rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={addingSkill}
                className="px-4 py-2 rounded-xl bg-[#5CA6A8] text-white text-xs font-bold hover:opacity-95 disabled:opacity-50"
              >
                {addingSkill ? '新增中...' : '確認加入年度能力'}
              </button>
            </div>
          </form>
        )}

        {/* Monthly Growth Trajectory Chart */}
        <div className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436]/70 border border-black/6 dark:border-white/8 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold">
              <TrendingUp className="w-4 h-4 text-[#5CA6A8]" />
              <span>年度經驗值成長變化（1 月 – 12 月）</span>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => setGrowthMode('cumulative')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                  growthMode === 'cumulative'
                    ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white'
                    : 'text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8'
                }`}
              >
                累計成長
              </button>
              <button
                type="button"
                onClick={() => setGrowthMode('monthly')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                  growthMode === 'monthly'
                    ? 'bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white'
                    : 'text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/8'
                }`}
              >
                每月新增
              </button>
            </div>
          </div>

          <div className="grid grid-cols-12 gap-1.5 items-end h-28 pt-3">
            {analytics.monthlyGrowth.map((m) => {
              const val = growthMode === 'cumulative' ? m.cumulativeXp : m.xp;
              const heightPct = val > 0 ? Math.max(8, Math.round((val / maxGrowthVal) * 100)) : 3;
              return (
                <div
                  key={m.month}
                  className="h-full flex flex-col items-center justify-end gap-1 group"
                  title={`${m.label}：本月 +${m.xp} EXP（累計 ${m.cumulativeXp} EXP · 完成 ${m.completedCount} 項）`}
                >
                  <span className="text-[10px] font-mono-num text-[#6E7278] dark:text-[#A2AFC2] opacity-0 group-hover:opacity-100 transition-opacity leading-none">
                    {val > 0 ? val : ''}
                  </span>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-md transition-all duration-300 ${
                        val > 0
                          ? growthMode === 'cumulative'
                            ? 'bg-[#5CA6A8]'
                            : 'bg-[#E69C6C]'
                          : 'bg-black/8 dark:bg-white/10'
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono-num text-[#6E7278] dark:text-[#A2AFC2]">
                    {m.month}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* User-Defined Annual Skill Progress List */}
        {analytics.skillProgress.length === 0 ? (
          <div className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436]/60 p-8 text-center text-xs text-[#6E7278] dark:text-[#A2AFC2]">
            尚未設定 {selectedYear} 年度能力項目，點選右上角「新增年度能力」建立你的成長目標。
          </div>
        ) : (
          <div className="space-y-3">
            {analytics.skillProgress.map((item) => {
              const isEditing = editingSkillId === item.skill.id;
              const isExpanded = expandedSkillId === item.skill.id;
              const achieved = item.targetProgressPct >= 100;

              return (
                <div
                  key={item.skill.id}
                  className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436]/60 border border-black/6 dark:border-white/10 p-4 space-y-2.5"
                >
                  {isEditing ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={editSkillName}
                          onChange={(e) => setEditSkillName(e.target.value)}
                          maxLength={60}
                          className="sm:col-span-2 rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-1.5 text-sm font-semibold"
                        />
                        <input
                          type="number"
                          min={50}
                          max={10000}
                          step={50}
                          value={editSkillTargetXp}
                          onChange={(e) => setEditSkillTargetXp(e.target.value)}
                          className="rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-1.5 text-sm font-mono-num"
                        />
                      </div>
                      <input
                        type="text"
                        value={editSkillKeywords}
                        onChange={(e) => setEditSkillKeywords(e.target.value)}
                        placeholder="自動對應關鍵字（以頓號或逗號分隔）"
                        className="w-full rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/15 px-3 py-1.5 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingSkillId(null)}
                          className="px-3 py-1.5 rounded-lg border border-black/12 dark:border-white/15 text-xs"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEditSkill(item.skill.id)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#5CA6A8] text-white text-xs font-bold"
                        >
                          儲存
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h4 className="text-sm font-bold">{item.skill.name}</h4>
                          <span className="text-xs font-mono-num font-bold text-[#5CA6A8]">
                            Lv.{item.level}
                          </span>
                          <span className="text-xs font-mono-num text-[#6E7278] dark:text-[#A2AFC2]">
                            · {item.totalXp} / {item.skill.targetXp} EXP（{item.targetProgressPct}%）
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSkillId(isExpanded ? null : item.skill.id)
                            }
                            className="text-[#5CA6A8] font-semibold hover:underline"
                          >
                            {isExpanded ? '收合紀錄' : `成長紀錄（${item.matchedCount}）`}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartEditSkill(item.skill)}
                            className="p-1 text-[#6E7278] hover:text-[#2B2D2F] dark:hover:text-white"
                            aria-label={`編輯 ${item.skill.name}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteAnnualSkill(selectedYear, item.skill.id)}
                            className="p-1 text-[#6E7278] hover:text-[#D1644B]"
                            aria-label={`移除 ${item.skill.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Target Progress Bar */}
                      <div className="h-2 w-full rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            achieved ? 'bg-[#8FA97F]' : 'bg-[#5CA6A8]'
                          }`}
                          style={{ width: `${Math.max(item.totalXp > 0 ? 4 : 0, item.targetProgressPct)}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                        <span className="truncate max-w-full">
                          對應關鍵字：
                          {item.skill.keywords.length > 0
                            ? item.skill.keywords.slice(0, 6).join('、') +
                              (item.skill.keywords.length > 6 ? ' 等' : '')
                            : '手動指定'}
                        </span>
                        <span className="font-mono-num shrink-0">
                          距下一級還需 {item.levelSpanXp - item.levelProgressXp} EXP
                        </span>
                      </div>

                      {/* Expandable Contribution History */}
                      {isExpanded && (
                        <div className="pt-2.5 mt-1 border-t border-black/8 dark:border-white/10 space-y-1.5">
                          {item.contributions.length === 0 ? (
                            <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                              {selectedYear} 年度尚未有對應到此能力的已完成工作。
                            </p>
                          ) : (
                            item.contributions.map((c) => (
                              <div
                                key={`${item.skill.id}_${c.id}`}
                                className="flex items-baseline justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 truncate">
                                  <span className="font-semibold">{c.title}</span>
                                  <span className="text-[#6E7278] dark:text-[#A2AFC2]">
                                    {' '}
                                    · {c.sourceLabel}
                                  </span>
                                </div>
                                <div className="shrink-0 flex items-baseline gap-2 font-mono-num">
                                  <span className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                                    {c.date}
                                  </span>
                                  <span className="font-bold text-[#5CA6A8]">+{c.xp} EXP</span>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
