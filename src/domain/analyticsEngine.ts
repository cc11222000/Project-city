import {
  AnnualReview,
  AnnualSkill,
  NonProjectTask,
  Project,
  ProjectStage,
  ProjectTodo,
  StageRole,
} from '../types/projectCity';
import { formatHours, getEffectiveBuildingStatus } from './cityRules';

export interface DeliverableItemRecord {
  id: string;
  title: string;
  deliverable: string;
  sourceLabel: string;
  date: string;
  type: string;
}

export interface DeliverableTypeGroup {
  type: string;
  count: number;
  items: DeliverableItemRecord[];
}

export interface RadarCategoryMetric {
  key: string;
  label: string;
  hours: number;
  taskCount: number;
  percentage: number;
}

export interface SkillContributionItem {
  id: string;
  title: string;
  sourceLabel: string;
  xp: number;
  date: string;
}

export interface SkillProgressMetric {
  skill: AnnualSkill;
  totalXp: number;
  level: number;
  levelProgressXp: number;
  levelSpanXp: number;
  targetProgressPct: number;
  matchedCount: number;
  monthlyXp: number[]; // 12 entries for Jan..Dec
  contributions: SkillContributionItem[];
}

export interface MonthlyGrowthPoint {
  month: number; // 1..12
  label: string;
  xp: number;
  cumulativeXp: number;
  hours: number;
  completedCount: number;
}

export interface AnnualAnalyticsResult {
  year: number;
  participatedProjectsCount: number;
  participatedProjectNames: string[];
  completedProjectsCount: number;
  completedProjectNames: string[];
  deliverablesCount: number;
  deliverableGroups: DeliverableTypeGroup[];
  completedWorkCount: number;
  projectCompletedCount: number;
  totalLoggedHours: number;
  nonProjectSupportCount: number;
  radarAxes: RadarCategoryMetric[];
  skillProgress: SkillProgressMetric[];
  monthlyGrowth: MonthlyGrowthPoint[];
  totalAnnualXp: number;
}

export const DEFAULT_STARTER_SKILLS: AnnualSkill[] = [
  {
    id: 'skill_uiux',
    name: '介面設計與體驗規劃',
    keywords: ['介面', 'UI', 'UX', 'Wireframe', 'Figma', '網站', '改版', '系統', '入口', '響應', '表單', '切版', '需求'],
    targetXp: 300,
  },
  {
    id: 'skill_visual',
    name: '視覺整合與平面設計',
    keywords: ['平面', '視覺', '海報', '印刷', '品牌', '社群', '圖卡', '主視覺', '展板', '設計', 'Logo'],
    targetXp: 250,
  },
  {
    id: 'skill_project',
    name: '專案推進與品質驗收',
    keywords: ['測試', '驗收', '報竣', '竣工', '結案', '追蹤', '修正', '前後端', '製作', '規格', '維護', '除錯'],
    targetXp: 250,
  },
  {
    id: 'skill_training',
    name: '教育訓練與溝通簡報',
    keywords: ['教育訓練', '簡報', '手冊', '提案', '訪談', '確認', '會議', '文件', '說明', '教材'],
    targetXp: 200,
  },
  {
    id: 'skill_cross',
    name: '影音動態與跨域支援',
    keywords: ['展覽', '影片', '剪輯', '動態', '音效', '宣傳', '素材', '協助', '支援', '活動', '多媒體'],
    targetXp: 200,
  },
];

export function buildDefaultAnnualReview(year: number, ownerUid: string): AnnualReview {
  return {
    id: String(year),
    ownerUid,
    year,
    titleLine: `${year} 年度工作總結｜設計師`,
    keywords: ['介面設計', '視覺整合', '專案推進'],
    summary: '',
    skills: DEFAULT_STARTER_SKILLS.map((s) => ({ ...s, keywords: [...s.keywords] })),
  };
}

export function extractYearFromDate(dateStr?: string | null): number | null {
  if (!dateStr || dateStr.length < 4) return null;
  const parsed = Number(dateStr.slice(0, 4));
  return Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : null;
}

export function extractMonthIndexFromDate(dateStr?: string | null): number | null {
  if (!dateStr || dateStr.length < 7) return null;
  const parsed = Number(dateStr.slice(5, 7));
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed - 1 : null;
}

function getEffectiveItemDate(completedAt: string | null, dueDate: string): string {
  if (completedAt && completedAt.length >= 10) return completedAt.slice(0, 10);
  if (dueDate && dueDate.length >= 10) return dueDate.slice(0, 10);
  return '';
}

export function getAvailableAnalyticsYears(
  projects: Project[],
  stages: ProjectStage[],
  todos: ProjectTodo[],
  nonProjectTasks: NonProjectTask[],
  annualReviews: AnnualReview[],
  todayIso: string,
): number[] {
  const yearSet = new Set<number>();
  const currentYear = extractYearFromDate(todayIso) ?? new Date().getFullYear();
  yearSet.add(currentYear);

  for (const r of annualReviews) {
    if (r.year >= 2000 && r.year <= 2100) yearSet.add(r.year);
  }
  for (const p of projects) {
    const y = extractYearFromDate(p.plannedCompletionDate);
    if (y) yearSet.add(y);
  }
  for (const s of stages) {
    const y1 = extractYearFromDate(s.startDate);
    const y2 = extractYearFromDate(s.endDate);
    if (y1) yearSet.add(y1);
    if (y2) yearSet.add(y2);
  }
  for (const t of todos) {
    const y1 = extractYearFromDate(t.completedAt);
    const y2 = extractYearFromDate(t.dueDate);
    if (y1) yearSet.add(y1);
    if (y2) yearSet.add(y2);
  }
  for (const n of nonProjectTasks) {
    const y1 = extractYearFromDate(n.completedAt);
    const y2 = extractYearFromDate(n.dueDate);
    if (y1) yearSet.add(y1);
    if (y2) yearSet.add(y2);
  }

  return Array.from(yearSet).sort((a, b) => b - a);
}

/**
 * Classifies a deliverable text + title/category into a clear deliverable type bucket.
 */
export function classifyDeliverableType(
  deliverable: string,
  title: string,
  context: string,
): string {
  const text = `${deliverable} ${title} ${context}`.toLowerCase();
  if (/(figma|ui|ux|wireframe|介面|原型|頁面|網站|系統|版型|元件|mockup|設計稿)/.test(text)) {
    return '介面與互動設計';
  }
  if (/(影片|剪輯|mp4|動態|動畫|片頭|展覽片|影音|reel|motion)/.test(text)) {
    return '影音與動態素材';
  }
  if (/(海報|印刷|主視覺|平面|圖卡|banner|社群|展板|dm|視覺|brand|品牌|logo)/.test(text)) {
    return '平面與視覺素材';
  }
  if (/(簡報|手冊|pdf|ppt|文件|報告|規格|會議|教育訓練|教材|指南)/.test(text)) {
    return '簡報與文件手冊';
  }
  if (/(測試|清冊|驗收|程式|切版|部署|修正|上線|結案)/.test(text)) {
    return '測試與交付驗收';
  }
  return '其他交付成果';
}

const RADAR_BUCKETS: { key: string; label: string }[] = [
  { key: 'planning_ui', label: '介面與需求規劃' },
  { key: 'production_qa', label: '製作與測試驗收' },
  { key: 'training_close', label: '教育訓練與結案' },
  { key: 'graphic_brand', label: '平面與品牌視覺' },
  { key: 'video_expo', label: '展覽影音素材' },
  { key: 'cross_support', label: '維運與跨域支援' },
];

export function mapTodoToRadarBucket(stageName: string, stageRole?: StageRole, title = ''): string {
  const text = `${stageName} ${title}`.toLowerCase();
  if (stageRole === 'training' || /(教育訓練|結案|簡報|手冊)/.test(text)) {
    return 'training_close';
  }
  if (stageRole === 'maintenance' || /(維護|報修|支援|提案)/.test(text)) {
    return 'cross_support';
  }
  if (stageRole === 'planning' || /(需求|訪談|功能確認|介面|ui|ux|設計)/.test(text)) {
    return 'planning_ui';
  }
  if (stageRole === 'production' || /(前後端|製作|測試|報竣|竣工|修改)/.test(text)) {
    return 'production_qa';
  }
  return 'cross_support';
}

export function mapNonProjectToRadarBucket(category: string, title = ''): string {
  const text = `${category} ${title}`.toLowerCase();
  if (/(影片|剪輯|展覽|動態|影音)/.test(text)) return 'video_expo';
  if (/(平面|品牌|海報|視覺|印刷|圖卡)/.test(text)) return 'graphic_brand';
  if (/(介面|ui|ux|網站)/.test(text)) return 'planning_ui';
  if (/(簡報|提案|教育訓練|手冊)/.test(text)) return 'training_close';
  return 'cross_support';
}

/**
 * Deterministic XP formula:
 * Base +20 XP for completing a task, plus +10 XP per logged hour (or +10 default if hours not yet filled).
 */
export function computeWorkItemXp(hoursLogged: number | null): number {
  const effectiveHours = typeof hoursLogged === 'number' && hoursLogged >= 0 ? hoursLogged : 1;
  return Math.max(15, Math.round(20 + effectiveHours * 10));
}

export function computeSkillLevel(totalXp: number): {
  level: number;
  levelProgressXp: number;
  levelSpanXp: number;
} {
  // Smooth level curve: Lv.1 = 0..99, Lv.2 = 100..219, Lv.3 = 220..359, etc.
  let level = 1;
  let remaining = Math.max(0, totalXp);
  let span = 100;
  while (remaining >= span && level < 99) {
    remaining -= span;
    level += 1;
    span = 100 + (level - 1) * 20;
  }
  return {
    level,
    levelProgressXp: remaining,
    levelSpanXp: span,
  };
}

export interface TaskSkillMatchResult {
  matchedSkills: AnnualSkill[];
  xpPerSkill: number;
  totalXp: number;
}

const CATEGORY_SEMANTIC_CLUSTERS: {
  skillHints: RegExp;
  categoryTerms: RegExp;
}[] = [
  {
    skillHints: /(介面|ui|ux|體驗|網站|系統)/i,
    categoryTerms: /(介面|ui|ux|wireframe|figma|網頁|網站|app|系統|切版|互動|體驗|改版|元件|原型)/i,
  },
  {
    skillHints: /(視覺|平面|品牌|美編|海報)/i,
    categoryTerms: /(平面|視覺|海報|印刷|品牌|logo|圖卡|主視覺|展板|dm|文宣|社群|包裝|插畫|美編|排版)/i,
  },
  {
    skillHints: /(專案|品質|驗收|推進|管理|開發)/i,
    categoryTerms: /(專案|測試|驗收|報竣|竣工|結案|排程|追蹤|規格|維運|維護|除錯|上線|管理|進度|工程)/i,
  },
  {
    skillHints: /(教育|訓練|溝通|簡報|提案|企劃)/i,
    categoryTerms: /(教育|訓練|簡報|提案|手冊|訪談|會議|溝通|商洽|交流|演講|主持|說明|文件|企劃|報告|顧問)/i,
  },
  {
    skillHints: /(影音|動態|跨域|支援|活動|展覽)/i,
    categoryTerms: /(展覽|影片|剪輯|動態|影音|攝影|活動|宣傳|支援|協助|跨部門|跨域|多媒體|動畫|音效|攤位|佈展|新創)/i,
  },
];

/**
 * Resolves which user-defined annual skills receive XP when a task is completed.
 * Priority:
 * 1. Explicit `skillIds` tagged on the item (filtered to existing skills).
 * 2. Category-first deterministic matching against each skill's `name`, `keywords`, and semantic category clusters.
 * 3. Title/deliverable/context keyword matching.
 * 4. Fallback to first defined skill if user has skills configured, so every completed task rewards visible growth.
 */
export function resolveTaskSkillAward(
  item: {
    title: string;
    deliverable: string;
    category?: string;
    hoursLogged: number | null;
    skillIds?: string[];
  },
  contextText: string,
  skills: AnnualSkill[],
): TaskSkillMatchResult {
  const totalXp = computeWorkItemXp(item.hoursLogged);
  if (skills.length === 0) {
    return { matchedSkills: [], xpPerSkill: 0, totalXp };
  }

  const skillMap = new Map(skills.map((s) => [s.id, s]));
  const explicit = (item.skillIds ?? [])
    .map((id) => skillMap.get(id))
    .filter((s): s is AnnualSkill => Boolean(s));

  if (explicit.length > 0) {
    const xpPerSkill = Math.max(10, Math.round(totalXp / explicit.length));
    return { matchedSkills: explicit, xpPerSkill, totalXp };
  }

  const categoryLower = (item.category ?? '').trim().toLowerCase();
  const detailText = `${item.title} ${item.deliverable} ${contextText}`.toLowerCase();
  const scored: { skill: AnnualSkill; score: number }[] = [];

  for (const skill of skills) {
    let score = 0;
    const skillNameLower = skill.name.toLowerCase();
    const skillProfileText = `${skill.name} ${skill.keywords.join(' ')}`;

    // 1. Primary weight: direct match against the task's Category
    if (categoryLower.length >= 2) {
      if (skillNameLower.includes(categoryLower) || categoryLower.includes(skillNameLower)) {
        score += 8;
      }
      for (const kw of skill.keywords) {
        const clean = kw.trim().toLowerCase();
        if (!clean) continue;
        if (categoryLower.includes(clean) || (clean.length >= 2 && clean.includes(categoryLower))) {
          score += 6;
        }
      }
      // Semantic cluster match for category (handles custom categories like 活動支援, 商洽交流, 社群經營)
      for (const cluster of CATEGORY_SEMANTIC_CLUSTERS) {
        if (cluster.skillHints.test(skillProfileText) && cluster.categoryTerms.test(categoryLower)) {
          score += 5;
        }
      }
    }

    // 2. Secondary weight: title, deliverable, and project/stage context
    if (skillNameLower.length >= 2 && detailText.includes(skillNameLower)) {
      score += 4;
    }
    for (const kw of skill.keywords) {
      const clean = kw.trim().toLowerCase();
      if (!clean) continue;
      if (detailText.includes(clean)) {
        score += clean.length >= 3 ? 3 : 2;
      }
    }
    for (const cluster of CATEGORY_SEMANTIC_CLUSTERS) {
      if (cluster.skillHints.test(skillProfileText) && cluster.categoryTerms.test(detailText)) {
        score += 1.5;
      }
    }

    if (score > 0) {
      scored.push({ skill, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const chosen =
    scored.length > 0
      ? scored
          .slice(0, 2)
          .filter((entry, idx) => idx === 0 || entry.score >= scored[0].score * 0.72)
          .map((e) => e.skill)
      : [skills[0]];

  const xpPerSkill = Math.max(10, Math.round(totalXp / chosen.length));
  return { matchedSkills: chosen, xpPerSkill, totalXp };
}

export function formatSkillAwardToast(
  prefix: string,
  award: TaskSkillMatchResult,
): string {
  if (award.matchedSkills.length === 0) return prefix;
  const skillSummary = award.matchedSkills
    .map((s) => `「${s.name}」+${award.xpPerSkill} EXP`)
    .join('、');
  return `${prefix} · 獲得 ${skillSummary}`;
}

export function generateDeterministicSummary(
  analytics: AnnualAnalyticsResult,
  year: number,
): string {
  const topRadar = [...analytics.radarAxes]
    .filter((a) => a.hours > 0 || a.taskCount > 0)
    .sort((a, b) => b.hours - a.hours || b.taskCount - a.taskCount)
    .slice(0, 2)
    .map((a) => a.label);

  const topSkill = [...analytics.skillProgress]
    .filter((s) => s.totalXp > 0)
    .sort((a, b) => b.totalXp - a.totalXp)[0];

  if (analytics.completedWorkCount === 0 && analytics.participatedProjectsCount === 0) {
    return `${year} 年度尚未累積已完成的工作紀錄。完成專案待辦或非專案任務並記錄工時後，這裡會自動整理年度投入方向、代表交付成果與能力成長重點。`;
  }

  const focusText =
    topRadar.length > 0 ? `主要投入於${topRadar.join('與')}` : '跨足多項設計與專案執行工作';

  const sentence1 = `${year} 年度共參與 ${analytics.participatedProjectsCount} 個專案（完成結案 ${analytics.completedProjectsCount} 件），並支援 ${analytics.nonProjectSupportCount} 項非專案任務，${focusText}。`;

  const sentence2 = `全年累計完成 ${analytics.completedWorkCount} 項工作、產出 ${analytics.deliverablesCount} 件具體交付成果，總投入工時達 ${formatHours(analytics.totalLoggedHours)} 小時。`;

  const sentence3 = topSkill
    ? `在專業成長方面，「${topSkill.skill.name}」累積達 ${topSkill.totalXp} EXP（Lv.${topSkill.level}），成為今年最顯著的核心能力進展。`
    : `透過穩定的專案推進與跨域支援，持續累積設計整合與實務交付經驗。`;

  return `${sentence1}${sentence2}${sentence3}`;
}

function stageOverlapsYear(stage: ProjectStage, year: number): boolean {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  if (stage.startDate && stage.endDate) {
    return stage.startDate <= yearEnd && stage.endDate >= yearStart;
  }
  const yStart = extractYearFromDate(stage.startDate);
  const yEnd = extractYearFromDate(stage.endDate);
  return yStart === year || yEnd === year;
}

export function computeAnnualAnalytics(
  year: number,
  projects: Project[],
  stages: ProjectStage[],
  todos: ProjectTodo[],
  nonProjectTasks: NonProjectTask[],
  review: AnnualReview,
): AnnualAnalyticsResult {
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const stageMap = new Map(stages.map((s) => [s.id, s]));

  // 1. Completed items belonging to '我' within the selected year
  const yearProjectTodos = todos.filter((t) => {
    if (!t.completed || t.assignee !== '我') return false;
    const effDate = getEffectiveItemDate(t.completedAt, t.dueDate);
    return extractYearFromDate(effDate) === year;
  });

  const yearNonProjectTasks = nonProjectTasks.filter((t) => {
    if (!t.completed) return false;
    const effDate = getEffectiveItemDate(t.completedAt, t.dueDate);
    return extractYearFromDate(effDate) === year;
  });

  // 2. Participated Projects (including cross-year projects with actual involvement in `year`)
  const participatedIds = new Set<string>();
  for (const t of yearProjectTodos) {
    participatedIds.add(t.projectId);
  }
  for (const t of todos) {
    if (t.assignee !== '我') continue;
    if (extractYearFromDate(t.dueDate) === year) {
      participatedIds.add(t.projectId);
    }
  }
  for (const s of stages) {
    if ((s.status === 'active' || s.status === 'completed') && stageOverlapsYear(s, year)) {
      participatedIds.add(s.projectId);
    }
  }

  const participatedProjects = projects.filter((p) => participatedIds.has(p.id));

  // 3. Completed Projects within `year`
  const completedProjects = projects.filter((p) => {
    const pStages = stages.filter((s) => s.projectId === p.id);
    const pTodos = todos.filter((t) => t.projectId === p.id);
    const effectiveStatus = getEffectiveBuildingStatus(p, pStages, pTodos);
    if (effectiveStatus !== 'completed') return false;

    const boundary =
      pStages.find((s) => s.id === p.completionBoundaryStageId) ??
      pStages.find((s) => s.role === 'maintenance') ??
      null;

    // Determine completion year: latest completed todo before/at boundary, or boundary/close stage endDate, or plannedCompletionDate
    const preBoundaryTodos = pTodos.filter((t) => t.completed && t.completedAt);
    const latestTodoYear = preBoundaryTodos
      .map((t) => extractYearFromDate(t.completedAt))
      .filter((y): y is number => y !== null)
      .sort((a, b) => b - a)[0];

    const closeStage = pStages.find((s) => s.name.includes('結案') || s.name.includes('竣工'));
    const stageYear =
      extractYearFromDate(closeStage?.endDate) ??
      extractYearFromDate(boundary?.startDate) ??
      extractYearFromDate(p.plannedCompletionDate);

    const completionYear = latestTodoYear ?? stageYear;
    return completionYear === year;
  });

  // 4. Deliverables + expandable type breakdown
  const deliverableMap = new Map<string, DeliverableItemRecord[]>();
  let deliverablesCount = 0;

  for (const t of yearProjectTodos) {
    const cleanDeliverable = t.deliverable.trim();
    if (!cleanDeliverable) continue;
    const proj = projectMap.get(t.projectId);
    const stg = stageMap.get(t.stageId);
    const type = classifyDeliverableType(cleanDeliverable, t.title, stg?.name ?? '');
    const record: DeliverableItemRecord = {
      id: `proj:${t.id}`,
      title: t.title,
      deliverable: cleanDeliverable,
      sourceLabel: `${proj?.name ?? '專案'} · ${stg?.name ?? '階段'}`,
      date: getEffectiveItemDate(t.completedAt, t.dueDate),
      type,
    };
    const arr = deliverableMap.get(type) ?? [];
    arr.push(record);
    deliverableMap.set(type, arr);
    deliverablesCount += 1;
  }

  for (const n of yearNonProjectTasks) {
    const cleanDeliverable = n.deliverable.trim();
    if (!cleanDeliverable) continue;
    const type = classifyDeliverableType(cleanDeliverable, n.title, n.category);
    const record: DeliverableItemRecord = {
      id: `np:${n.id}`,
      title: n.title,
      deliverable: cleanDeliverable,
      sourceLabel: `非專案 · ${n.category}`,
      date: getEffectiveItemDate(n.completedAt, n.dueDate),
      type,
    };
    const arr = deliverableMap.get(type) ?? [];
    arr.push(record);
    deliverableMap.set(type, arr);
    deliverablesCount += 1;
  }

  const deliverableGroups: DeliverableTypeGroup[] = Array.from(deliverableMap.entries())
    .map(([type, items]) => ({
      type,
      count: items.length,
      items: items.sort((a, b) => b.date.localeCompare(a.date)),
    }))
    .sort((a, b) => b.count - a.count);

  // 5. Total hours & Radar distribution
  const radarHours = new Map<string, number>();
  const radarCounts = new Map<string, number>();
  for (const b of RADAR_BUCKETS) {
    radarHours.set(b.key, 0);
    radarCounts.set(b.key, 0);
  }

  let totalLoggedHours = 0;
  const monthlyHours = new Array<number>(12).fill(0);
  const monthlyCompleted = new Array<number>(12).fill(0);
  const monthlyXpTotal = new Array<number>(12).fill(0);

  // Prepare skill accumulators
  const skillAcc = new Map<
    string,
    {
      skill: AnnualSkill;
      totalXp: number;
      matchedCount: number;
      monthlyXp: number[];
      contributions: SkillContributionItem[];
    }
  >();

  for (const sk of review.skills) {
    skillAcc.set(sk.id, {
      skill: sk,
      totalXp: 0,
      matchedCount: 0,
      monthlyXp: new Array<number>(12).fill(0),
      contributions: [],
    });
  }

  const processCompletedItem = (
    itemId: string,
    title: string,
    deliverable: string,
    hoursLogged: number | null,
    skillIds: string[] | undefined,
    effDate: string,
    radarKey: string,
    contextText: string,
    sourceLabel: string,
    category?: string,
  ) => {
    const hrs = typeof hoursLogged === 'number' && hoursLogged >= 0 ? hoursLogged : 0;
    totalLoggedHours += hrs;
    radarHours.set(radarKey, (radarHours.get(radarKey) ?? 0) + hrs);
    radarCounts.set(radarKey, (radarCounts.get(radarKey) ?? 0) + 1);

    const monthIdx = extractMonthIndexFromDate(effDate) ?? 0;
    monthlyHours[monthIdx] += hrs;
    monthlyCompleted[monthIdx] += 1;

    const award = resolveTaskSkillAward(
      { title, deliverable, category, hoursLogged, skillIds },
      contextText,
      review.skills,
    );
    if (award.matchedSkills.length > 0) {
      let itemAwarded = 0;
      for (const sk of award.matchedSkills) {
        const entry = skillAcc.get(sk.id);
        if (!entry) continue;
        entry.totalXp += award.xpPerSkill;
        entry.matchedCount += 1;
        entry.monthlyXp[monthIdx] += award.xpPerSkill;
        entry.contributions.push({
          id: itemId,
          title,
          sourceLabel,
          xp: award.xpPerSkill,
          date: effDate,
        });
        itemAwarded += award.xpPerSkill;
      }
      monthlyXpTotal[monthIdx] += itemAwarded;
    }
  };

  for (const t of yearProjectTodos) {
    const proj = projectMap.get(t.projectId);
    const stg = stageMap.get(t.stageId);
    const effDate = getEffectiveItemDate(t.completedAt, t.dueDate);
    const radarKey = mapTodoToRadarBucket(stg?.name ?? '', stg?.role, t.title);
    processCompletedItem(
      `proj:${t.id}`,
      t.title,
      t.deliverable,
      t.hoursLogged,
      t.skillIds,
      effDate,
      radarKey,
      `${proj?.name ?? ''} ${stg?.name ?? ''}`,
      `${proj?.name ?? '專案'} · ${stg?.name ?? '階段'}`,
    );
  }

  for (const n of yearNonProjectTasks) {
    const effDate = getEffectiveItemDate(n.completedAt, n.dueDate);
    const radarKey = mapNonProjectToRadarBucket(n.category, n.title);
    processCompletedItem(
      `np:${n.id}`,
      n.title,
      n.deliverable,
      n.hoursLogged,
      n.skillIds,
      effDate,
      radarKey,
      `非專案 ${n.category}`,
      `非專案 · ${n.category}`,
      n.category,
    );
  }

  const totalCountAll = yearProjectTodos.length + yearNonProjectTasks.length;
  const radarAxes: RadarCategoryMetric[] = RADAR_BUCKETS.map((b) => {
    const hours = Math.round((radarHours.get(b.key) ?? 0) * 10) / 10;
    const taskCount = radarCounts.get(b.key) ?? 0;
    const percentage =
      totalLoggedHours > 0
        ? Math.round((hours / totalLoggedHours) * 100)
        : totalCountAll > 0
          ? Math.round((taskCount / totalCountAll) * 100)
          : 0;
    return {
      key: b.key,
      label: b.label,
      hours,
      taskCount,
      percentage,
    };
  });

  const skillProgress: SkillProgressMetric[] = review.skills.map((sk) => {
    const entry = skillAcc.get(sk.id)!;
    const lvl = computeSkillLevel(entry.totalXp);
    const target = Math.max(50, sk.targetXp);
    return {
      skill: sk,
      totalXp: entry.totalXp,
      level: lvl.level,
      levelProgressXp: lvl.levelProgressXp,
      levelSpanXp: lvl.levelSpanXp,
      targetProgressPct: Math.min(100, Math.round((entry.totalXp / target) * 100)),
      matchedCount: entry.matchedCount,
      monthlyXp: entry.monthlyXp,
      contributions: entry.contributions.sort((a, b) => b.date.localeCompare(a.date)),
    };
  });

  let runningXp = 0;
  const monthlyGrowth: MonthlyGrowthPoint[] = Array.from({ length: 12 }, (_, idx) => {
    runningXp += monthlyXpTotal[idx];
    return {
      month: idx + 1,
      label: `${idx + 1}月`,
      xp: monthlyXpTotal[idx],
      cumulativeXp: runningXp,
      hours: Math.round(monthlyHours[idx] * 10) / 10,
      completedCount: monthlyCompleted[idx],
    };
  });

  return {
    year,
    participatedProjectsCount: participatedProjects.length,
    participatedProjectNames: participatedProjects.map((p) => p.name),
    completedProjectsCount: completedProjects.length,
    completedProjectNames: completedProjects.map((p) => p.name),
    deliverablesCount,
    deliverableGroups,
    completedWorkCount: yearProjectTodos.length + yearNonProjectTasks.length,
    projectCompletedCount: yearProjectTodos.length,
    totalLoggedHours: Math.round(totalLoggedHours * 10) / 10,
    nonProjectSupportCount: yearNonProjectTasks.length,
    radarAxes,
    skillProgress,
    monthlyGrowth,
    totalAnnualXp: runningXp,
  };
}
