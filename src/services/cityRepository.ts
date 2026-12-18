import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AnnualReview,
  AnnualSkill,
  BuildingModelType,
  ChecklistItem,
  DEFAULT_STAGE_TEMPLATES,
  ManualStatusOverride,
  NonProjectTask,
  Project,
  ProjectStage,
  ProjectTodo,
  RotationDeg,
  StageRole,
  StageStatus,
  TreeVariant,
} from '../types/projectCity';
import { addDaysIso, generateSafeId, getTaiwanClockInfo } from '../domain/cityRules';
import { db, handleFirestoreError, OperationType } from './firebase';
import { decryptPasswordHint, encryptPasswordHint } from './hintCrypto';

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function sanitizeDateString(val: string): string {
  const trimmed = val.trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

function sanitizeInt(val: number, min = -500, max = 500): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.max(min, Math.min(max, Math.round(num)));
  return rounded === 0 ? 0 : rounded;
}

function sanitizeHours(val: number | null): number | null {
  if (val === null || Number.isNaN(val)) return null;
  const clamped = Math.max(0, Math.min(9999, Math.round(val * 100) / 100));
  return clamped === 0 ? 0 : clamped;
}

function sanitizeChecklist(list: ChecklistItem[]): ChecklistItem[] {
  return list
    .slice(0, 30)
    .filter((item) => item.text.trim().length > 0)
    .map((item) => ({
      id: clampString(item.id || generateSafeId('chk'), 64),
      text: clampString(item.text, 160),
      done: Boolean(item.done),
    }));
}

function sanitizeSkillIds(list?: string[]): string[] {
  if (!Array.isArray(list)) return [];
  const unique = Array.from(
    new Set(list.map((s) => clampString(String(s), 64)).filter((s) => s.length > 0)),
  );
  return unique.slice(0, 5);
}

function sanitizeKeywords(list: string[], maxItems = 12, maxLen = 32): string[] {
  const unique = Array.from(
    new Set(list.map((s) => clampString(String(s), maxLen)).filter((s) => s.length > 0)),
  );
  return unique.slice(0, maxItems);
}

function sanitizeAnnualSkills(skills: AnnualSkill[]): AnnualSkill[] {
  return skills
    .slice(0, 20)
    .filter((sk) => sk.name.trim().length > 0)
    .map((sk) => ({
      id: clampString(sk.id || generateSafeId('skill'), 64),
      name: clampString(sk.name, 60),
      keywords: sanitizeKeywords(Array.isArray(sk.keywords) ? sk.keywords : [], 20, 32),
      targetXp: sanitizeInt(Number(sk.targetXp) || 200, 50, 10000),
    }));
}

export interface SubscriptionCallbacks {
  onProjects: (items: Project[]) => void;
  onStages: (items: ProjectStage[]) => void;
  onTodos: (items: ProjectTodo[]) => void;
  onNonProjectTasks: (items: NonProjectTask[]) => void;
  onAnnualReviews: (items: AnnualReview[]) => void;
  onError: (err: Error) => void;
}

/**
 * Opens strictly 4 owner-scoped real-time listeners (Spark-friendly, no N+1 listeners).
 * Caller MUST invoke the returned cleanup function on sign-out or account switch.
 */
export function subscribeOwnerCity(
  ownerUid: string,
  callbacks: SubscriptionCallbacks,
): Unsubscribe {
  const unsubs: Unsubscribe[] = [];

  const projectsPath = `users/${ownerUid}/projects`;
  const projectsQuery = query(collection(db, projectsPath), where('ownerUid', '==', ownerUid));
  unsubs.push(
    onSnapshot(
      projectsQuery,
      (snap) => {
        const items: Project[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerUid: data.ownerUid,
            name: data.name,
            modelType: data.modelType,
            plannedCompletionDate: data.plannedCompletionDate ?? '',
            gridX: data.gridX,
            gridZ: data.gridZ,
            rotation: data.rotation,
            manualStatusOverride: data.manualStatusOverride ?? 'auto',
            completionBoundaryStageId: data.completionBoundaryStageId ?? '',
          };
        });
        callbacks.onProjects(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, projectsPath);
        } catch (e) {
          callbacks.onError(e as Error);
        }
      },
    ),
  );

  const stagesPath = `users/${ownerUid}/stages`;
  const stagesQuery = query(collection(db, stagesPath), where('ownerUid', '==', ownerUid));
  unsubs.push(
    onSnapshot(
      stagesQuery,
      (snap) => {
        const items: ProjectStage[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerUid: data.ownerUid,
            projectId: data.projectId,
            name: data.name,
            order: data.order,
            role: data.role,
            startDate: data.startDate ?? '',
            endDate: data.endDate ?? '',
            status: data.status,
          };
        });
        callbacks.onStages(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, stagesPath);
        } catch (e) {
          callbacks.onError(e as Error);
        }
      },
    ),
  );

  const todosPath = `users/${ownerUid}/todos`;
  const todosQuery = query(collection(db, todosPath), where('ownerUid', '==', ownerUid));
  unsubs.push(
    onSnapshot(
      todosQuery,
      (snap) => {
        const items: ProjectTodo[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerUid: data.ownerUid,
            projectId: data.projectId,
            stageId: data.stageId,
            title: data.title,
            assignee: data.assignee ?? '我',
            deliverable: data.deliverable ?? '',
            dueDate: data.dueDate ?? '',
            completed: Boolean(data.completed),
            completedAt: data.completedAt ?? null,
            starred: Boolean(data.starred),
            hoursLogged: typeof data.hoursLogged === 'number' ? data.hoursLogged : null,
            checklist: Array.isArray(data.checklist) ? data.checklist : [],
            skillIds: Array.isArray(data.skillIds) ? data.skillIds : undefined,
          };
        });
        callbacks.onTodos(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, todosPath);
        } catch (e) {
          callbacks.onError(e as Error);
        }
      },
    ),
  );

  const tasksPath = `users/${ownerUid}/nonProjectTasks`;
  const tasksQuery = query(collection(db, tasksPath), where('ownerUid', '==', ownerUid));
  unsubs.push(
    onSnapshot(
      tasksQuery,
      (snap) => {
        const items: NonProjectTask[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerUid: data.ownerUid,
            title: data.title,
            category: data.category ?? '其他',
            deliverable: data.deliverable ?? '',
            dueDate: data.dueDate ?? '',
            completed: Boolean(data.completed),
            completedAt: data.completedAt ?? null,
            hoursLogged: typeof data.hoursLogged === 'number' ? data.hoursLogged : null,
            treeVariant: data.treeVariant ?? 'round',
            gridX: data.gridX,
            gridZ: data.gridZ,
            skillIds: Array.isArray(data.skillIds) ? data.skillIds : undefined,
          };
        });
        callbacks.onNonProjectTasks(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, tasksPath);
        } catch (e) {
          callbacks.onError(e as Error);
        }
      },
    ),
  );

  const reviewsPath = `users/${ownerUid}/annualReviews`;
  const reviewsQuery = query(collection(db, reviewsPath), where('ownerUid', '==', ownerUid));
  unsubs.push(
    onSnapshot(
      reviewsQuery,
      (snap) => {
        const items: AnnualReview[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerUid: data.ownerUid,
            year: typeof data.year === 'number' ? data.year : Number(d.id) || 2026,
            titleLine: typeof data.titleLine === 'string' ? data.titleLine : `${d.id} 年度工作總結`,
            keywords: Array.isArray(data.keywords) ? data.keywords : [],
            summary: typeof data.summary === 'string' ? data.summary : '',
            skills: Array.isArray(data.skills) ? data.skills : [],
          };
        });
        callbacks.onAnnualReviews(items);
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, reviewsPath);
        } catch (e) {
          callbacks.onError(e as Error);
        }
      },
    ),
  );

  return () => {
    for (const u of unsubs) {
      u();
    }
  };
}

// --- Project Operations ---

export async function createProjectWithDefaults(
  ownerUid: string,
  input: {
    name: string;
    modelType: BuildingModelType;
    plannedCompletionDate: string;
    gridX: number;
    gridZ: number;
  },
): Promise<string> {
  const projectId = generateSafeId('proj');
  const today = getTaiwanClockInfo().todayIso;
  const stageIds = DEFAULT_STAGE_TEMPLATES.map((_, idx) => `${projectId}_st_${idx}`);
  const maintenanceStageId = stageIds[DEFAULT_STAGE_TEMPLATES.length - 1];
  const projectPath = `users/${ownerUid}/projects/${projectId}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, projectPath), {
      ownerUid,
      name: clampString(input.name, 120) || '未命名專案',
      modelType: input.modelType,
      plannedCompletionDate: sanitizeDateString(input.plannedCompletionDate),
      gridX: sanitizeInt(input.gridX, -500, 500),
      gridZ: sanitizeInt(input.gridZ, -500, 500),
      rotation: 0,
      manualStatusOverride: 'auto',
      completionBoundaryStageId: maintenanceStageId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    DEFAULT_STAGE_TEMPLATES.forEach((tpl, idx) => {
      const stageId = stageIds[idx];
      const stageRef = doc(db, `users/${ownerUid}/stages/${stageId}`);
      batch.set(stageRef, {
        ownerUid,
        projectId,
        name: tpl.name,
        order: idx,
        role: tpl.role,
        startDate: addDaysIso(today, idx * 4),
        endDate: addDaysIso(today, idx * 4 + 6),
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();
    return projectId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, projectPath);
  }
}

/**
 * Orthogonal partial update for building placement (called ONLY on drag release / rotate).
 * Never touches stages, todos, or work hours.
 */
export async function updateProjectPlacement(
  ownerUid: string,
  projectId: string,
  placement: { gridX: number; gridZ: number; rotation: RotationDeg },
): Promise<void> {
  const path = `users/${ownerUid}/projects/${projectId}`;
  try {
    await updateDoc(doc(db, path), {
      gridX: sanitizeInt(placement.gridX, -500, 500),
      gridZ: sanitizeInt(placement.gridZ, -500, 500),
      rotation: placement.rotation,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProjectMeta(
  ownerUid: string,
  projectId: string,
  patch: Partial<{
    name: string;
    modelType: BuildingModelType;
    plannedCompletionDate: string;
    manualStatusOverride: ManualStatusOverride;
    completionBoundaryStageId: string;
  }>,
): Promise<void> {
  const path = `users/${ownerUid}/projects/${projectId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = clampString(patch.name, 120) || '未命名專案';
  if (patch.modelType !== undefined) payload.modelType = patch.modelType;
  if (patch.plannedCompletionDate !== undefined) {
    payload.plannedCompletionDate = sanitizeDateString(patch.plannedCompletionDate);
  }
  if (patch.manualStatusOverride !== undefined) {
    payload.manualStatusOverride = patch.manualStatusOverride;
  }
  if (patch.completionBoundaryStageId !== undefined) {
    payload.completionBoundaryStageId = clampString(patch.completionBoundaryStageId, 128);
  }
  try {
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectCascade(
  ownerUid: string,
  projectId: string,
  stageIds: string[],
  todoIds: string[],
): Promise<void> {
  const path = `users/${ownerUid}/projects/${projectId}`;
  try {
    const batch = writeBatch(db);
    for (const todoId of todoIds) {
      batch.delete(doc(db, `users/${ownerUid}/todos/${todoId}`));
    }
    for (const stageId of stageIds) {
      batch.delete(doc(db, `users/${ownerUid}/stages/${stageId}`));
    }
    batch.delete(doc(db, path));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Stage Operations ---

export async function createProjectStage(
  ownerUid: string,
  input: {
    projectId: string;
    name: string;
    order: number;
    role: StageRole;
    startDate: string;
    endDate: string;
    status: StageStatus;
  },
): Promise<string> {
  const stageId = generateSafeId('stg');
  const path = `users/${ownerUid}/stages/${stageId}`;
  try {
    await setDoc(doc(db, path), {
      ownerUid,
      projectId: input.projectId,
      name: clampString(input.name, 80) || '自訂階段',
      order: sanitizeInt(input.order, 0, 200),
      role: input.role,
      startDate: sanitizeDateString(input.startDate),
      endDate: sanitizeDateString(input.endDate),
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return stageId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectStage(
  ownerUid: string,
  stageId: string,
  patch: Partial<{
    name: string;
    order: number;
    role: StageRole;
    startDate: string;
    endDate: string;
    status: StageStatus;
  }>,
): Promise<void> {
  const path = `users/${ownerUid}/stages/${stageId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = clampString(patch.name, 80) || '階段';
  if (patch.order !== undefined) payload.order = sanitizeInt(patch.order, 0, 200);
  if (patch.role !== undefined) payload.role = patch.role;
  if (patch.startDate !== undefined) payload.startDate = sanitizeDateString(patch.startDate);
  if (patch.endDate !== undefined) payload.endDate = sanitizeDateString(patch.endDate);
  if (patch.status !== undefined) payload.status = patch.status;
  try {
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderProjectStages(
  ownerUid: string,
  orderedIds: string[],
): Promise<void> {
  const path = `users/${ownerUid}/stages`;
  try {
    const batch = writeBatch(db);
    orderedIds.forEach((stageId, idx) => {
      batch.update(doc(db, `users/${ownerUid}/stages/${stageId}`), {
        order: idx,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectStage(
  ownerUid: string,
  stageId: string,
  todoIdsInStage: string[],
): Promise<void> {
  const path = `users/${ownerUid}/stages/${stageId}`;
  try {
    const batch = writeBatch(db);
    for (const todoId of todoIdsInStage) {
      batch.delete(doc(db, `users/${ownerUid}/todos/${todoId}`));
    }
    batch.delete(doc(db, path));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Todo Operations ---

export async function createProjectTodo(
  ownerUid: string,
  input: {
    projectId: string;
    stageId: string;
    title: string;
    assignee: string;
    deliverable: string;
    dueDate: string;
    checklist: ChecklistItem[];
    skillIds?: string[];
  },
): Promise<string> {
  const todoId = generateSafeId('todo');
  const path = `users/${ownerUid}/todos/${todoId}`;
  const cleanSkillIds = sanitizeSkillIds(input.skillIds);
  try {
    await setDoc(doc(db, path), {
      ownerUid,
      projectId: input.projectId,
      stageId: input.stageId,
      title: clampString(input.title, 160) || '未命名待辦',
      assignee: clampString(input.assignee || '我', 40),
      deliverable: clampString(input.deliverable, 500),
      dueDate: sanitizeDateString(input.dueDate),
      completed: false,
      completedAt: null,
      starred: false,
      hoursLogged: null,
      checklist: sanitizeChecklist(input.checklist),
      ...(cleanSkillIds.length > 0 ? { skillIds: cleanSkillIds } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return todoId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Toggles todo completion WITHOUT touching hoursLogged so re-checking preserves recorded hours.
 */
export async function toggleTodoCompletion(
  ownerUid: string,
  todoId: string,
  completed: boolean,
): Promise<void> {
  const path = `users/${ownerUid}/todos/${todoId}`;
  try {
    await updateDoc(doc(db, path), {
      completed,
      completedAt: completed ? new Date().toISOString() : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTodoHours(
  ownerUid: string,
  todoId: string,
  hoursLogged: number | null,
): Promise<void> {
  const path = `users/${ownerUid}/todos/${todoId}`;
  try {
    await updateDoc(doc(db, path), {
      hoursLogged: sanitizeHours(hoursLogged),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleTodoStar(
  ownerUid: string,
  todoId: string,
  starred: boolean,
): Promise<void> {
  const path = `users/${ownerUid}/todos/${todoId}`;
  try {
    await updateDoc(doc(db, path), {
      starred,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateTodoDetails(
  ownerUid: string,
  todoId: string,
  patch: Partial<{
    title: string;
    assignee: string;
    deliverable: string;
    dueDate: string;
    checklist: ChecklistItem[];
    skillIds: string[];
  }>,
): Promise<void> {
  const path = `users/${ownerUid}/todos/${todoId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) payload.title = clampString(patch.title, 160) || '未命名待辦';
  if (patch.assignee !== undefined) payload.assignee = clampString(patch.assignee || '我', 40);
  if (patch.deliverable !== undefined) payload.deliverable = clampString(patch.deliverable, 500);
  if (patch.dueDate !== undefined) payload.dueDate = sanitizeDateString(patch.dueDate);
  if (patch.checklist !== undefined) payload.checklist = sanitizeChecklist(patch.checklist);
  if (patch.skillIds !== undefined) payload.skillIds = sanitizeSkillIds(patch.skillIds);
  try {
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProjectTodo(ownerUid: string, todoId: string): Promise<void> {
  const path = `users/${ownerUid}/todos/${todoId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Non-Project Task (Sapling -> Tree) Operations ---

export async function createNonProjectTask(
  ownerUid: string,
  input: {
    title: string;
    category: string;
    deliverable: string;
    dueDate: string;
    treeVariant: TreeVariant;
    gridX: number;
    gridZ: number;
    skillIds?: string[];
  },
): Promise<string> {
  const taskId = generateSafeId('np');
  const path = `users/${ownerUid}/nonProjectTasks/${taskId}`;
  const cleanSkillIds = sanitizeSkillIds(input.skillIds);
  try {
    await setDoc(doc(db, path), {
      ownerUid,
      title: clampString(input.title, 160) || '未命名非專案工作',
      category: clampString(input.category, 40) || '其他',
      deliverable: clampString(input.deliverable, 500),
      dueDate: sanitizeDateString(input.dueDate),
      completed: false, // Always starts pending as a sapling
      completedAt: null,
      hoursLogged: null,
      treeVariant: input.treeVariant,
      gridX: sanitizeInt(input.gridX, -500, 500),
      gridZ: sanitizeInt(input.gridZ, -500, 500),
      ...(cleanSkillIds.length > 0 ? { skillIds: cleanSkillIds } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return taskId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateNonProjectPlacement(
  ownerUid: string,
  taskId: string,
  placement: { gridX: number; gridZ: number },
): Promise<void> {
  const path = `users/${ownerUid}/nonProjectTasks/${taskId}`;
  try {
    await updateDoc(doc(db, path), {
      gridX: sanitizeInt(placement.gridX, -500, 500),
      gridZ: sanitizeInt(placement.gridZ, -500, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Toggles non-project completion (sapling <-> grown tree) WITHOUT clearing hoursLogged.
 */
export async function toggleNonProjectCompletion(
  ownerUid: string,
  taskId: string,
  completed: boolean,
): Promise<void> {
  const path = `users/${ownerUid}/nonProjectTasks/${taskId}`;
  try {
    await updateDoc(doc(db, path), {
      completed,
      completedAt: completed ? new Date().toISOString() : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateNonProjectHours(
  ownerUid: string,
  taskId: string,
  hoursLogged: number | null,
): Promise<void> {
  const path = `users/${ownerUid}/nonProjectTasks/${taskId}`;
  try {
    await updateDoc(doc(db, path), {
      hoursLogged: sanitizeHours(hoursLogged),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateNonProjectDetails(
  ownerUid: string,
  taskId: string,
  patch: Partial<{
    title: string;
    category: string;
    deliverable: string;
    dueDate: string;
    treeVariant: TreeVariant;
    skillIds: string[];
  }>,
): Promise<void> {
  const path = `users/${ownerUid}/nonProjectTasks/${taskId}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) payload.title = clampString(patch.title, 160) || '未命名工作';
  if (patch.category !== undefined) payload.category = clampString(patch.category, 40) || '其他';
  if (patch.deliverable !== undefined) payload.deliverable = clampString(patch.deliverable, 500);
  if (patch.dueDate !== undefined) payload.dueDate = sanitizeDateString(patch.dueDate);
  if (patch.treeVariant !== undefined) payload.treeVariant = patch.treeVariant;
  if (patch.skillIds !== undefined) payload.skillIds = sanitizeSkillIds(patch.skillIds);
  try {
    await updateDoc(doc(db, path), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteNonProjectTask(ownerUid: string, taskId: string): Promise<void> {
  const path = `users/${ownerUid}/nonProjectTasks/${taskId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Annual Review & Skills Operations ---

export async function upsertAnnualReview(
  ownerUid: string,
  review: AnnualReview,
  existsInFirestore: boolean,
): Promise<void> {
  const yearId = String(Math.round(review.year));
  const path = `users/${ownerUid}/annualReviews/${yearId}`;
  const titleLine = clampString(review.titleLine, 120) || `${yearId} 年度工作總結`;
  const keywords = sanitizeKeywords(review.keywords, 12, 32);
  const summary = clampString(review.summary, 1200);
  const skills = sanitizeAnnualSkills(review.skills);

  try {
    if (existsInFirestore) {
      await updateDoc(doc(db, path), {
        titleLine,
        keywords,
        summary,
        skills,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, path), {
        ownerUid,
        year: sanitizeInt(review.year, 2000, 2100),
        titleLine,
        keywords,
        summary,
        skills,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      existsInFirestore ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

// --- Encrypted Account Security Profile (Password Hint) ---

export async function fetchDecryptedPasswordHint(
  ownerUid: string,
): Promise<{ hasHint: boolean; hint: string | null }> {
  const path = `users/${ownerUid}/profile/account`;
  try {
    const snap = await getDoc(doc(db, path));
    if (!snap.exists()) {
      return { hasHint: false, hint: null };
    }
    const data = snap.data();
    if (!data.hasHint || !data.hintCiphertext || !data.hintIv || !data.hintSalt) {
      return { hasHint: false, hint: null };
    }
    const hint = await decryptPasswordHint(ownerUid, {
      hintCiphertext: String(data.hintCiphertext),
      hintIv: String(data.hintIv),
      hintSalt: String(data.hintSalt),
    });
    return { hasHint: Boolean(hint), hint };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveEncryptedPasswordHint(
  ownerUid: string,
  plaintextHint: string,
): Promise<void> {
  const path = `users/${ownerUid}/profile/account`;
  const clean = clampString(plaintextHint, 120);
  const docRef = doc(db, path);

  try {
    const existingSnap = await getDoc(docRef);
    const hasHint = clean.length > 0;
    const envelope = hasHint
      ? await encryptPasswordHint(ownerUid, clean)
      : { hintCiphertext: '', hintIv: '', hintSalt: '' };

    if (existingSnap.exists()) {
      await updateDoc(docRef, {
        hasHint,
        hintCiphertext: envelope.hintCiphertext,
        hintIv: envelope.hintIv,
        hintSalt: envelope.hintSalt,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        ownerUid,
        hasHint,
        hintCiphertext: envelope.hintCiphertext,
        hintIv: envelope.hintIv,
        hintSalt: envelope.hintSalt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
