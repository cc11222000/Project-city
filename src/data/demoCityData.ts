import {
  AnnualReview,
  DEFAULT_STAGE_TEMPLATES,
  NonProjectTask,
  Project,
  ProjectStage,
  ProjectTodo,
} from '../types/projectCity';
import { addDaysIso, getTaiwanClockInfo } from '../domain/cityRules';
import { DEFAULT_STARTER_SKILLS, extractYearFromDate } from '../domain/analyticsEngine';

export interface CityDataset {
  projects: Project[];
  stages: ProjectStage[];
  todos: ProjectTodo[];
  nonProjectTasks: NonProjectTask[];
  annualReviews: AnnualReview[];
}

/**
 * Completely isolated in-memory demo dataset for unauthenticated preview.
 * Never persisted to Firestore or browser storage.
 */
export function createIsolatedDemoCity(): CityDataset {
  const today = getTaiwanClockInfo().todayIso;
  const currentYear = extractYearFromDate(today) ?? 2026;
  const demoUid = 'demo_visitor';

  const makeStages = (
    projectId: string,
    completedUntilIdx: number,
    activeIndices: number[],
    baseOffsetDays: number,
  ): ProjectStage[] => {
    return DEFAULT_STAGE_TEMPLATES.map((tpl, idx) => {
      const startDate = addDaysIso(today, baseOffsetDays + idx * 5);
      const endDate = addDaysIso(today, baseOffsetDays + idx * 5 + 8); // Intentional overlap across stages
      let status: 'pending' | 'active' | 'completed' = 'pending';
      if (idx <= completedUntilIdx) status = 'completed';
      if (activeIndices.includes(idx)) status = 'active';
      return {
        id: `${projectId}_st_${idx}`,
        ownerUid: demoUid,
        projectId,
        name: tpl.name,
        order: idx,
        role: tpl.role,
        startDate,
        endDate,
        status,
      };
    });
  };

  const projects: Project[] = [
    {
      id: 'demo_proj_iread',
      ownerUid: demoUid,
      name: '愛閱網改版專案',
      modelType: 'house_orange',
      plannedCompletionDate: addDaysIso(today, 18),
      gridX: -2,
      gridZ: -1,
      rotation: 0,
      manualStatusOverride: 'auto',
      completionBoundaryStageId: 'demo_proj_iread_st_11',
    },
    {
      id: 'demo_proj_portal',
      ownerUid: demoUid,
      name: '教育局數位圖書平台',
      modelType: 'apartment_teal',
      plannedCompletionDate: addDaysIso(today, -12),
      gridX: -2,
      gridZ: -3,
      rotation: 0,
      manualStatusOverride: 'auto',
      completionBoundaryStageId: 'demo_proj_portal_st_11',
    },
    {
      id: 'demo_proj_museum',
      ownerUid: demoUid,
      name: '典藏展覽導覽網站',
      modelType: 'stepped_blue',
      plannedCompletionDate: addDaysIso(today, -5),
      gridX: 2,
      gridZ: -2,
      rotation: 0,
      manualStatusOverride: 'auto',
      completionBoundaryStageId: 'demo_proj_museum_st_11',
    },
    {
      id: 'demo_proj_campus',
      ownerUid: demoUid,
      name: '校園活動報名系統',
      modelType: 'lshape_olive',
      plannedCompletionDate: addDaysIso(today, 45),
      gridX: 1,
      gridZ: 1,
      rotation: 0,
      manualStatusOverride: 'auto',
      completionBoundaryStageId: 'demo_proj_campus_st_11',
    },
    {
      id: 'demo_proj_archive',
      ownerUid: demoUid,
      name: '年度影音資料庫',
      modelType: 'tower_sage',
      plannedCompletionDate: addDaysIso(today, 65),
      gridX: -2,
      gridZ: 2,
      rotation: 0,
      manualStatusOverride: 'auto',
      completionBoundaryStageId: 'demo_proj_archive_st_11',
    },
  ];

  // 1. 愛閱網: construction (parallel active stages: 教育訓練 & 前後端製作)
  const stIread = makeStages('demo_proj_iread', 3, [4, 9], -28);
  stIread[9].endDate = addDaysIso(today, 2); // due soon

  // 2. 教育局數位圖書平台: completed (0..10 completed, 11 maintenance active)
  const stPortal = makeStages('demo_proj_portal', 10, [11], -75);

  // 3. 典藏展覽導覽網站: completed (0..10 completed, 11 maintenance active)
  const stMuseum = makeStages('demo_proj_museum', 10, [11], -70);

  // 4. 校園活動報名系統: started (planning phase active)
  const stCampus = makeStages('demo_proj_campus', 0, [1, 2], -6);

  // 5. 年度影音資料庫: ready (all pending)
  const stArchive = makeStages('demo_proj_archive', -1, [], 10);

  const stages: ProjectStage[] = [...stIread, ...stPortal, ...stMuseum, ...stCampus, ...stArchive];

  const todos: ProjectTodo[] = [
    // 愛閱網 教育訓練 (active)
    {
      id: 'demo_todo_1',
      ownerUid: demoUid,
      projectId: 'demo_proj_iread',
      stageId: 'demo_proj_iread_st_9',
      title: '11月 愛閱網教育訓練場次執行',
      assignee: '我',
      deliverable: '完成 2 場教師操作訓練與錄影回放',
      dueDate: addDaysIso(today, 0),
      completed: true,
      completedAt: `${today}T09:30:00+08:00`,
      starred: true,
      hoursLogged: null, // Intentionally missing hours for Cat reminder & quick fill demo
      checklist: [
        { id: 'c1', text: '確認線上會議室與測試帳號', done: true },
        { id: 'c2', text: '上傳錄影檔至共享資料夾', done: true },
      ],
    },
    {
      id: 'demo_todo_2',
      ownerUid: demoUid,
      projectId: 'demo_proj_iread',
      stageId: 'demo_proj_iread_st_9',
      title: '整理教師操作手冊 PDF',
      assignee: '我',
      deliverable: '操作手冊 v1.2 定稿 PDF',
      dueDate: addDaysIso(today, 2),
      completed: false,
      completedAt: null,
      starred: true,
      hoursLogged: null,
      checklist: [
        { id: 'c3', text: '補齊後台審核截圖', done: true },
        { id: 'c4', text: '校對常見問題章節', done: false },
        { id: 'c5', text: '匯出壓縮版 PDF', done: false },
      ],
    },
    {
      id: 'demo_todo_3',
      ownerUid: demoUid,
      projectId: 'demo_proj_iread',
      stageId: 'demo_proj_iread_st_9',
      title: '製作教育訓練簡報',
      assignee: '我',
      deliverable: 'Keynote / PDF 簡報 32 頁',
      dueDate: addDaysIso(today, -2),
      completed: true,
      completedAt: `${addDaysIso(today, -3)}T16:20:00+08:00`,
      starred: false,
      hoursLogged: 4.5,
      checklist: [
        { id: 'c6', text: '繪製前台流程圖', done: true },
        { id: 'c7', text: '準備互動情境範例', done: true },
      ],
    },
    // 愛閱網 前後端製作 (parallel active)
    {
      id: 'demo_todo_4',
      ownerUid: demoUid,
      projectId: 'demo_proj_iread',
      stageId: 'demo_proj_iread_st_4',
      title: '響應式首頁與書單元件切版',
      assignee: '我',
      deliverable: 'Figma 標註稿與前端樣式檢核',
      dueDate: addDaysIso(today, -1),
      completed: false, // overdue item for cat reminder
      completedAt: null,
      starred: false,
      hoursLogged: null,
      checklist: [
        { id: 'c8', text: '桌機版 1440px 視覺檢核', done: true },
        { id: 'c9', text: '手機版 390px 間距微調', done: false },
      ],
    },
    {
      id: 'demo_todo_5',
      ownerUid: demoUid,
      projectId: 'demo_proj_iread',
      stageId: 'demo_proj_iread_st_2',
      title: '介面視覺系統與深淺色規範',
      assignee: '我',
      deliverable: 'Figma Design System',
      dueDate: addDaysIso(today, -14),
      completed: true,
      completedAt: `${addDaysIso(today, -15)}T14:00:00+08:00`,
      starred: false,
      hoursLogged: 12.5,
      checklist: [],
    },
    // 教育局數位圖書平台 (completed + maintenance repair todo that keeps it completed)
    {
      id: 'demo_todo_6',
      ownerUid: demoUid,
      projectId: 'demo_proj_portal',
      stageId: 'demo_proj_portal_st_9',
      title: '線上教育訓練與影音上架',
      assignee: '我',
      deliverable: '訓練簡報與錄影連結',
      dueDate: addDaysIso(today, -20),
      completed: true,
      completedAt: `${addDaysIso(today, -21)}T11:00:00+08:00`,
      starred: false,
      hoursLogged: 6.0,
      checklist: [],
    },
    {
      id: 'demo_todo_7',
      ownerUid: demoUid,
      projectId: 'demo_proj_portal',
      stageId: 'demo_proj_portal_st_11',
      title: '維護期報修：書封縮圖快取更新',
      assignee: '工程師小陳',
      deliverable: '修復 iOS Safari 圖片快取問題',
      dueDate: addDaysIso(today, 5),
      completed: false,
      completedAt: null,
      starred: false,
      hoursLogged: null,
      checklist: [],
    },
    // 典藏展覽導覽網站 (completed)
    {
      id: 'demo_todo_8',
      ownerUid: demoUid,
      projectId: 'demo_proj_museum',
      stageId: 'demo_proj_museum_st_10',
      title: '結案報告書與驗收檔彙整',
      assignee: '我',
      deliverable: '結案報告書正本 PDF',
      dueDate: addDaysIso(today, -8),
      completed: true,
      completedAt: `${addDaysIso(today, -9)}T17:10:00+08:00`,
      starred: false,
      hoursLogged: 5.5,
      checklist: [],
    },
    // 校園活動報名系統 (started)
    {
      id: 'demo_todo_9',
      ownerUid: demoUid,
      projectId: 'demo_proj_campus',
      stageId: 'demo_proj_campus_st_0',
      title: '承辦單位需求訪談與流程盤點',
      assignee: '我',
      deliverable: '需求訪談紀要與 Sitemap',
      dueDate: addDaysIso(today, -4),
      completed: true,
      completedAt: `${addDaysIso(today, -5)}T15:30:00+08:00`,
      starred: false,
      hoursLogged: 3.5,
      checklist: [],
    },
    {
      id: 'demo_todo_10',
      ownerUid: demoUid,
      projectId: 'demo_proj_campus',
      stageId: 'demo_proj_campus_st_1',
      title: '功能規格清單確認會議',
      assignee: '我',
      deliverable: '功能對照表 v1',
      dueDate: addDaysIso(today, 1),
      completed: false,
      completedAt: null,
      starred: true,
      hoursLogged: null,
      checklist: [
        { id: 'c10', text: '整理報名表單欄位', done: true },
        { id: 'c11', text: '確認匯出 Excel 格式', done: false },
      ],
    },
  ];

  // Non-project tasks: completed => grown trees, pending => saplings
  // Notice gridX: 0, gridZ: -2 sits right on the auto-street corridor between buildings => street tree!
  const nonProjectTasks: NonProjectTask[] = [
    {
      id: 'demo_np_1',
      ownerUid: demoUid,
      title: '公司週年展覽主視覺海報',
      category: '平面設計',
      deliverable: 'A1 印刷稿 AI / PDF',
      dueDate: addDaysIso(today, -10),
      completed: true,
      completedAt: `${addDaysIso(today, -11)}T18:00:00+08:00`,
      hoursLogged: 6.5,
      treeVariant: 'round',
      gridX: 0,
      gridZ: -2,
    },
    {
      id: 'demo_np_2',
      ownerUid: demoUid,
      title: '春季成果展 90 秒宣傳短片剪輯',
      category: '展覽影片',
      deliverable: '1080p MP4 含字幕檔',
      dueDate: addDaysIso(today, -6),
      completed: true,
      completedAt: `${addDaysIso(today, -6)}T17:30:00+08:00`,
      hoursLogged: 8.0,
      treeVariant: 'conical',
      gridX: 1,
      gridZ: -3,
    },
    {
      id: 'demo_np_3',
      ownerUid: demoUid,
      title: '公司簡報公版母片整理',
      category: '平面設計',
      deliverable: '品牌簡報模板 PPTX',
      dueDate: addDaysIso(today, -3),
      completed: true,
      completedAt: `${addDaysIso(today, -3)}T14:40:00+08:00`,
      hoursLogged: 3.0,
      treeVariant: 'round',
      gridX: -3,
      gridZ: 0,
    },
    {
      id: 'demo_np_4',
      ownerUid: demoUid,
      title: '招募社群圖卡三款設計',
      category: '平面設計',
      deliverable: 'IG / FB 1080×1350 圖組',
      dueDate: addDaysIso(today, 2),
      completed: false, // sapling!
      completedAt: null,
      hoursLogged: null,
      treeVariant: 'conical',
      gridX: 0,
      gridZ: 2,
    },
    {
      id: 'demo_np_5',
      ownerUid: demoUid,
      title: '產品發表會片頭動畫修正',
      category: '展覽影片',
      deliverable: '15 秒片頭透明背景 MOV',
      dueDate: addDaysIso(today, 4),
      completed: false, // sapling!
      completedAt: null,
      hoursLogged: null,
      treeVariant: 'round',
      gridX: 3,
      gridZ: 0,
    },
  ];

  const annualReviews: AnnualReview[] = [
    {
      id: String(currentYear),
      ownerUid: demoUid,
      year: currentYear,
      titleLine: `${currentYear} 年度工作總結｜設計師`,
      keywords: ['介面設計', '視覺整合', '專案推進', '跨域支援'],
      summary:
        `${currentYear} 年度主力負責愛閱網改版與數位圖書平台介面整合，同步推進典藏展覽網站結案與教師教育訓練。全年亦支援多項品牌平面與展覽宣傳短片製作，兼顧設計品質與跨團隊協作效率。`,
      skills: DEFAULT_STARTER_SKILLS.map((s) => ({ ...s, keywords: [...s.keywords] })),
    },
  ];

  return { projects, stages, todos, nonProjectTasks, annualReviews };
}
