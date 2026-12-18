export type BuildingModelType =
  | 'apartment_teal'
  | 'house_orange'
  | 'tower_sage'
  | 'shop_arch'
  | 'lshape_olive'
  | 'stepped_blue';

export type BuildingStatus = 'ready' | 'started' | 'construction' | 'completed';

export type ManualStatusOverride = 'auto' | BuildingStatus;

export type RotationDeg = 0 | 90 | 180 | 270;

export type StageRole = 'planning' | 'production' | 'training' | 'maintenance' | 'custom';

export type StageStatus = 'pending' | 'active' | 'completed';

export type TreeVariant = 'round' | 'conical';

export type CityStatusFilter = 'all' | 'active' | 'ready' | 'completed';

export type AppView = 'city' | 'projects' | 'timeline' | 'my-work';

export interface ChecklistItem {
  id: string;
  text: string;
  done: boolean;
}

export interface Project {
  id: string;
  ownerUid: string;
  name: string;
  modelType: BuildingModelType;
  plannedCompletionDate: string; // YYYY-MM-DD or ''
  gridX: number;
  gridZ: number;
  rotation: RotationDeg;
  manualStatusOverride: ManualStatusOverride;
  completionBoundaryStageId: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ProjectStage {
  id: string;
  ownerUid: string;
  projectId: string;
  name: string;
  order: number;
  role: StageRole;
  startDate: string; // YYYY-MM-DD or ''
  endDate: string; // YYYY-MM-DD or ''
  status: StageStatus;
}

export interface ProjectTodo {
  id: string;
  ownerUid: string;
  projectId: string;
  stageId: string;
  title: string;
  assignee: string; // default '我'
  deliverable: string;
  dueDate: string; // YYYY-MM-DD or ''
  completed: boolean;
  completedAt: string | null;
  starred: boolean;
  hoursLogged: number | null; // null => 工時待補
  checklist: ChecklistItem[];
  skillIds?: string[];
}

export interface NonProjectTask {
  id: string;
  ownerUid: string;
  title: string;
  category: string;
  deliverable: string;
  dueDate: string; // YYYY-MM-DD or ''
  completed: boolean; // false => sapling, true => grown tree
  completedAt: string | null;
  hoursLogged: number | null;
  treeVariant: TreeVariant;
  gridX: number;
  gridZ: number;
  skillIds?: string[];
}

export interface AnnualSkill {
  id: string;
  name: string;
  keywords: string[];
  targetXp: number;
}

export interface AnnualReview {
  id: string; // 4-digit year string e.g. '2026'
  ownerUid: string;
  year: number;
  titleLine: string; // e.g. '2026 年度工作總結｜設計師'
  keywords: string[];
  summary: string;
  skills: AnnualSkill[];
}

export interface GridCell {
  x: number;
  z: number;
}

export interface BuildingSpec {
  id: BuildingModelType;
  name: string;
  footprintLabel: string;
  cells: [number, number][]; // local offsets at rotation 0
  roofColor: string;
  wallColor: string;
  accentColor: string;
}

export const BUILDING_CATALOG: BuildingSpec[] = [
  {
    id: 'apartment_teal',
    name: '藍綠平頂公寓',
    footprintLabel: '2×1 格',
    cells: [
      [0, 0],
      [1, 0],
    ],
    roofColor: '#8FB7B5',
    wallColor: '#F1E8D9',
    accentColor: '#7DA2B8',
  },
  {
    id: 'house_orange',
    name: '暖橘斜頂小屋',
    footprintLabel: '2×1 格',
    cells: [
      [0, 0],
      [1, 0],
    ],
    roofColor: '#E59A6B',
    wallColor: '#F3EBDD',
    accentColor: '#7B9CB4',
  },
  {
    id: 'tower_sage',
    name: '淺綠四層高塔',
    footprintLabel: '1×1 格',
    cells: [[0, 0]],
    roofColor: '#B8CDBB',
    wallColor: '#EFF2EB',
    accentColor: '#7FA3B5',
  },
  {
    id: 'shop_arch',
    name: '藍綠拱門平房',
    footprintLabel: '2×1 格',
    cells: [
      [0, 0],
      [1, 0],
    ],
    roofColor: '#8AB0AD',
    wallColor: '#F2EADE',
    accentColor: '#E59A6B',
  },
  {
    id: 'lshape_olive',
    name: '橄欖綠 L 型館',
    footprintLabel: 'L 型 3 格',
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
    roofColor: '#9FB195',
    wallColor: '#EDE7DA',
    accentColor: '#819EB0',
  },
  {
    id: 'stepped_blue',
    name: '藍頂階梯建築',
    footprintLabel: '2×2 格',
    cells: [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ],
    roofColor: '#91B1CE',
    wallColor: '#F1E8DA',
    accentColor: '#E2986A',
  },
];

export const BUILDING_SPEC_MAP: Record<BuildingModelType, BuildingSpec> = BUILDING_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<BuildingModelType, BuildingSpec>,
);

export const BUILDING_STATUS_LABELS: Record<BuildingStatus, string> = {
  ready: '準備開工',
  started: '開工',
  construction: '施工中',
  completed: '完工',
};

export interface DefaultStageTemplate {
  name: string;
  role: StageRole;
}

export const DEFAULT_STAGE_TEMPLATES: DefaultStageTemplate[] = [
  { name: '需求訪談', role: 'planning' },
  { name: '網站功能確認', role: 'planning' },
  { name: '介面設計', role: 'planning' },
  { name: '介面設計確認', role: 'planning' },
  { name: '前後端製作', role: 'production' },
  { name: '內部測試', role: 'production' },
  { name: '報竣', role: 'production' },
  { name: '機關測試與建議修改', role: 'production' },
  { name: '竣工', role: 'production' },
  { name: '教育訓練', role: 'training' },
  { name: '結案', role: 'production' },
  { name: '維護期', role: 'maintenance' },
];

export interface CatReminderItem {
  id: string;
  kind: 'overdue' | 'dueSoon' | 'missingHours';
  title: string;
  subtitle: string;
  targetType: 'project' | 'todo' | 'stage' | 'nonProject';
  projectId?: string;
  stageId?: string;
  itemId: string;
  dueDate?: string;
}

export interface TaiwanClockInfo {
  timeLabel: string; // HH:mm
  periodLabel: '白天' | '夜晚';
  isNight: boolean;
  todayIso: string; // YYYY-MM-DD in Asia/Taipei
}
