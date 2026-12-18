import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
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
import {
  addDaysIso,
  findNearestFreeSpot,
  generateSafeId,
  getTaiwanClockInfo,
} from '../domain/cityRules';
import {
  buildDefaultAnnualReview,
  extractYearFromDate,
  formatSkillAwardToast,
  resolveTaskSkillAward,
} from '../domain/analyticsEngine';
import { createIsolatedDemoCity } from '../data/demoCityData';
import {
  auth,
  googleProvider,
  isAuthorizedOwner,
  mapAuthErrorMessage,
  testFirestoreConnection,
  validateCustomAccount,
  validatePassword,
} from '../services/firebase';
import * as repo from '../services/cityRepository';

export type AuthMode = 'loading' | 'demo' | 'unauthorized' | 'owner';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  needsConsoleEnable?: boolean;
}

export interface CityStore {
  authMode: AuthMode;
  user: User | null;
  syncError: string | null;
  toastMessage: string | null;
  showToast: (msg: string) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithAccount: (account: string, password: string) => Promise<AuthActionResult>;
  registerWithAccount: (
    account: string,
    password: string,
    passwordHint?: string,
  ) => Promise<AuthActionResult>;
  fetchPasswordHint: () => Promise<{ hasHint: boolean; hint: string | null }>;
  savePasswordHint: (hint: string) => Promise<void>;
  signOutUser: () => Promise<void>;

  projects: Project[];
  stages: ProjectStage[];
  todos: ProjectTodo[];
  nonProjectTasks: NonProjectTask[];
  annualReviews: AnnualReview[];

  createProject: (input: {
    name: string;
    modelType: BuildingModelType;
    plannedCompletionDate: string;
  }) => Promise<string>;
  moveProject: (
    projectId: string,
    placement: { gridX: number; gridZ: number; rotation: RotationDeg },
  ) => Promise<void>;
  updateProjectMeta: (
    projectId: string,
    patch: Partial<{
      name: string;
      modelType: BuildingModelType;
      plannedCompletionDate: string;
      manualStatusOverride: ManualStatusOverride;
      completionBoundaryStageId: string;
    }>,
  ) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;

  createStage: (input: {
    projectId: string;
    name: string;
    role: StageRole;
    startDate: string;
    endDate: string;
    status: StageStatus;
  }) => Promise<string>;
  updateStage: (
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
  reorderStages: (projectId: string, orderedIds: string[]) => Promise<void>;
  deleteStage: (stageId: string) => Promise<void>;

  createTodo: (input: {
    projectId: string;
    stageId: string;
    title: string;
    assignee: string;
    deliverable: string;
    dueDate: string;
    checklist: ChecklistItem[];
    skillIds?: string[];
  }) => Promise<string>;
  toggleTodo: (todoId: string, completed: boolean) => Promise<void>;
  setTodoHours: (todoId: string, hoursLogged: number | null) => Promise<void>;
  toggleTodoStar: (todoId: string, starred: boolean) => Promise<void>;
  updateTodoDetails: (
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
  deleteTodo: (todoId: string) => Promise<void>;

  createNonProjectTask: (input: {
    title: string;
    category: string;
    deliverable: string;
    dueDate: string;
    treeVariant: TreeVariant;
    skillIds?: string[];
  }) => Promise<string>;
  moveNonProjectTask: (taskId: string, placement: { gridX: number; gridZ: number }) => Promise<void>;
  toggleNonProjectTask: (taskId: string, completed: boolean) => Promise<void>;
  setNonProjectHours: (taskId: string, hoursLogged: number | null) => Promise<void>;
  updateNonProjectDetails: (
    taskId: string,
    patch: Partial<{
      title: string;
      category: string;
      deliverable: string;
      dueDate: string;
      treeVariant: TreeVariant;
      skillIds: string[];
    }>,
  ) => Promise<void>;
  deleteNonProjectTask: (taskId: string) => Promise<void>;

  saveAnnualReview: (
    year: number,
    patch: Partial<Pick<AnnualReview, 'titleLine' | 'keywords' | 'summary' | 'skills'>>,
  ) => Promise<void>;
  addAnnualSkill: (
    year: number,
    skill: Omit<AnnualSkill, 'id'>,
  ) => Promise<void>;
  updateAnnualSkill: (
    year: number,
    skillId: string,
    patch: Partial<Omit<AnnualSkill, 'id'>>,
  ) => Promise<void>;
  deleteAnnualSkill: (year: number, skillId: string) => Promise<void>;
}

export function useCityStore(): CityStore {
  const [authMode, setAuthMode] = useState<AuthMode>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [stages, setStages] = useState<ProjectStage[]>([]);
  const [todos, setTodos] = useState<ProjectTodo[]>([]);
  const [nonProjectTasks, setNonProjectTasks] = useState<NonProjectTask[]>([]);
  const [annualReviews, setAnnualReviews] = useState<AnnualReview[]>([]);

  const unsubscribeRef = useRef<(() => void) | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
    }, 4200);
  }, []);

  const clearPersonalState = useCallback(() => {
    if (unsubscribeRef.current) {
      unsubscribeRef.current();
      unsubscribeRef.current = null;
    }
    setProjects([]);
    setStages([]);
    setTodos([]);
    setNonProjectTasks([]);
    setAnnualReviews([]);
    setSyncError(null);
  }, []);

  const loadDemoData = useCallback(() => {
    const demo = createIsolatedDemoCity();
    setProjects(demo.projects);
    setStages(demo.stages);
    setTodos(demo.todos);
    setNonProjectTasks(demo.nonProjectTasks);
    setAnnualReviews(demo.annualReviews);
  }, []);

  useEffect(() => {
    testFirestoreConnection();

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      // Always tear down previous listeners & wipe memory first when auth state changes
      clearPersonalState();
      setUser(nextUser);

      if (!nextUser) {
        setAuthMode('demo');
        loadDemoData();
        return;
      }

      if (!isAuthorizedOwner(nextUser)) {
        setAuthMode('unauthorized');
        return;
      }

      setAuthMode('owner');
      const unsubFirestore = repo.subscribeOwnerCity(nextUser.uid, {
        onProjects: setProjects,
        onStages: setStages,
        onTodos: setTodos,
        onNonProjectTasks: setNonProjectTasks,
        onAnnualReviews: setAnnualReviews,
        onError: (err) => {
          setSyncError(err.message);
        },
      });
      unsubscribeRef.current = unsubFirestore;
    });

    return () => {
      unsubAuth();
      clearPersonalState();
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [clearPersonalState, loadDemoData]);

  const signInWithGoogle = useCallback(async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('已登入 Google 帳號並同步雲端城市');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '登入取消或失敗';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('Google 登入未完成，請再試一次');
      }
    }
  }, [showToast]);

  const signInWithAccount = useCallback(
    async (account: string, password: string): Promise<AuthActionResult> => {
      const accountCheck = validateCustomAccount(account);
      if (!accountCheck.valid) {
        return { ok: false, error: accountCheck.error };
      }
      const passwordCheck = validatePassword(password);
      if (!passwordCheck.valid) {
        return { ok: false, error: passwordCheck.error };
      }

      try {
        await signInWithEmailAndPassword(auth, accountCheck.authEmail, password);
        showToast(`歡迎回來，${accountCheck.normalizedAccount}`);
        return { ok: true };
      } catch (err) {
        const mapped = mapAuthErrorMessage(err);
        return {
          ok: false,
          error: mapped.message,
          needsConsoleEnable: mapped.needsConsoleEnable,
        };
      }
    },
    [showToast],
  );

  const registerWithAccount = useCallback(
    async (
      account: string,
      password: string,
      passwordHint?: string,
    ): Promise<AuthActionResult> => {
      const accountCheck = validateCustomAccount(account);
      if (!accountCheck.valid) {
        return { ok: false, error: accountCheck.error };
      }
      const passwordCheck = validatePassword(password);
      if (!passwordCheck.valid) {
        return { ok: false, error: passwordCheck.error };
      }

      try {
        const cred = await createUserWithEmailAndPassword(auth, accountCheck.authEmail, password);
        await updateProfile(cred.user, { displayName: accountCheck.normalizedAccount });
        if (passwordHint && passwordHint.trim().length > 0) {
          try {
            await repo.saveEncryptedPasswordHint(cred.user.uid, passwordHint);
          } catch {
            // Account creation succeeded; hint can be saved later from Account Settings
          }
        }
        // Refresh local user reference so displayName renders immediately in header/modal
        setUser(auth.currentUser ?? cred.user);
        showToast(`註冊成功！已為「${accountCheck.normalizedAccount}」建立專屬雲端城市`);
        return { ok: true };
      } catch (err) {
        const mapped = mapAuthErrorMessage(err);
        return {
          ok: false,
          error: mapped.message,
          needsConsoleEnable: mapped.needsConsoleEnable,
        };
      }
    },
    [showToast],
  );

  const fetchPasswordHint = useCallback(async (): Promise<{
    hasHint: boolean;
    hint: string | null;
  }> => {
    if (authMode !== 'owner' || !user) {
      return { hasHint: false, hint: null };
    }
    return repo.fetchDecryptedPasswordHint(user.uid);
  }, [authMode, user]);

  const savePasswordHint = useCallback(
    async (hint: string): Promise<void> => {
      if (authMode !== 'owner' || !user) return;
      await repo.saveEncryptedPasswordHint(user.uid, hint);
      showToast(hint.trim() ? '已加密儲存密碼提示' : '已清除密碼提示');
    },
    [authMode, showToast, user],
  );

  const signOutUser = useCallback(async () => {
    clearPersonalState();
    await signOut(auth);
    showToast('已登出並清除畫面個人紀錄');
  }, [clearPersonalState, showToast]);

  const isOwnerLive = authMode === 'owner' && user !== null;
  const ownerUid = user?.uid ?? 'demo_visitor';

  const createProject = useCallback(
    async (input: { name: string; modelType: BuildingModelType; plannedCompletionDate: string }) => {
      const spot = findNearestFreeSpot(input.modelType, 0, projects, nonProjectTasks);
      if (isOwnerLive) {
        const id = await repo.createProjectWithDefaults(ownerUid, {
          ...input,
          gridX: spot.gridX,
          gridZ: spot.gridZ,
        });
        showToast(`已新增專案「${input.name}」並建立預定地`);
        return id;
      }
      const projectId = generateSafeId('proj');
      const today = getTaiwanClockInfo().todayIso;
      const newStages: ProjectStage[] = DEFAULT_STAGE_TEMPLATES.map((tpl, idx) => ({
        id: `${projectId}_st_${idx}`,
        ownerUid: 'demo_visitor',
        projectId,
        name: tpl.name,
        order: idx,
        role: tpl.role,
        startDate: addDaysIso(today, idx * 4),
        endDate: addDaysIso(today, idx * 4 + 6),
        status: 'pending',
      }));
      const newProject: Project = {
        id: projectId,
        ownerUid: 'demo_visitor',
        name: input.name.trim() || '未命名專案',
        modelType: input.modelType,
        plannedCompletionDate: input.plannedCompletionDate,
        gridX: spot.gridX,
        gridZ: spot.gridZ,
        rotation: 0,
        manualStatusOverride: 'auto',
        completionBoundaryStageId: newStages[newStages.length - 1].id,
      };
      setProjects((prev) => [...prev, newProject]);
      setStages((prev) => [...prev, ...newStages]);
      showToast(`已於示範城市新增「${newProject.name}」`);
      return projectId;
    },
    [isOwnerLive, nonProjectTasks, ownerUid, projects, showToast],
  );

  const moveProject = useCallback(
    async (projectId: string, placement: { gridX: number; gridZ: number; rotation: RotationDeg }) => {
      if (isOwnerLive) {
        await repo.updateProjectPlacement(ownerUid, projectId, placement);
        return;
      }
      setProjects((prev) =>
        prev.map((p) => (p.id === projectId ? { ...p, ...placement } : p)),
      );
    },
    [isOwnerLive, ownerUid],
  );

  const updateProjectMeta = useCallback(
    async (
      projectId: string,
      patch: Partial<{
        name: string;
        modelType: BuildingModelType;
        plannedCompletionDate: string;
        manualStatusOverride: ManualStatusOverride;
        completionBoundaryStageId: string;
      }>,
    ) => {
      if (isOwnerLive) {
        await repo.updateProjectMeta(ownerUid, projectId, patch);
        return;
      }
      setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, ...patch } : p)));
    },
    [isOwnerLive, ownerUid],
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      const stageIds = stages.filter((s) => s.projectId === projectId).map((s) => s.id);
      const todoIds = todos.filter((t) => t.projectId === projectId).map((t) => t.id);
      if (isOwnerLive) {
        await repo.deleteProjectCascade(ownerUid, projectId, stageIds, todoIds);
      } else {
        setProjects((prev) => prev.filter((p) => p.id !== projectId));
        setStages((prev) => prev.filter((s) => s.projectId !== projectId));
        setTodos((prev) => prev.filter((t) => t.projectId !== projectId));
      }
      showToast('已刪除專案與對應建築');
    },
    [isOwnerLive, ownerUid, showToast, stages, todos],
  );

  const createStage = useCallback(
    async (input: {
      projectId: string;
      name: string;
      role: StageRole;
      startDate: string;
      endDate: string;
      status: StageStatus;
    }) => {
      const existing = stages.filter((s) => s.projectId === input.projectId);
      const nextOrder = existing.length > 0 ? Math.max(...existing.map((s) => s.order)) + 1 : 0;
      if (isOwnerLive) {
        const id = await repo.createProjectStage(ownerUid, { ...input, order: nextOrder });
        showToast(`已新增階段「${input.name}」`);
        return id;
      }
      const id = generateSafeId('stg');
      setStages((prev) => [
        ...prev,
        { id, ownerUid: 'demo_visitor', ...input, order: nextOrder },
      ]);
      showToast(`已新增階段「${input.name}」`);
      return id;
    },
    [isOwnerLive, ownerUid, showToast, stages],
  );

  const updateStage = useCallback(
    async (
      stageId: string,
      patch: Partial<{
        name: string;
        order: number;
        role: StageRole;
        startDate: string;
        endDate: string;
        status: StageStatus;
      }>,
    ) => {
      if (isOwnerLive) {
        await repo.updateProjectStage(ownerUid, stageId, patch);
        return;
      }
      setStages((prev) => prev.map((s) => (s.id === stageId ? { ...s, ...patch } : s)));
    },
    [isOwnerLive, ownerUid],
  );

  const reorderStages = useCallback(
    async (_projectId: string, orderedIds: string[]) => {
      if (isOwnerLive) {
        await repo.reorderProjectStages(ownerUid, orderedIds);
        return;
      }
      setStages((prev) =>
        prev.map((s) => {
          const idx = orderedIds.indexOf(s.id);
          return idx >= 0 ? { ...s, order: idx } : s;
        }),
      );
    },
    [isOwnerLive, ownerUid],
  );

  const deleteStage = useCallback(
    async (stageId: string) => {
      const todoIdsInStage = todos.filter((t) => t.stageId === stageId).map((t) => t.id);
      if (isOwnerLive) {
        await repo.deleteProjectStage(ownerUid, stageId, todoIdsInStage);
      } else {
        setStages((prev) => prev.filter((s) => s.id !== stageId));
        setTodos((prev) => prev.filter((t) => t.stageId !== stageId));
      }
      showToast('已刪除階段');
    },
    [isOwnerLive, ownerUid, showToast, todos],
  );

  const getActiveYearSkills = useCallback(() => {
    const currentYear = extractYearFromDate(getTaiwanClockInfo().todayIso) ?? 2026;
    const review =
      annualReviews.find((r) => r.year === currentYear) ??
      buildDefaultAnnualReview(currentYear, ownerUid);
    return review.skills;
  }, [annualReviews, ownerUid]);

  const createTodo = useCallback(
    async (input: {
      projectId: string;
      stageId: string;
      title: string;
      assignee: string;
      deliverable: string;
      dueDate: string;
      checklist: ChecklistItem[];
      skillIds?: string[];
    }) => {
      if (isOwnerLive) {
        const id = await repo.createProjectTodo(ownerUid, input);
        showToast('已新增待辦細項');
        return id;
      }
      const id = generateSafeId('todo');
      setTodos((prev) => [
        ...prev,
        {
          id,
          ownerUid: 'demo_visitor',
          ...input,
          completed: false,
          completedAt: null,
          starred: false,
          hoursLogged: null,
        },
      ]);
      showToast('已新增待辦細項');
      return id;
    },
    [isOwnerLive, ownerUid, showToast],
  );

  const toggleTodo = useCallback(
    async (todoId: string, completed: boolean) => {
      const targetTodo = todos.find((t) => t.id === todoId);
      if (isOwnerLive) {
        await repo.toggleTodoCompletion(ownerUid, todoId, completed);
      } else {
        // Preserves existing hoursLogged when toggling!
        setTodos((prev) =>
          prev.map((t) =>
            t.id === todoId
              ? { ...t, completed, completedAt: completed ? new Date().toISOString() : null }
              : t,
          ),
        );
      }

      if (completed && targetTodo && targetTodo.assignee === '我') {
        const proj = projects.find((p) => p.id === targetTodo.projectId);
        const stg = stages.find((s) => s.id === targetTodo.stageId);
        const award = resolveTaskSkillAward(
          targetTodo,
          `${proj?.name ?? ''} ${stg?.name ?? ''}`,
          getActiveYearSkills(),
        );
        showToast(formatSkillAwardToast('完成待辦！', award));
      }
    },
    [getActiveYearSkills, isOwnerLive, ownerUid, projects, showToast, stages, todos],
  );

  const setTodoHours = useCallback(
    async (todoId: string, hoursLogged: number | null) => {
      if (isOwnerLive) {
        await repo.updateTodoHours(ownerUid, todoId, hoursLogged);
      } else {
        setTodos((prev) =>
          prev.map((t) => (t.id === todoId ? { ...t, hoursLogged } : t)),
        );
      }
      showToast(hoursLogged === null ? '已改回工時待補' : `已儲存工時 ${hoursLogged} 小時`);
    },
    [isOwnerLive, ownerUid, showToast],
  );

  const toggleTodoStar = useCallback(
    async (todoId: string, starred: boolean) => {
      if (isOwnerLive) {
        await repo.toggleTodoStar(ownerUid, todoId, starred);
        return;
      }
      setTodos((prev) => prev.map((t) => (t.id === todoId ? { ...t, starred } : t)));
    },
    [isOwnerLive, ownerUid],
  );

  const updateTodoDetails = useCallback(
    async (
      todoId: string,
      patch: Partial<{
        title: string;
        assignee: string;
        deliverable: string;
        dueDate: string;
        checklist: ChecklistItem[];
        skillIds: string[];
      }>,
    ) => {
      if (isOwnerLive) {
        await repo.updateTodoDetails(ownerUid, todoId, patch);
        return;
      }
      setTodos((prev) => prev.map((t) => (t.id === todoId ? { ...t, ...patch } : t)));
    },
    [isOwnerLive, ownerUid],
  );

  const deleteTodo = useCallback(
    async (todoId: string) => {
      if (isOwnerLive) {
        await repo.deleteProjectTodo(ownerUid, todoId);
      } else {
        setTodos((prev) => prev.filter((t) => t.id !== todoId));
      }
      showToast('已刪除待辦');
    },
    [isOwnerLive, ownerUid, showToast],
  );

  const createNonProjectTask = useCallback(
    async (input: {
      title: string;
      category: string;
      deliverable: string;
      dueDate: string;
      treeVariant: TreeVariant;
      skillIds?: string[];
    }) => {
      const spot = findNearestFreeSpot('tree', 0, projects, nonProjectTasks);
      if (isOwnerLive) {
        const id = await repo.createNonProjectTask(ownerUid, {
          ...input,
          gridX: spot.gridX,
          gridZ: spot.gridZ,
        });
        showToast('已加入待辦並在城市種下一棵小樹苗');
        return id;
      }
      const id = generateSafeId('np');
      setNonProjectTasks((prev) => [
        ...prev,
        {
          id,
          ownerUid: 'demo_visitor',
          ...input,
          completed: false,
          completedAt: null,
          hoursLogged: null,
          gridX: spot.gridX,
          gridZ: spot.gridZ,
        },
      ]);
      showToast('已加入待辦並在城市種下一棵小樹苗');
      return id;
    },
    [isOwnerLive, nonProjectTasks, ownerUid, projects, showToast],
  );

  const moveNonProjectTask = useCallback(
    async (taskId: string, placement: { gridX: number; gridZ: number }) => {
      if (isOwnerLive) {
        await repo.updateNonProjectPlacement(ownerUid, taskId, placement);
        return;
      }
      setNonProjectTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, ...placement } : t)),
      );
    },
    [isOwnerLive, ownerUid],
  );

  const toggleNonProjectTask = useCallback(
    async (taskId: string, completed: boolean) => {
      const targetTask = nonProjectTasks.find((t) => t.id === taskId);
      if (isOwnerLive) {
        await repo.toggleNonProjectCompletion(ownerUid, taskId, completed);
      } else {
        // Preserves existing hoursLogged!
        setNonProjectTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? { ...t, completed, completedAt: completed ? new Date().toISOString() : null }
              : t,
          ),
        );
      }
      if (completed && targetTask) {
        const award = resolveTaskSkillAward(
          targetTask,
          `非專案 ${targetTask.category}`,
          getActiveYearSkills(),
        );
        showToast(formatSkillAwardToast('工作完成！小樹苗已長成大樹', award));
      } else {
        showToast(completed ? '工作完成！小樹苗已長成大樹' : '已取消完成，大樹退回小樹苗');
      }
    },
    [getActiveYearSkills, isOwnerLive, nonProjectTasks, ownerUid, showToast],
  );

  const setNonProjectHours = useCallback(
    async (taskId: string, hoursLogged: number | null) => {
      if (isOwnerLive) {
        await repo.updateNonProjectHours(ownerUid, taskId, hoursLogged);
      } else {
        setNonProjectTasks((prev) =>
          prev.map((t) => (t.id === taskId ? { ...t, hoursLogged } : t)),
        );
      }
      showToast(hoursLogged === null ? '已改回工時待補' : `已儲存工時 ${hoursLogged} 小時`);
    },
    [isOwnerLive, ownerUid, showToast],
  );

  const updateNonProjectDetails = useCallback(
    async (
      taskId: string,
      patch: Partial<{
        title: string;
        category: string;
        deliverable: string;
        dueDate: string;
        treeVariant: TreeVariant;
        skillIds: string[];
      }>,
    ) => {
      if (isOwnerLive) {
        await repo.updateNonProjectDetails(ownerUid, taskId, patch);
        return;
      }
      setNonProjectTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
      );
    },
    [isOwnerLive, ownerUid],
  );

  const deleteNonProjectTask = useCallback(
    async (taskId: string) => {
      if (isOwnerLive) {
        await repo.deleteNonProjectTask(ownerUid, taskId);
      } else {
        setNonProjectTasks((prev) => prev.filter((t) => t.id !== taskId));
      }
      showToast('已刪除工作與對應樹木');
    },
    [isOwnerLive, ownerUid, showToast],
  );

  const saveAnnualReview = useCallback(
    async (
      year: number,
      patch: Partial<Pick<AnnualReview, 'titleLine' | 'keywords' | 'summary' | 'skills'>>,
    ) => {
      const existing = annualReviews.find((r) => r.year === year);
      const base = existing ?? buildDefaultAnnualReview(year, ownerUid);
      const merged: AnnualReview = {
        ...base,
        ...patch,
        id: String(year),
        ownerUid,
        year,
      };
      if (isOwnerLive) {
        await repo.upsertAnnualReview(ownerUid, merged, Boolean(existing));
      } else {
        setAnnualReviews((prev) => {
          const exists = prev.some((r) => r.year === year);
          return exists ? prev.map((r) => (r.year === year ? merged : r)) : [...prev, merged];
        });
      }
    },
    [annualReviews, isOwnerLive, ownerUid],
  );

  const addAnnualSkill = useCallback(
    async (year: number, skill: Omit<AnnualSkill, 'id'>) => {
      const existing = annualReviews.find((r) => r.year === year);
      const base = existing ?? buildDefaultAnnualReview(year, ownerUid);
      if (base.skills.length >= 20) {
        showToast('每個年度最多可設定 20 項能力');
        return;
      }
      const nextSkill: AnnualSkill = {
        id: generateSafeId('skill'),
        name: skill.name.trim().slice(0, 60) || '自訂能力',
        keywords: skill.keywords
          .map((k) => k.trim().slice(0, 32))
          .filter(Boolean)
          .slice(0, 20),
        targetXp: Math.max(50, Math.min(10000, Math.round(skill.targetXp || 200))),
      };
      await saveAnnualReview(year, { skills: [...base.skills, nextSkill] });
      showToast(`已新增年度能力「${nextSkill.name}」`);
    },
    [annualReviews, ownerUid, saveAnnualReview, showToast],
  );

  const updateAnnualSkill = useCallback(
    async (year: number, skillId: string, patch: Partial<Omit<AnnualSkill, 'id'>>) => {
      const existing = annualReviews.find((r) => r.year === year);
      const base = existing ?? buildDefaultAnnualReview(year, ownerUid);
      const nextSkills = base.skills.map((s) =>
        s.id === skillId
          ? {
              ...s,
              ...patch,
              name: (patch.name ?? s.name).trim().slice(0, 60) || s.name,
              targetXp: Math.max(
                50,
                Math.min(10000, Math.round(patch.targetXp ?? s.targetXp)),
              ),
            }
          : s,
      );
      await saveAnnualReview(year, { skills: nextSkills });
      showToast('已更新年度能力設定');
    },
    [annualReviews, ownerUid, saveAnnualReview, showToast],
  );

  const deleteAnnualSkill = useCallback(
    async (year: number, skillId: string) => {
      const existing = annualReviews.find((r) => r.year === year);
      const base = existing ?? buildDefaultAnnualReview(year, ownerUid);
      const nextSkills = base.skills.filter((s) => s.id !== skillId);
      await saveAnnualReview(year, { skills: nextSkills });
      showToast('已移除年度能力項目');
    },
    [annualReviews, ownerUid, saveAnnualReview, showToast],
  );

  return {
    authMode,
    user,
    syncError,
    toastMessage,
    showToast,
    signInWithGoogle,
    signInWithAccount,
    registerWithAccount,
    fetchPasswordHint,
    savePasswordHint,
    signOutUser,
    projects,
    stages,
    todos,
    nonProjectTasks,
    annualReviews,
    createProject,
    moveProject,
    updateProjectMeta,
    deleteProject,
    createStage,
    updateStage,
    reorderStages,
    deleteStage,
    createTodo,
    toggleTodo,
    setTodoHours,
    toggleTodoStar,
    updateTodoDetails,
    deleteTodo,
    createNonProjectTask,
    moveNonProjectTask,
    toggleNonProjectTask,
    setNonProjectHours,
    updateNonProjectDetails,
    deleteNonProjectTask,
    saveAnnualReview,
    addAnnualSkill,
    updateAnnualSkill,
    deleteAnnualSkill,
  };
}
