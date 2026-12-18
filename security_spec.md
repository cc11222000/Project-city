# 築日 Project City — Security Specification & Dirty Dozen TDD

## 1. Security Boundaries & Invariants
1. **Zero Gemini Runtime Scope**: V1 client and build contain zero `@google/genai` imports, zero `GEMINI_API_KEY` usage, and zero AI API endpoints.
2. **Single-Owner Private Database**: All production collections live under `/users/{userId}/...` and are exclusively accessible by the single designated owner (`request.auth.token.email_verified == true && request.auth.token.email == 'sinyu35570057@gmail.com' && request.auth.uid == userId`).
3. **Default Deny**: Top-level `match /{document=**} { allow read, write: if false; }` blocks all unspecified paths.
4. **Relational Integrity**:
   - Every `stage` must reference an existing `project` via `existsAfter(...)`.
   - Every `todo` must reference an existing `project` and `stage` via `existsAfter(...)`.
5. **Immutable Ownership & Server Timestamps**:
   - `ownerUid` must equal `request.auth.uid` on create and remain unchanged on update.
   - `createdAt == request.time` on create and immutable on update; `updatedAt == request.time` on create and update.
6. **Orthogonal Partial Updates**:
   - Dragging a building only mutates `['gridX', 'gridZ', 'rotation', 'updatedAt']` on `projects/{projectId}` and never touches stages/todos.
   - Dragging a tree only mutates `['gridX', 'gridZ', 'updatedAt']` on `nonProjectTasks/{taskId}`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated Read/List**: Anonymous request to list `/users/{ownerUid}/projects`.
2. **Other Verified Google User Read**: Authenticated user with different UID/email attempting `get` or `list` on `/users/{ownerUid}/projects`.
3. **Other Verified Google User Write to Own Path**: Different verified Google account attempting to create `/users/{otherUid}/projects/p1` in this personal DB.
4. **Unverified Email Spoofing**: Token claiming owner email with `email_verified: false`.
5. **Shadow / Ghost Field Injection**: Owner creating a project with extra key `isAdmin: true`.
6. **ID Poisoning**: Owner creating a document with invalid ID `../bad$id` or >128 chars.
7. **Owner UID Tampering**: Owner creating a project with `ownerUid: "someone-else"`.
8. **Client-Forged Timestamp**: Owner creating a project with a client-supplied past `createdAt` instead of `serverTimestamp()`.
9. **Value Poisoning (Out-of-Range Hours)**: Owner updating a todo with `hoursLogged: -5` or `hoursLogged: 99999` or string `"3h"`.
10. **Invalid Enum Injection**: Owner creating a project with `modelType: "skyscraper_invalid"` or `rotation: 45`.
11. **Orphaned Todo Creation**: Owner creating a todo pointing to a non-existent `projectId` or `stageId`.
12. **Immutable Field Mutation**: Owner updating `createdAt` or `ownerUid` on an existing project.
