import React, { useMemo, useState } from 'react';
import { Check, Plus, Sparkles, Sprout, Trash2, Trees, X } from 'lucide-react';
import {
  AnnualSkill,
  BUILDING_CATALOG,
  BuildingModelType,
  NonProjectTask,
  Project,
  TreeVariant,
} from '../types/projectCity';
import { addDaysIso, getTaiwanClockInfo } from '../domain/cityRules';
import { resolveTaskSkillAward } from '../domain/analyticsEngine';
import { BuildingPreviewSvg } from './BuildingPreviewSvg';

interface NewProjectModalProps {
  onClose: () => void;
  onSubmit: (input: {
    name: string;
    modelType: BuildingModelType;
    plannedCompletionDate: string;
  }) => Promise<void>;
}

export const NewProjectModal: React.FC<NewProjectModalProps> = ({ onClose, onSubmit }) => {
  const defaultPlanned = addDaysIso(getTaiwanClockInfo().todayIso, 60);
  const [name, setName] = useState('');
  const [plannedCompletionDate, setPlannedCompletionDate] = useState(defaultPlanned);
  const [modelType, setModelType] = useState<BuildingModelType>('apartment_teal');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit({
        name: name.trim(),
        modelType,
        plannedCompletionDate,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 p-3 md:p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#F3F5F8] p-5 shadow-2xl max-h-[90vh] overflow-y-auto space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">新增專案建築</h3>
            <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
              建立後將自動帶入 12 個預設階段，並於城市落下一塊「準備開工」預定地
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1.5">專案名稱</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：2026 官網改版計畫"
              maxLength={120}
              required
              autoFocus
              className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">預定完成時間</label>
            <input
              type="date"
              value={plannedCompletionDate}
              onChange={(e) => setPlannedCompletionDate(e.target.value)}
              required
              className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-2.5 text-sm font-mono-num"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-2">
              挑選完工後的建築造型（之後隨時可換）
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {BUILDING_CATALOG.map((spec) => (
                <button
                  key={spec.id}
                  type="button"
                  onClick={() => setModelType(spec.id)}
                  className={`flex flex-col items-center p-2.5 rounded-2xl border transition-colors ${
                    modelType === spec.id
                      ? 'border-[#5CA6A8] bg-[#5CA6A8]/12'
                      : 'border-black/10 dark:border-white/12 hover:bg-black/4 dark:hover:bg-white/5'
                  }`}
                >
                  <BuildingPreviewSvg modelType={spec.id} status="completed" size={64} />
                  <span className="mt-1 text-xs font-semibold">{spec.name}</span>
                  <span className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                    {spec.footprintLabel}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm font-semibold"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-[#5CA6A8] text-white text-sm font-bold hover:opacity-95 disabled:opacity-50"
          >
            {submitting ? '建立中...' : '建立預定地'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface NewNonProjectModalProps {
  availableSkills?: AnnualSkill[];
  existingCategories?: string[];
  onClose: () => void;
  onSubmit: (input: {
    title: string;
    category: string;
    deliverable: string;
    dueDate: string;
    treeVariant: TreeVariant;
    skillIds?: string[];
  }) => Promise<void>;
}

const DEFAULT_CATEGORIES = ['平面設計', '展覽影片', '品牌素材', '內部提案', '活動支援', '其他'];
const CUSTOM_CATEGORY_STORAGE_KEY = 'project_city_custom_categories_v1';
const ADD_CUSTOM_CATEGORY_VALUE = '__add_custom_category__';

function readStoredCustomCategories(): string[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_CATEGORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => String(item).trim().slice(0, 40))
      .filter((item) => item.length > 0);
  } catch {
    return [];
  }
}

function writeStoredCustomCategories(list: string[]) {
  try {
    window.localStorage.setItem(CUSTOM_CATEGORY_STORAGE_KEY, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

export const NewNonProjectModal: React.FC<NewNonProjectModalProps> = ({
  availableSkills = [],
  existingCategories = [],
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [customCategories, setCustomCategories] = useState<string[]>(() =>
    readStoredCustomCategories(),
  );
  const [category, setCategory] = useState('平面設計');
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryDraft, setNewCategoryDraft] = useState('');
  const [deliverable, setDeliverable] = useState('');
  const [dueDate, setDueDate] = useState(addDaysIso(getTaiwanClockInfo().todayIso, 3));
  const [treeVariant, setTreeVariant] = useState<TreeVariant>('round');
  const [submitting, setSubmitting] = useState(false);

  const categoryOptions = useMemo(() => {
    const merged = [
      ...DEFAULT_CATEGORIES,
      ...existingCategories.map((c) => c.trim()).filter(Boolean),
      ...customCategories,
    ];
    return Array.from(new Set(merged));
  }, [customCategories, existingCategories]);

  const effectiveCategory = useMemo(() => {
    if (addingCategory && newCategoryDraft.trim().length > 0) {
      return newCategoryDraft.trim().slice(0, 40);
    }
    return category;
  }, [addingCategory, category, newCategoryDraft]);

  // System automatically determines corresponding annual skills from category (+ title/deliverable)
  const autoMatchedSkills = useMemo(() => {
    if (availableSkills.length === 0) return [];
    return resolveTaskSkillAward(
      {
        title,
        deliverable,
        category: effectiveCategory,
        hoursLogged: null,
      },
      `非專案 ${effectiveCategory}`,
      availableSkills,
    ).matchedSkills;
  }, [availableSkills, deliverable, effectiveCategory, title]);

  const commitNewCategory = () => {
    const clean = newCategoryDraft.trim().slice(0, 40);
    if (!clean) {
      setAddingCategory(false);
      return;
    }
    if (!categoryOptions.includes(clean)) {
      const next = [...customCategories, clean];
      setCustomCategories(next);
      writeStoredCustomCategories(next);
    }
    setCategory(clean);
    setNewCategoryDraft('');
    setAddingCategory(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || submitting) return;

    const finalCategory = effectiveCategory || '其他';
    if (addingCategory && newCategoryDraft.trim()) {
      commitNewCategory();
    }

    setSubmitting(true);
    try {
      await onSubmit({
        title: title.trim(),
        category: finalCategory,
        deliverable: deliverable.trim(),
        dueDate,
        treeVariant,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 p-3 md:p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-3xl bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#F3F5F8] p-5 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold">新增非專案工作</h3>
            <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
              會先加入「我的工作」待辦區並種下一棵小樹苗，完成後成長為大樹
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold mb-1.5">工作名稱</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例如：展覽主視覺海報完稿"
              maxLength={160}
              required
              autoFocus
              className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-2.5 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold">類別</label>
                <button
                  type="button"
                  onClick={() => setAddingCategory((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#5CA6A8] hover:opacity-80"
                >
                  <Plus className="w-3 h-3" />
                  {addingCategory ? '返回選單' : '新增類別'}
                </button>
              </div>
              {addingCategory ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newCategoryDraft}
                    onChange={(e) => setNewCategoryDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitNewCategory();
                      }
                    }}
                    placeholder="輸入新類別名稱"
                    maxLength={40}
                    autoFocus
                    className="min-w-0 flex-1 rounded-xl border border-[#5CA6A8] bg-[#FAF9F6] dark:bg-[#1B2436] px-2.5 py-2.5 text-sm focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={commitNewCategory}
                    className="shrink-0 h-[42px] px-2.5 rounded-xl bg-[#5CA6A8] text-white text-xs font-bold"
                  >
                    加入
                  </button>
                </div>
              ) : (
                <select
                  value={category}
                  onChange={(e) => {
                    if (e.target.value === ADD_CUSTOM_CATEGORY_VALUE) {
                      setAddingCategory(true);
                      return;
                    }
                    setCategory(e.target.value);
                  }}
                  className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3 py-2.5 text-sm"
                >
                  {categoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value={ADD_CUSTOM_CATEGORY_VALUE}>＋ 新增自訂類別…</option>
                </select>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5">預計完成日</label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3 py-2.5 text-sm font-mono-num"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">交付內容（選填）</label>
            <input
              type="text"
              value={deliverable}
              onChange={(e) => setDeliverable(e.target.value)}
              placeholder="例如：印刷用 PDF + 社群預覽圖"
              maxLength={500}
              className="w-full rounded-xl border border-black/15 dark:border-white/15 bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1.5">長成後的樹種（佔 1×1 格）</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['round', '圓葉暖綠大樹'],
                  ['conical', '針葉霧綠松樹'],
                ] as [TreeVariant, string][]
              ).map(([variant, label]) => (
                <button
                  key={variant}
                  type="button"
                  onClick={() => setTreeVariant(variant)}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                    treeVariant === variant
                      ? 'border-[#5CA6A8] bg-[#5CA6A8]/12 text-[#5CA6A8]'
                      : 'border-black/12 dark:border-white/15'
                  }`}
                >
                  <Trees className="w-4 h-4" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          {availableSkills.length > 0 && (
            <div className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] border border-black/8 dark:border-white/10 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-[#5CA6A8]" />
                  對應年度能力（依類別自動判定）
                </span>
                <span className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                  類別：{effectiveCategory}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {autoMatchedSkills.map((sk) => (
                  <span
                    key={sk.id}
                    className="px-2.5 py-1 rounded-xl text-xs font-bold bg-[#5CA6A8]/14 text-[#3F8486] dark:text-[#7FD0D2] border border-[#5CA6A8]/30"
                  >
                    {sk.name}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                系統將依「{effectiveCategory}」類別與工作內容自動對應，完成時累積經驗值。
              </p>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-black/15 dark:border-white/15 text-sm font-semibold"
          >
            取消
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-5 py-2.5 rounded-xl bg-[#5CA6A8] text-white text-sm font-bold hover:opacity-95 disabled:opacity-50"
          >
            {submitting ? '種植中...' : '種下小樹苗'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface TreeInspectorModalProps {
  task: NonProjectTask;
  onClose: () => void;
  onToggleComplete: (taskId: string, completed: boolean) => Promise<void>;
  onSetHours: (taskId: string, hours: number | null) => Promise<void>;
  onDelete: (taskId: string) => Promise<void>;
}

export const TreeInspectorModal: React.FC<TreeInspectorModalProps> = ({
  task,
  onClose,
  onToggleComplete,
  onSetHours,
  onDelete,
}) => {
  const [hourDraft, setHourDraft] = useState(
    task.hoursLogged !== null ? String(task.hoursLogged) : '1.0',
  );
  const [showHoursBox, setShowHoursBox] = useState(task.completed && task.hoursLogged === null);

  const handleToggle = async () => {
    const next = !task.completed;
    await onToggleComplete(task.id, next);
    if (next) {
      setShowHoursBox(true);
      setHourDraft(task.hoursLogged !== null ? String(task.hoursLogged) : '1.0');
    }
  };

  const handleSaveHours = async () => {
    const val = Number(hourDraft);
    if (Number.isNaN(val) || val < 0) return;
    await onSetHours(task.id, val);
    setShowHoursBox(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40 p-3 md:p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#F3F5F8] p-5 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#8FA97F]/18 text-[#638055] dark:text-[#A8C998] flex items-center justify-center shrink-0">
              {task.completed ? <Trees className="w-5 h-5" /> : <Sprout className="w-5 h-5" />}
            </div>
            <div>
              <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2]">
                {task.category} · {task.completed ? '已長成大樹' : '成長中小樹苗'}
              </p>
              <h3 className="text-base font-bold leading-snug">{task.title}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-1.5 text-sm">
          {task.deliverable && (
            <p className="text-[#6E7278] dark:text-[#A2AFC2]">交付成果：{task.deliverable}</p>
          )}
          <div className="flex items-center justify-between text-xs pt-2 border-t border-black/8 dark:border-white/10">
            <span className="text-[#6E7278] dark:text-[#A2AFC2] font-mono-num">
              {task.dueDate ? `期限 ${task.dueDate}` : '未設定期限'}
            </span>
            <button
              type="button"
              onClick={() => setShowHoursBox((v) => !v)}
              className={`font-semibold ${
                task.completed && task.hoursLogged === null
                  ? 'text-[#E69C6C]'
                  : 'text-[#5CA6A8] font-mono-num'
              }`}
            >
              {task.hoursLogged !== null
                ? `已紀錄 ${task.hoursLogged}h（修改）`
                : task.completed
                  ? '工時待補（點此填寫）'
                  : '尚未填寫工時'}
            </button>
          </div>
        </div>

        {showHoursBox && (
          <div className="rounded-2xl bg-[#F5EFE6] dark:bg-[#2B384F] p-3 space-y-2">
            <p className="text-xs font-bold">順手填寫實際工時</p>
            <div className="flex items-center gap-1.5">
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
                onClick={handleSaveHours}
                className="ml-auto px-3 py-1.5 rounded-lg bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white text-xs font-semibold"
              >
                儲存
              </button>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={async () => {
              await onDelete(task.id);
              onClose();
            }}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-[#D1644B] hover:bg-[#D1644B]/10"
          >
            <Trash2 className="w-3.5 h-3.5" />
            移除
          </button>
          <button
            type="button"
            onClick={handleToggle}
            className="flex-1 py-2.5 px-4 rounded-xl bg-[#5CA6A8] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-95"
          >
            <Check className="w-4 h-4" />
            {task.completed ? '取消完成（退回小樹苗）' : '完成工作（長成大樹）'}
          </button>
        </div>
      </div>
    </div>
  );
};

interface DeleteConfirmModalProps {
  project: Project;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export const DeleteConfirmModal: React.FC<DeleteConfirmModalProps> = ({
  project,
  onCancel,
  onConfirm,
}) => {
  const [deleting, setDeleting] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#F3F5F8] p-5 shadow-2xl space-y-4">
        <h3 className="text-base font-bold">確認刪除專案？</h3>
        <p className="text-sm text-[#6E7278] dark:text-[#A2AFC2] leading-relaxed">
          即將刪除「<span className="font-bold text-[#2B2D2F] dark:text-white">{project.name}</span>
          」及其建築、所有階段、待辦與工時紀錄，此操作無法復原。
        </p>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-black/15 dark:border-white/15 text-sm font-semibold"
          >
            保留專案
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true);
              await onConfirm();
              onCancel();
            }}
            className="px-4 py-2 rounded-xl bg-[#D1644B] text-white text-sm font-bold disabled:opacity-50"
          >
            {deleting ? '刪除中...' : '確認刪除'}
          </button>
        </div>
      </div>
    </div>
  );
};
