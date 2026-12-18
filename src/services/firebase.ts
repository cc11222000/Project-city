import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, User } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  initializeFirestore,
  memoryLocalCache,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

export const OWNER_EMAILS = [
  'sinyu35570057@gmail.com',
  'yisa11222000@gmail.com',
] as const;
export const OWNER_EMAIL = OWNER_EMAILS[0];
export const USERNAME_EMAIL_DOMAIN = 'users.projectcity.local';
export const FIREBASE_AUTH_PROVIDERS_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`;
const OPTIONAL_ENV_OWNER_UID = (import.meta.env.VITE_OWNER_UID ?? '').trim();

const app = initializeApp(firebaseConfig);

// V1 Security Rule: Do NOT enable cross-session IndexedDB persistent local cache for production data.
export const db = initializeFirestore(
  app,
  { localCache: memoryLocalCache() },
  firebaseConfig.firestoreDatabaseId,
);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export function validateCustomAccount(raw: string): {
  valid: boolean;
  normalizedAccount: string;
  authEmail: string;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, normalizedAccount: '', authEmail: '', error: '請輸入自訂帳號' };
  }

  if (trimmed.includes('@')) {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= 100;
    if (!emailOk) {
      return {
        valid: false,
        normalizedAccount: trimmed,
        authEmail: '',
        error: '電子郵件格式不正確，請重新輸入',
      };
    }
    const lower = trimmed.toLowerCase();
    return { valid: true, normalizedAccount: trimmed, authEmail: lower };
  }

  if (trimmed.length < 3 || trimmed.length > 32) {
    return {
      valid: false,
      normalizedAccount: trimmed,
      authEmail: '',
      error: '自訂帳號長度須為 3 至 32 個字元',
    };
  }

  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed) || trimmed.startsWith('.') || trimmed.endsWith('.') || trimmed.includes('..')) {
    return {
      valid: false,
      normalizedAccount: trimmed,
      authEmail: '',
      error: '帳號僅可使用英文字母、數字、底線 (_)、連字號 (-) 或點 (.)',
    };
  }

  return {
    valid: true,
    normalizedAccount: trimmed,
    authEmail: `${trimmed.toLowerCase()}@${USERNAME_EMAIL_DOMAIN}`,
  };
}

export function validatePassword(password: string): { valid: boolean; error?: string } {
  if (password.length < 6) {
    return { valid: false, error: '密碼至少需要 6 個字元' };
  }
  if (password.length > 128) {
    return { valid: false, error: '密碼長度不可超過 128 個字元' };
  }
  return { valid: true };
}

export function isPasswordProviderUser(user: User | null): boolean {
  if (!user) return false;
  return user.providerData.some((p) => p.providerId === 'password');
}

export function getUserAccountLabel(user: User | null): string {
  if (!user) return '';
  if (user.displayName && user.displayName.trim().length > 0) {
    return user.displayName.trim();
  }
  const email = user.email ?? '';
  const suffix = `@${USERNAME_EMAIL_DOMAIN}`;
  if (email.toLowerCase().endsWith(suffix)) {
    return email.slice(0, -suffix.length);
  }
  return email || '個人帳號';
}

export function mapAuthErrorMessage(error: unknown): {
  message: string;
  needsConsoleEnable?: boolean;
} {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/operation-not-allowed':
      return {
        message: 'Firebase 尚未啟用「電子郵件／密碼」登入，請先在 Firebase Console 開啟後再試。',
        needsConsoleEnable: true,
      };
    case 'auth/email-already-in-use':
      return { message: '此帳號已被註冊，請改用其他自訂帳號或直接登入。' };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return { message: '帳號或密碼不正確，請重新確認。' };
    case 'auth/weak-password':
      return { message: '密碼強度不足，請至少輸入 6 個字元。' };
    case 'auth/invalid-email':
      return { message: '帳號格式不正確，請使用 3–32 碼英數字或有效電子郵件。' };
    case 'auth/too-many-requests':
      return { message: '嘗試次數過多，請稍候片刻再試。' };
    case 'auth/network-request-failed':
      return { message: '網路連線異常，請確認連線狀態後再試。' };
    default:
      return { message: '登入或註冊未完成，請確認輸入內容後再試。' };
  }
}

export function isAuthorizedOwner(user: User | null): boolean {
  if (!user) return false;
  // Self-registered username/password accounts access only their own isolated /users/{uid}/... space
  if (isPasswordProviderUser(user)) {
    return true;
  }
  // Google accounts remain strictly locked to the verified designated owner allowlist
  if (!user.emailVerified) return false;
  const emailLower = (user.email ?? '').toLowerCase();
  const isAllowlisted = OWNER_EMAILS.some((allowed) => allowed.toLowerCase() === emailLower);
  if (!isAllowlisted) return false;
  if (
    OPTIONAL_ENV_OWNER_UID &&
    OPTIONAL_ENV_OWNER_UID !== '<YOUR_FIREBASE_UID>' &&
    user.uid !== OPTIONAL_ENV_OWNER_UID
  ) {
    return false;
  }
  return true;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore appears offline. Please check Firebase configuration.');
    }
    // Expected permission-denied on default-deny test path confirms online reachability.
  }
}
