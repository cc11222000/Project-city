import {
  BUILDING_SPEC_MAP,
  BuildingModelType,
  BuildingStatus,
  CatReminderItem,
  CityStatusFilter,
  GridCell,
  NonProjectTask,
  Project,
  ProjectStage,
  ProjectTodo,
  RotationDeg,
  TaiwanClockInfo,
} from '../types/projectCity';

export function cellKey(x: number, z: number): string {
  return `${x},${z}`;
}

export function parseCellKey(key: string): GridCell {
  const [xStr, zStr] = key.split(',');
  return { x: Number(xStr), z: Number(zStr) };
}

export function rotateLocalCell(dx: number, dz: number, rotation: RotationDeg): [number, number] {
  const norm = (n: number) => (n === 0 ? 0 : n);
  switch (rotation) {
    case 90:
      return [norm(-dz), norm(dx)];
    case 180:
      return [norm(-dx), norm(-dz)];
    case 270:
      return [norm(dz), norm(-dx)];
    default:
      return [norm(dx), norm(dz)];
  }
}

export function getBuildingCells(
  modelType: BuildingModelType,
  gridX: number,
  gridZ: number,
  rotation: RotationDeg,
): GridCell[] {
  const spec = BUILDING_SPEC_MAP[modelType] ?? BUILDING_SPEC_MAP.apartment_teal;
  return spec.cells.map(([dx, dz]) => {
    const [rx, rz] = rotateLocalCell(dx, dz, rotation);
    return { x: gridX + rx, z: gridZ + rz };
  });
}

export function getBuildingCenter(cells: GridCell[]): { cx: number; cz: number } {
  if (cells.length === 0) return { cx: 0, cz: 0 };
  let sumX = 0;
  let sumZ = 0;
  for (const c of cells) {
    sumX += c.x;
    sumZ += c.z;
  }
  return { cx: sumX / cells.length, cz: sumZ / cells.length };
}

export function isPlacementValid(
  candidateCells: GridCell[],
  projects: Project[],
  tasks: NonProjectTask[],
  ignoreProjectId?: string,
  ignoreTaskId?: string,
): boolean {
  const occupied = new Set<string>();
  for (const p of projects) {
    if (p.id === ignoreProjectId) continue;
    for (const c of getBuildingCells(p.modelType, p.gridX, p.gridZ, p.rotation)) {
      occupied.add(cellKey(c.x, c.z));
    }
  }
  for (const t of tasks) {
    if (t.id === ignoreTaskId) continue;
    occupied.add(cellKey(t.gridX, t.gridZ));
  }
  return candidateCells.every((c) => {
    if (c.x < -500 || c.x > 500 || c.z < -500 || c.z > 500) return false;
    return !occupied.has(cellKey(c.x, c.z));
  });
}

/**
 * Finds the nearest collision-free grid origin expanding outward in a spiral,
 * preferring spots with a 1-2 cell gap from existing buildings so streets emerge naturally.
 */
export function findNearestFreeSpot(
  modelType: BuildingModelType | 'tree',
  rotation: RotationDeg,
  projects: Project[],
  tasks: NonProjectTask[],
): { gridX: number; gridZ: number } {
  const testCells = (gx: number, gz: number): GridCell[] =>
    modelType === 'tree' ? [{ x: gx, z: gz }] : getBuildingCells(modelType, gx, gz, rotation);

  for (let radius = 0; radius <= 30; radius++) {
    const start = radius === 0 ? 0 : -radius;
    for (let dx = start; dx <= radius; dx++) {
      for (let dz = start; dz <= radius; dz++) {
        if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
        const safeX = dx === 0 ? 0 : dx;
        const safeZ = dz === 0 ? 0 : dz;
        const cells = testCells(safeX, safeZ);
        if (isPlacementValid(cells, projects, tasks)) {
          return { gridX: safeX, gridZ: safeZ };
        }
      }
    }
  }
  return { gridX: 0, gridZ: 0 };
}

export interface AutoStreetResult {
  streetCells: Set<string>;
  streetTreeTaskIds: Set<string>;
}

/**
 * Auto-street algorithm:
 * Whenever two distinct buildings have a horizontal or vertical empty gap of 1 or 2 cells (< 3 cells wide),
 * the intervening cells automatically become rounded streets.
 * Adjacent buildings (gap === 0) sit flush as row houses; trees sitting on street cells become street trees.
 */
export function computeAutoStreets(
  projects: Project[],
  tasks: NonProjectTask[],
): AutoStreetResult {
  const buildingCellOwner = new Map<string, string>();
  const cellsByRow = new Map<number, { x: number; projectId: string }[]>();
  const cellsByCol = new Map<number, { z: number; projectId: string }[]>();

  for (const p of projects) {
    const cells = getBuildingCells(p.modelType, p.gridX, p.gridZ, p.rotation);
    for (const c of cells) {
      buildingCellOwner.set(cellKey(c.x, c.z), p.id);
      const row = cellsByRow.get(c.z) ?? [];
      row.push({ x: c.x, projectId: p.id });
      cellsByRow.set(c.z, row);

      const col = cellsByCol.get(c.x) ?? [];
      col.push({ z: c.z, projectId: p.id });
      cellsByCol.set(c.x, col);
    }
  }

  const streetCells = new Set<string>();

  // Horizontal scan (same Z row)
  for (const [z, entries] of cellsByRow.entries()) {
    entries.sort((a, b) => a.x - b.x);
    for (let i = 0; i < entries.length - 1; i++) {
      const curr = entries[i];
      const next = entries[i + 1];
      if (curr.projectId === next.projectId) continue;
      const gap = next.x - curr.x - 1;
      if (gap >= 1 && gap <= 2) {
        for (let gx = curr.x + 1; gx < next.x; gx++) {
          const k = cellKey(gx, z);
          if (!buildingCellOwner.has(k)) {
            streetCells.add(k);
          }
        }
      }
    }
  }

  // Vertical scan (same X column)
  for (const [x, entries] of cellsByCol.entries()) {
    entries.sort((a, b) => a.z - b.z);
    for (let i = 0; i < entries.length - 1; i++) {
      const curr = entries[i];
      const next = entries[i + 1];
      if (curr.projectId === next.projectId) continue;
      const gap = next.z - curr.z - 1;
      if (gap >= 1 && gap <= 2) {
        for (let gz = curr.z + 1; gz < next.z; gz++) {
          const k = cellKey(x, gz);
          if (!buildingCellOwner.has(k)) {
            streetCells.add(k);
          }
        }
      }
    }
  }

  // Smoothly fill 1-cell intersection corners where perpendicular streets meet
  const cornerAdditions: string[] = [];
  for (const key of streetCells) {
    const { x, z } = parseCellKey(key);
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = x + dx;
      const nz = z + dz;
      const nk = cellKey(nx, nz);
      if (buildingCellOwner.has(nk) || streetCells.has(nk)) continue;
      // If candidate has orthogonal street neighbors on both axes, bridge the intersection
      const hasHoriz = streetCells.has(cellKey(nx - 1, nz)) || streetCells.has(cellKey(nx + 1, nz));
      const hasVert = streetCells.has(cellKey(nx, nz - 1)) || streetCells.has(cellKey(nx, nz + 1));
      if (hasHoriz && hasVert) {
        cornerAdditions.push(nk);
      }
    }
  }
  for (const k of cornerAdditions) {
    streetCells.add(k);
  }

  const streetTreeTaskIds = new Set<string>();
  for (const task of tasks) {
    if (streetCells.has(cellKey(task.gridX, task.gridZ))) {
      streetTreeTaskIds.add(task.id);
    }
  }

  return { streetCells, streetTreeTaskIds };
}

/**
 * Deterministic building progress calculation (Zero AI):
 * 1. Auto-completed when completion boundary is satisfied:
 *    - Default boundary: 'maintenance' stage has started (active/completed), 'training' (if pre-boundary) is completed,
 *      and all stages strictly before the boundary (and their todos) are completed.
 *    - Maintenance-phase repairs/todos never revert a completed building.
 *    - Custom boundary stage: user-selected stage acts as completion threshold.
 * 2. Construction: any production/training stage is active/completed OR has any completed todo.
 * 3. Started: any planning/custom stage is active/completed OR any project todo is completed.
 * 4. Ready: no active/completed stages and no completed todos yet.
 */
export function computeProjectAutoStatus(
  project: Project,
  stages: ProjectStage[],
  todos: ProjectTodo[],
): BuildingStatus {
  const sortedStages = [...stages].sort((a, b) => a.order - b.order);
  if (sortedStages.length === 0) return 'ready';

  const todosByStage = new Map<string, ProjectTodo[]>();
  for (const t of todos) {
    const arr = todosByStage.get(t.stageId) ?? [];
    arr.push(t);
    todosByStage.set(t.stageId, arr);
  }

  const boundaryStage =
    sortedStages.find((s) => s.id === project.completionBoundaryStageId) ??
    sortedStages.find((s) => s.role === 'maintenance') ??
    null;

  // Check completion condition
  let isCompleted = false;
  if (boundaryStage) {
    const boundaryIdx = sortedStages.findIndex((s) => s.id === boundaryStage.id);
    const isMaintenanceBoundary = boundaryStage.role === 'maintenance';
    const preStages = isMaintenanceBoundary
      ? sortedStages.slice(0, boundaryIdx)
      : sortedStages.slice(0, boundaryIdx + 1);

    const allPreStagesCompleted =
      preStages.length > 0 && preStages.every((s) => s.status === 'completed');
    const allPreTodosCompleted = preStages.every((s) => {
      const stTodos = todosByStage.get(s.id) ?? [];
      return stTodos.every((t) => t.completed);
    });
    const trainingStagesPre = preStages.filter((s) => s.role === 'training');
    const trainingDone = trainingStagesPre.every((s) => s.status === 'completed');
    const enteredBoundary = isMaintenanceBoundary
      ? boundaryStage.status === 'active' || boundaryStage.status === 'completed'
      : boundaryStage.status === 'completed';

    if (allPreStagesCompleted && allPreTodosCompleted && trainingDone && enteredBoundary) {
      isCompleted = true;
    }
  } else {
    // Fallback if user deleted all maintenance/boundary stages: all stages + todos complete
    const allStagesDone = sortedStages.every((s) => s.status === 'completed');
    const allTodosDone = todos.every((t) => t.completed);
    if (allStagesDone && allTodosDone) {
      isCompleted = true;
    }
  }

  if (isCompleted) return 'completed';

  // Check construction (entered production or training)
  const inConstruction = sortedStages.some((s) => {
    if (s.role !== 'production' && s.role !== 'training' && s.role !== 'maintenance') {
      return false;
    }
    if (s.status === 'active' || s.status === 'completed') return true;
    const stTodos = todosByStage.get(s.id) ?? [];
    return stTodos.some((t) => t.completed);
  });
  if (inConstruction) return 'construction';

  // Check started (entered planning/custom or completed any todo)
  const hasStarted =
    sortedStages.some((s) => s.status === 'active' || s.status === 'completed') ||
    todos.some((t) => t.completed);
  if (hasStarted) return 'started';

  return 'ready';
}

export function getEffectiveBuildingStatus(
  project: Project,
  stages: ProjectStage[],
  todos: ProjectTodo[],
): BuildingStatus {
  if (project.manualStatusOverride && project.manualStatusOverride !== 'auto') {
    return project.manualStatusOverride;
  }
  return computeProjectAutoStatus(project, stages, todos);
}

export function matchesCityFilter(status: BuildingStatus, filter: CityStatusFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'ready') return status === 'ready';
  if (filter === 'completed') return status === 'completed';
  // 'active' => started or construction
  return status === 'started' || status === 'construction';
}

export function getTaiwanClockInfo(now: Date = new Date()): TaiwanClockInfo {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const hourRaw = Number(get('hour'));
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = get('minute');

  const isNight = hour >= 18 || hour < 6;
  return {
    timeLabel: `${String(hour).padStart(2, '0')}:${minute}`,
    periodLabel: isNight ? '夜晚' : '白天',
    isNight,
    todayIso: `${year}-${month}-${day}`,
  };
}

export function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function computeCatReminders(
  projects: Project[],
  stages: ProjectStage[],
  todos: ProjectTodo[],
  tasks: NonProjectTask[],
  todayIso: string,
): CatReminderItem[] {
  const threeDaysIso = addDaysIso(todayIso, 3);
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  const stageMap = new Map(stages.map((s) => [s.id, s]));
  const items: CatReminderItem[] = [];

  // 1. Overdue & due soon stages
  for (const s of stages) {
    if (s.status === 'completed' || !s.endDate) continue;
    const proj = projectMap.get(s.projectId);
    if (!proj) continue;
    if (s.endDate < todayIso) {
      items.push({
        id: `stage-overdue-${s.id}`,
        kind: 'overdue',
        title: `${proj.name} · ${s.name}`,
        subtitle: `階段已逾期（預計 ${s.endDate}）`,
        targetType: 'stage',
        projectId: proj.id,
        stageId: s.id,
        itemId: s.id,
        dueDate: s.endDate,
      });
    } else if (s.endDate <= threeDaysIso) {
      items.push({
        id: `stage-soon-${s.id}`,
        kind: 'dueSoon',
        title: `${proj.name} · ${s.name}`,
        subtitle: s.endDate === todayIso ? '階段今日到期' : `階段即將於 ${s.endDate} 到期`,
        targetType: 'stage',
        projectId: proj.id,
        stageId: s.id,
        itemId: s.id,
        dueDate: s.endDate,
      });
    }
  }

  // 2. Project todos: overdue, dueSoon, missingHours (my work)
  for (const todo of todos) {
    const proj = projectMap.get(todo.projectId);
    const stage = stageMap.get(todo.stageId);
    if (!proj) continue;

    if (!todo.completed && todo.dueDate) {
      if (todo.dueDate < todayIso) {
        items.push({
          id: `todo-overdue-${todo.id}`,
          kind: 'overdue',
          title: todo.title,
          subtitle: `${proj.name} / ${stage?.name ?? ''} · 已逾期 (${todo.dueDate})`,
          targetType: 'todo',
          projectId: proj.id,
          stageId: todo.stageId,
          itemId: todo.id,
          dueDate: todo.dueDate,
        });
      } else if (todo.dueDate <= threeDaysIso) {
        items.push({
          id: `todo-soon-${todo.id}`,
          kind: 'dueSoon',
          title: todo.title,
          subtitle: `${proj.name} / ${stage?.name ?? ''} · ${
            todo.dueDate === todayIso ? '今日到期' : `${todo.dueDate} 到期`
          }`,
          targetType: 'todo',
          projectId: proj.id,
          stageId: todo.stageId,
          itemId: todo.id,
          dueDate: todo.dueDate,
        });
      }
    }

    if (todo.completed && todo.assignee === '我' && todo.hoursLogged === null) {
      items.push({
        id: `todo-hours-${todo.id}`,
        kind: 'missingHours',
        title: todo.title,
        subtitle: `${proj.name} / ${stage?.name ?? ''} · 工時待補`,
        targetType: 'todo',
        projectId: proj.id,
        stageId: todo.stageId,
        itemId: todo.id,
      });
    }
  }

  // 3. Non-project tasks: overdue, dueSoon, missingHours
  for (const task of tasks) {
    if (!task.completed && task.dueDate) {
      if (task.dueDate < todayIso) {
        items.push({
          id: `task-overdue-${task.id}`,
          kind: 'overdue',
          title: task.title,
          subtitle: `非專案（${task.category}）· 已逾期 (${task.dueDate})`,
          targetType: 'nonProject',
          itemId: task.id,
          dueDate: task.dueDate,
        });
      } else if (task.dueDate <= threeDaysIso) {
        items.push({
          id: `task-soon-${task.id}`,
          kind: 'dueSoon',
          title: task.title,
          subtitle: `非專案（${task.category}）· ${
            task.dueDate === todayIso ? '今日到期' : `${task.dueDate} 到期`
          }`,
          targetType: 'nonProject',
          itemId: task.id,
          dueDate: task.dueDate,
        });
      }
    }

    if (task.completed && task.hoursLogged === null) {
      items.push({
        id: `task-hours-${task.id}`,
        kind: 'missingHours',
        title: task.title,
        subtitle: `非專案（${task.category}）· 工時待補`,
        targetType: 'nonProject',
        itemId: task.id,
      });
    }
  }

  return items;
}

export function countMyCompletedWork(todos: ProjectTodo[], tasks: NonProjectTask[]): number {
  const completedTodos = todos.filter((t) => t.completed && t.assignee === '我').length;
  const completedTasks = tasks.filter((t) => t.completed).length;
  return completedTodos + completedTasks;
}

export function sumProjectHours(todos: ProjectTodo[]): number {
  return todos.reduce((acc, t) => acc + (typeof t.hoursLogged === 'number' ? t.hoursLogged : 0), 0);
}

export function formatHours(hours: number): string {
  return Number.isInteger(hours) ? `${hours.toFixed(1)}` : `${Math.round(hours * 10) / 10}`;
}

export function generateSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}
