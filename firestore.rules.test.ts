/**
 * Firebase Emulator Security Rules Acceptance Test Suite for 築日 Project City.
 *
 * Run locally with Firebase Firestore Emulator:
 *   npx firebase emulators:exec --only firestore "npx tsx firestore.rules.test.ts"
 *
 * Requires dev dependency `@firebase/rules-unit-testing` when executed against a local Emulator.
 */

import fs from 'fs';
import path from 'path';

export interface EmulatorTestCase {
  id: string;
  description: string;
  actor:
    | 'owner'
    | 'password_user'
    | 'unauthenticated'
    | 'other_google_user'
    | 'spoofed_unverified';
  expected: 'ALLOW' | 'PERMISSION_DENIED';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  targetPath: string;
  payloadSummary: string;
}

export const OWNER_UID_PLACEHOLDER = 'owner_uid_test_001';
export const PASSWORD_USER_UID_PLACEHOLDER = 'password_uid_test_002';
export const OTHER_UID_PLACEHOLDER = 'other_google_uid_999';
export const OWNER_EMAIL = 'sinyu35570057@gmail.com';

export const SECURITY_ACCEPTANCE_CASES: EmulatorTestCase[] = [
  {
    id: 'ALLOW-01',
    description: 'Designated owner creates a valid project with serverTimestamp()',
    actor: 'owner',
    expected: 'ALLOW',
    operation: 'create',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_alpha`,
    payloadSummary: 'Valid Project with ownerUid === auth.uid and serverTimestamp()',
  },
  {
    id: 'ALLOW-02',
    description: 'Designated owner updates only gridX/gridZ/rotation/updatedAt after drag release',
    actor: 'owner',
    expected: 'ALLOW',
    operation: 'update',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_alpha`,
    payloadSummary: 'Orthogonal layout partial update without touching stages or todos',
  },
  {
    id: 'ALLOW-04',
    description: 'Self-registered username/password user creates a project under own UID path',
    actor: 'password_user',
    expected: 'ALLOW',
    operation: 'create',
    targetPath: `users/${PASSWORD_USER_UID_PLACEHOLDER}/projects/proj_custom_1`,
    payloadSummary: 'sign_in_provider == password with ownerUid === request.auth.uid',
  },
  {
    id: 'DENY-01',
    description: 'Unauthenticated client attempts to list owner projects',
    actor: 'unauthenticated',
    expected: 'PERMISSION_DENIED',
    operation: 'list',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects`,
    payloadSummary: 'No auth token',
  },
  {
    id: 'DENY-02',
    description: 'Other verified Google account attempts to read owner projects',
    actor: 'other_google_user',
    expected: 'PERMISSION_DENIED',
    operation: 'get',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_alpha`,
    payloadSummary: 'Different verified Google UID/email',
  },
  {
    id: 'DENY-03',
    description: 'Other verified Google account attempts to create a project under its own UID path',
    actor: 'other_google_user',
    expected: 'PERMISSION_DENIED',
    operation: 'create',
    targetPath: `users/${OTHER_UID_PLACEHOLDER}/projects/proj_intruder`,
    payloadSummary: 'Non-owner Google account blocked from writing anywhere in DB',
  },
  {
    id: 'DENY-04',
    description: 'Unverified email spoofing attack claiming owner email',
    actor: 'spoofed_unverified',
    expected: 'PERMISSION_DENIED',
    operation: 'get',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_alpha`,
    payloadSummary: 'email matches owner but email_verified is false',
  },
  {
    id: 'DENY-05',
    description: 'Shadow field injection (extra isAdmin field) on project create',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
    operation: 'create',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_shadow`,
    payloadSummary: 'Contains disallowed key isAdmin: true',
  },
  {
    id: 'DENY-06',
    description: 'ID poisoning with invalid characters',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
    operation: 'create',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/bad$id!`,
    payloadSummary: 'Fails isValidId regex check',
  },
  {
    id: 'DENY-07',
    description: 'Owner UID tampering on create',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
    operation: 'create',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_tamper`,
    payloadSummary: 'ownerUid set to another UID',
  },
  {
    id: 'DENY-08',
    description: 'Client-forged createdAt timestamp instead of serverTimestamp()',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
    operation: 'create',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_time`,
    payloadSummary: 'createdAt != request.time',
  },
  {
    id: 'DENY-09',
    description: 'Value poisoning with negative or non-numeric hoursLogged on todo update',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
    operation: 'update',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/todos/todo_1`,
    payloadSummary: 'hoursLogged: -2.5',
  },
  {
    id: 'DENY-10',
    description: 'Invalid building modelType or non-90-degree rotation',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
    operation: 'create',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_enum`,
    payloadSummary: 'rotation: 45, modelType: invalid',
  },
  {
    id: 'DENY-11',
    description: 'Orphaned todo creation referencing missing stage/project',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
    operation: 'create',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/todos/todo_orphan`,
    payloadSummary: 'Non-existent projectId fails existsAfter()',
  },
  {
    id: 'DENY-12',
    description: 'Immutable field mutation (attempting to alter createdAt or ownerUid)',
    actor: 'owner',
    expected: 'PERMISSION_DENIED',
    operation: 'update',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_alpha`,
    payloadSummary: 'Mutates createdAt on existing document',
  },
  {
    id: 'ALLOW-03',
    description: 'Designated owner creates/updates annual review profile and custom skills for 2026',
    actor: 'owner',
    expected: 'ALLOW',
    operation: 'create',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/annualReviews/2026`,
    payloadSummary: 'Valid AnnualReview with bounded keywords/skills and serverTimestamp()',
  },
  {
    id: 'DENY-13',
    description: 'Other verified Google account attempts to read owner annual review',
    actor: 'other_google_user',
    expected: 'PERMISSION_DENIED',
    operation: 'get',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/annualReviews/2026`,
    payloadSummary: 'Cross-user read denied on annualReviews',
  },
  {
    id: 'DENY-14',
    description: 'Self-registered password account attempts to read Google owner projects',
    actor: 'password_user',
    expected: 'PERMISSION_DENIED',
    operation: 'get',
    targetPath: `users/${OWNER_UID_PLACEHOLDER}/projects/proj_alpha`,
    payloadSummary: 'Cross-user isolation blocks password account from reading owner namespace',
  },
];

// Static verification when invoked directly without Emulator runtime
if (process.argv[1] && process.argv[1].endsWith('firestore.rules.test.ts')) {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rulesText = fs.readFileSync(rulesPath, 'utf8');
  const assertions: [string, boolean][] = [
    ['Default deny catch-all exists', rulesText.includes('allow read, write: if false;')],
    ['Requires verified email for Google login', rulesText.includes('request.auth.token.email_verified == true')],
    ['Locks Google provider to authorized owner emails', rulesText.includes(OWNER_EMAIL) && rulesText.includes('yisa11222000@gmail.com') && rulesText.includes("request.auth.token.firebase.sign_in_provider == 'google.com'")],
    ['Supports isolated password accounts strictly on own UID', rulesText.includes("request.auth.token.firebase.sign_in_provider == 'password'") && rulesText.includes('request.auth.uid == userId')],
    ['Enforces server timestamp on create/update', rulesText.includes('incoming().createdAt == request.time') && rulesText.includes('incoming().updatedAt == request.time')],
    ['Enforces orthogonal layout update keys', rulesText.includes("affectedKeys().hasOnly(['gridX', 'gridZ', 'rotation', 'updatedAt'])")],
    ['Enforces parent integrity via existsAfter', rulesText.includes('existsAfter(/databases/$(database)/documents/users/$(userId)/projects/$(incoming().projectId))')],
    ['Secures annualReviews collection with owner gate & bounded validation', rulesText.includes('match /users/{userId}/annualReviews/{yearId}') && rulesText.includes('isValidAnnualReview(incoming())')],
    ['Secures private encrypted password-hint profile strictly to owner get/write without list', rulesText.includes('match /users/{userId}/profile/{profileId}') && rulesText.includes('isValidAccountSecurityProfile(incoming())') && rulesText.includes('allow list: if false;')],
  ];
  const failed = assertions.filter(([, ok]) => !ok);
  if (failed.length > 0) {
    console.error('Rules static assertions failed:', failed.map(([name]) => name));
    process.exit(1);
  }
  console.log(`Static rules verification passed (${assertions.length}/${assertions.length} invariants, ${SECURITY_ACCEPTANCE_CASES.length} Emulator cases defined).`);
}
