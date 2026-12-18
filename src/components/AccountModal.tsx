import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  LogOut,
  Pencil,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { AuthActionResult, AuthMode } from '../hooks/useCityStore';
import {
  FIREBASE_AUTH_PROVIDERS_URL,
  getUserAccountLabel,
  isPasswordProviderUser,
} from '../services/firebase';

interface AccountModalProps {
  authMode: AuthMode;
  user: User | null;
  onClose: () => void;
  onSignInGoogle: () => Promise<void>;
  onSignInAccount: (account: string, password: string) => Promise<AuthActionResult>;
  onRegisterAccount: (
    account: string,
    password: string,
    passwordHint?: string,
  ) => Promise<AuthActionResult>;
  onFetchPasswordHint: () => Promise<{ hasHint: boolean; hint: string | null }>;
  onSavePasswordHint: (hint: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

type FormTab = 'login' | 'register';

export const AccountModal: React.FC<AccountModalProps> = ({
  authMode,
  user,
  onClose,
  onSignInGoogle,
  onSignInAccount,
  onRegisterAccount,
  onFetchPasswordHint,
  onSavePasswordHint,
  onSignOut,
}) => {
  const [copiedUid, setCopiedUid] = useState(false);
  const [tab, setTab] = useState<FormTab>('login');
  const [accountInput, setAccountInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [registerHintInput, setRegisterHintInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegisterHint, setShowRegisterHint] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [needsConsoleEnable, setNeedsConsoleEnable] = useState(false);

  // Encrypted password-hint state (strictly masked by default; plaintext only in transient memory)
  const [hasStoredHint, setHasStoredHint] = useState(false);
  const [revealedHint, setRevealedHint] = useState<string | null>(null);
  const [loadingHint, setLoadingHint] = useState(false);
  const [editingHint, setEditingHint] = useState(false);
  const [editHintDraft, setEditHintDraft] = useState('');
  const [showEditHint, setShowEditHint] = useState(false);
  const [savingHint, setSavingHint] = useState(false);

  const accountLabel = getUserAccountLabel(user);
  const isPasswordUser = isPasswordProviderUser(user);

  // Check whether an encrypted hint exists without revealing plaintext
  useEffect(() => {
    let active = true;
    if (authMode === 'owner' && user) {
      onFetchPasswordHint()
        .then((res) => {
          if (active) setHasStoredHint(res.hasHint);
        })
        .catch(() => {
          // Ignore non-fatal status check failure
        });
    } else {
      setHasStoredHint(false);
      setRevealedHint(null);
      setEditingHint(false);
    }
    return () => {
      active = false;
      setRevealedHint(null);
    };
  }, [authMode, onFetchPasswordHint, user]);

  const handleCopyUid = async () => {
    if (!user?.uid) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleToggleRevealHint = async () => {
    if (revealedHint !== null) {
      setRevealedHint(null);
      return;
    }
    setLoadingHint(true);
    try {
      const res = await onFetchPasswordHint();
      setHasStoredHint(res.hasHint);
      setRevealedHint(res.hint ?? '');
    } finally {
      setLoadingHint(false);
    }
  };

  const handleSaveHint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingHint) return;
    setSavingHint(true);
    try {
      await onSavePasswordHint(editHintDraft);
      const hasNext = editHintDraft.trim().length > 0;
      setHasStoredHint(hasNext);
      setRevealedHint(null);
      setEditHintDraft('');
      setEditingHint(false);
      setShowEditHint(false);
    } finally {
      setSavingHint(false);
    }
  };

  const switchTab = (next: FormTab) => {
    setTab(next);
    setFormError(null);
    setNeedsConsoleEnable(false);
    setPasswordInput('');
    setConfirmPasswordInput('');
    setRegisterHintInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setFormError(null);
    setNeedsConsoleEnable(false);

    if (tab === 'register' && passwordInput !== confirmPasswordInput) {
      setFormError('兩次輸入的密碼不一致，請重新確認。');
      return;
    }

    setSubmitting(true);
    try {
      const result =
        tab === 'login'
          ? await onSignInAccount(accountInput, passwordInput)
          : await onRegisterAccount(accountInput, passwordInput, registerHintInput);

      if (result.ok) {
        setPasswordInput('');
        setConfirmPasswordInput('');
        setRegisterHintInput('');
        onClose();
      } else {
        setFormError(result.error ?? '操作未完成，請再試一次。');
        setNeedsConsoleEnable(Boolean(result.needsConsoleEnable));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/45 p-3 md:p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#232E42] text-[#2B2D2F] dark:text-[#F3F5F8] p-5 shadow-2xl space-y-4 my-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">帳號與雲端同步</h3>
          <button
            type="button"
            onClick={() => {
              setRevealedHint(null);
              onClose();
            }}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
            aria-label="關閉視窗"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {authMode === 'owner' && user ? (
          <div className="space-y-3">
            <div className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] p-4 flex items-center gap-3">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={accountLabel || '帳號頭像'}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full object-cover border border-black/10"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-[#5CA6A8] text-white font-bold flex items-center justify-center text-base">
                  {(accountLabel || 'U').slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold truncate">{accountLabel || '城市擁有者'}</p>
                {!isPasswordUser && user.email && (
                  <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2] truncate">{user.email}</p>
                )}
                <p className="text-[11px] text-[#5CA6A8] font-semibold mt-0.5">
                  {isPasswordUser ? '自訂帳號 · 雲端專屬城市同步中' : 'Google 帳號 · 雲端即時同步中'}
                </p>
              </div>
            </div>

            {/* Encrypted Password Hint Card (Masked by default, AES-GCM stored in private profile) */}
            <div className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Lock className="w-3.5 h-3.5 text-[#5CA6A8] shrink-0" />
                  <p className="text-xs font-bold">密碼提示（加密保護）</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {hasStoredHint && !editingHint && (
                    <button
                      type="button"
                      onClick={handleToggleRevealHint}
                      disabled={loadingHint}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/15 text-[11px] font-semibold"
                    >
                      {revealedHint !== null ? (
                        <>
                          <EyeOff className="w-3 h-3" />
                          隱藏
                        </>
                      ) : (
                        <>
                          <Eye className="w-3 h-3" />
                          {loadingHint ? '解密中...' : '顯示'}
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingHint((v) => !v);
                      setRevealedHint(null);
                      setEditHintDraft('');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/15 text-[11px] font-semibold"
                  >
                    <Pencil className="w-3 h-3" />
                    {editingHint ? '取消' : hasStoredHint ? '修改' : '設定'}
                  </button>
                </div>
              </div>

              {editingHint ? (
                <form onSubmit={handleSaveHint} className="space-y-2">
                  <div className="relative">
                    <input
                      type={showEditHint ? 'text' : 'password'}
                      value={editHintDraft}
                      onChange={(e) => setEditHintDraft(e.target.value)}
                      maxLength={120}
                      placeholder="輸入個人記憶提示（留空儲存可清除）"
                      className="w-full h-9 pl-3 pr-9 rounded-xl bg-white dark:bg-[#232E42] border border-black/12 dark:border-white/14 text-xs focus:outline-none focus:border-[#5CA6A8]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditHint((v) => !v)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center rounded-lg text-[#6E7278] dark:text-[#A2AFC2]"
                      aria-label={showEditHint ? '隱藏提示輸入' : '顯示提示輸入'}
                    >
                      {showEditHint ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={savingHint}
                    className="w-full h-8 rounded-xl bg-[#5CA6A8] text-white text-xs font-bold disabled:opacity-60"
                  >
                    {savingHint ? '加密儲存中...' : '加密儲存提示'}
                  </button>
                </form>
              ) : (
                <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2] break-all">
                  {hasStoredHint
                    ? revealedHint !== null
                      ? revealedHint
                      : '••••••••••••（已以 AES-GCM 加密隱藏）'
                    : '尚未設定個人密碼提示'}
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">Firebase UID</p>
                <p className="text-xs font-mono-num truncate">{user.uid}</p>
              </div>
              <button
                type="button"
                onClick={handleCopyUid}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#232E42] border border-black/10 dark:border-white/15 text-xs font-semibold"
              >
                {copiedUid ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#5CA6A8]" />
                    已複製
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    複製
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={async () => {
                setRevealedHint(null);
                await onSignOut();
                onClose();
              }}
              className="w-full h-11 rounded-2xl border border-[#D1644B]/40 text-[#D1644B] font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-[#D1644B]/8 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              登出並清除畫面個人資料
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] px-3.5 py-3">
              <p className="text-xs text-[#6E7278] dark:text-[#A2AFC2] leading-relaxed">
                目前為獨立示範城市（不寫入雲端）。登入或註冊自訂帳號即可建立並跨裝置同步個人城市。
              </p>
            </div>

            {/* Segmented Switcher: Account Login / Register */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#F0EEE9] dark:bg-[#1B2436]">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`h-9 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  tab === 'login'
                    ? 'bg-white dark:bg-[#2E3C54] text-[#2B2D2F] dark:text-white shadow-sm'
                    : 'text-[#6E7278] dark:text-[#A2AFC2] hover:text-[#2B2D2F] dark:hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                帳號密碼登入
              </button>
              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`h-9 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  tab === 'register'
                    ? 'bg-white dark:bg-[#2E3C54] text-[#2B2D2F] dark:text-white shadow-sm'
                    : 'text-[#6E7278] dark:text-[#A2AFC2] hover:text-[#2B2D2F] dark:hover:text-white'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                註冊新帳號
              </button>
            </div>

            {/* Username & Password Form */}
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="space-y-1">
                <label
                  htmlFor="account-username-input"
                  className="block text-xs font-bold text-[#2B2D2F] dark:text-[#E5EAF2]"
                >
                  {tab === 'login' ? '帳號（自訂帳號或 Email）' : '自訂帳號'}
                </label>
                <input
                  id="account-username-input"
                  type="text"
                  value={accountInput}
                  onChange={(e) => setAccountInput(e.target.value)}
                  autoComplete="username"
                  placeholder={tab === 'login' ? '輸入自訂帳號或電子郵件' : '例如：my_city（3–32 碼英數）'}
                  required
                  className="w-full h-11 px-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#1B2436] border border-black/12 dark:border-white/14 text-sm focus:outline-none focus:border-[#5CA6A8]"
                />
                {tab === 'register' && (
                  <p className="text-[11px] text-[#6E7278] dark:text-[#A2AFC2]">
                    可使用 3–32 碼英文字母、數字、底線 (_)、連字號 (-) 或點 (.)，也支援直接輸入 Email。
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="account-password-input"
                  className="block text-xs font-bold text-[#2B2D2F] dark:text-[#E5EAF2]"
                >
                  {tab === 'login' ? '密碼' : '自訂密碼'}
                </label>
                <div className="relative">
                  <input
                    id="account-password-input"
                    type={showPassword ? 'text' : 'password'}
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    autoComplete={tab === 'login' ? 'current-password' : 'new-password'}
                    placeholder={tab === 'login' ? '輸入密碼' : '至少 6 個字元'}
                    minLength={6}
                    required
                    className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-[#FAF9F6] dark:bg-[#1B2436] border border-black/12 dark:border-white/14 text-sm focus:outline-none focus:border-[#5CA6A8]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/10"
                    aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {tab === 'register' && (
                <>
                  <div className="space-y-1">
                    <label
                      htmlFor="account-confirm-password-input"
                      className="block text-xs font-bold text-[#2B2D2F] dark:text-[#E5EAF2]"
                    >
                      再次確認密碼
                    </label>
                    <input
                      id="account-confirm-password-input"
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      autoComplete="new-password"
                      placeholder="再次輸入相同密碼"
                      minLength={6}
                      required
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FAF9F6] dark:bg-[#1B2436] border border-black/12 dark:border-white/14 text-sm focus:outline-none focus:border-[#5CA6A8]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label
                      htmlFor="account-hint-input"
                      className="block text-xs font-bold text-[#2B2D2F] dark:text-[#E5EAF2]"
                    >
                      密碼提示（選填，將加密儲存）
                    </label>
                    <div className="relative">
                      <input
                        id="account-hint-input"
                        type={showRegisterHint ? 'text' : 'password'}
                        value={registerHintInput}
                        onChange={(e) => setRegisterHintInput(e.target.value)}
                        maxLength={120}
                        placeholder="僅供本人查閱的隱私備忘，不會明文寫入程式"
                        className="w-full h-11 pl-3.5 pr-11 rounded-xl bg-[#FAF9F6] dark:bg-[#1B2436] border border-black/12 dark:border-white/14 text-sm focus:outline-none focus:border-[#5CA6A8]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegisterHint((v) => !v)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-[#6E7278] dark:text-[#A2AFC2] hover:bg-black/5 dark:hover:bg-white/10"
                        aria-label={showRegisterHint ? '隱藏密碼提示' : '顯示密碼提示'}
                      >
                        {showRegisterHint ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </>
              )}

              {formError && (
                <div className="rounded-xl bg-[#D1644B]/10 border border-[#D1644B]/30 px-3 py-2.5 text-xs text-[#B54B34] dark:text-[#F4A08E] space-y-1.5">
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{formError}</span>
                  </div>
                  {needsConsoleEnable && (
                    <a
                      href={FIREBASE_AUTH_PROVIDERS_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold underline underline-offset-2 text-[#2B2D2F] dark:text-white"
                    >
                      前往 Firebase Console 開啟「電子郵件／密碼」登入
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-2xl bg-[#3A3B3C] dark:bg-[#5CA6A8] text-white font-bold text-sm inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60 transition-opacity"
              >
                {tab === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                {submitting
                  ? tab === 'login'
                    ? '登入中...'
                    : '建立帳號中...'
                  : tab === 'login'
                    ? '使用帳號密碼登入'
                    : '註冊並建立專屬城市'}
              </button>
            </form>

            {/* Divider */}
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-black/10 dark:bg-white/12" />
              <span className="text-[11px] font-semibold text-[#6E7278] dark:text-[#A2AFC2]">或</span>
              <div className="h-px flex-1 bg-black/10 dark:bg-white/12" />
            </div>

            {/* Existing Google Sign-In */}
            <button
              type="button"
              onClick={async () => {
                await onSignInGoogle();
                onClose();
              }}
              className="w-full h-11 rounded-2xl bg-[#FAF9F6] dark:bg-[#1B2436] border border-black/12 dark:border-white/14 text-[#2B2D2F] dark:text-[#F3F5F8] font-bold text-sm inline-flex items-center justify-center gap-2 hover:border-[#5CA6A8] transition-colors"
            >
              <LogIn className="w-4 h-4 text-[#5CA6A8]" />
              使用 Google 帳號登入同步
            </button>
          </div>
        )}

        <div className="pt-3 border-t border-black/8 dark:border-white/10 flex items-start gap-2 text-[11px] text-[#6E7278] dark:text-[#A2AFC2] leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-[#5CA6A8] shrink-0 mt-0.5" />
          <span>
            密碼由 Firebase Authentication 加密驗證；選填密碼提示採 AES-GCM 加密儲存並預設遮罩隱藏，所有帳密資訊絕不寫入前端程式碼。
          </span>
        </div>
      </div>
    </div>
  );
};
