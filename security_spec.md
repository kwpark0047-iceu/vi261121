# VibeAtlas Firestore Security Specification

## 1. Data Invariants
1. A project listing under `/projects/{projectId}` can only be created or edited by an email-verified authenticated user whose `request.auth.uid` matches `ownerUid`, and `ownerUid` + `createdAt` remain immutable after creation.
2. Users cannot self-verify a project (`verificationStatus` must start as `'unverified'` or `'pending'` unless modified by an admin).
3. A `/projects/{projectId}/likes/{userId}` document can only be created or deleted by `request.auth.uid == userId`, must reference an existing parent `/projects/{projectId}`, and any atomic counter increment/decrement on `/projects/{projectId}` may only adjust `likesCount` or `bookmarksCount` by `±1` alongside a matching subcollection/bookmark write.
4. Personal PII (`email`) is strictly isolated in `/users/{userId}/private/info`, `/memberDirectory/{userId}`, and `/newsletterSubscribers/{subId}`, readable only by the owning user (`request.auth.uid == userId`) or verified admin (`kwpark0047@gmail.com`).
5. Reports and ownership claims always start in `'open'` / `'pending'` status and can never be escalated or modified to `'approved'`/`'resolved'` by non-admin callers.
6. Every document ID matches `^[a-zA-Z0-9_\-]+$` (max 128 chars), every string has explicit `.size()` bounds, and every array (`categories`, `techStack`) has explicit upper-bound size limits and first-element type validation.
7. `/projectActivities/{activityId}` stores strictly PII-free community activity (`like`, `bookmark`, `reportReason` only — never email or private report details), enforces `actorUid == request.auth.uid` and server timestamps on creation, forbids updates, and prevents non-admins from deleting `'report'` records.
8. Optional `mobileConfig` maps on `/projects/{projectId}` strictly enforce exact key allowlists (`platforms`, `mobileDemoUrl`, `iosAppStoreUrl`, `androidPlayStoreUrl`, `mobilePackageUrl`, `bundleId`, `minOsVersion`, `devicePreset`, `orientation`), array size `<= 3` with every element validated against `['ios', 'android', 'pwa']`, bounded strings, and `https?://` URL patterns.
9. Likes (`/users/{userId}/likes/{projectId}` and `/projects/{projectId}/likes/{userId}`) and Bookmarks (`/users/{userId}/bookmarks/{projectId}`) are strictly restricted to email-verified, non-suspended authenticated owners (`request.auth.uid == userId`), enforcing exact field allowlists, `createdAt == request.time`, and scoped `list` queries (`resource.data.userId == request.auth.uid`).
10. `/memberDirectory/{userId}` enforces strict PII & RBAC isolation: `list` is admin-only (`kwpark0047@gmail.com`), self-creation locks `status == 'active'` and prevents privilege escalation (`role == 'member'` for non-admin users), suspended users (`status != 'active'`) are blocked from all catalog/engagement mutations via `isNotSuspended()`, and the fixed super-admin account cannot be suspended or deleted.
11. `/visitorSessions/{sessionId}` enforces verified owner identity on writes (`uid == request.auth.uid`) and restricts `get`/`list` strictly to the owning user or verified admin.

## 2. Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Identity Spoofing on Project Create**: Creating `/projects/p1` with `ownerUid: "someone-else"` while signed in as `userA`.
2. **Self-Verification Privilege Escalation**: Creating `/projects/p2` with `verificationStatus: "verified"` as a regular user.
3. **Shadow Ghost Field Injection**: Creating `/projects/p3` with an undeclared field `isFeaturedAdminPick: true`.
4. **Oversized Document ID Poisoning**: Creating `/projects/<1500_char_id>` to exhaust rule evaluation or storage.
5. **Unbounded Array / String DoS**: Creating `/projects/p4` with `techStack` containing 50 items or `description` exceeding 4,000 chars.
6. **Immutable Field Tampering**: Updating `/projects/p1` to reassign `ownerUid` or `createdAt`.
7. **Server Timestamp Forgery**: Creating `/projects/p5` with a client-fabricated `createdAt` string or past timestamp instead of `request.time`.
8. **Unverified Email Bypass**: Attempting a write when `request.auth.token.email_verified == false`.
9. **Spoofed Admin Read on Private PII**: Reading `/users/victimUid/private/info` or listing `/memberDirectory` when `token.email == "kwpark0047@gmail.com"` but `token.email_verified == false`.
10. **Like Counter Manipulation (+999)**: Updating `/projects/p1` to set `likesCount = existing().likesCount + 999`.
11. **Terminal State / Claim Auto-Approval**: Creating or updating `/ownershipClaims/c1` with `status: "approved"` as claimant.
12. **Blanket List Query Scraping**: Running `list` on `/reports`, `/ownershipClaims`, `/memberDirectory`, or `/visitorSessions` as a regular user without scoping to own UID.
13. **ProjectActivity PII / Report Deletion Tampering**: Creating a `/projectActivities` entry with `actorUid` set to another user, non-empty `reportReason` on a `'like'` event, or deleting a `'report'` activity entry as a non-admin.
14. **MobileConfig Injection / Invalid URL / Unbounded Platform Array**: Creating or updating `/projects/p6` with `mobileConfig.mobileDemoUrl: "javascript:alert(1)"`, extra ghost keys inside `mobileConfig`, or `platforms` containing an invalid value or >3 items.
15. **Unauthenticated / Cross-User Like & Bookmark Manipulation**: Creating, deleting, or listing `/users/{victimUid}/likes/{projectId}` or `/users/{victimUid}/bookmarks/{projectId}` when unauthenticated, email-unverified, or with mismatched `userId` / ghost fields / forged `createdAt`.
16. **Member Self-Unsuspension & Role Escalation**: Creating `/memberDirectory/{uid}` with `role: "admin"` as a non-admin user, or updating own `/memberDirectory/{uid}` from `status: "suspended"` back to `status: "active"`.
17. **Suspended User Write Bypass**: Creating `/projects/p7`, liking `/projects/p1/likes/{uid}`, or submitting a report while `/memberDirectory/{uid}.status == "suspended"`.
