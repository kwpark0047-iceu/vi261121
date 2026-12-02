import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isFixedAdminEmail } from './adminAuth';
import { planEngagementBatch } from './engagementBatchPlan';
import { normalizeMobileConfig, parseMobileConfigFromFirestore } from './mobileAppDemo';
import type {
  ActivePage,
  AppLanguage,
  CatalogProject,
  CommunityActivityType,
  CreatorMilestoneKind,
  DailySignalPoint,
  MemberRecord,
  MemberRole,
  MemberStatus,
  OwnershipClaimRecord,
  ProjectActivityRecord,
  ProjectCommentRecord,
  ProjectMilestoneRecord,
  ProjectReportRecord,
  VerificationStatus,
  VisitorDeviceType,
  VisitorSessionRecord,
} from '../types/vibeatlas';
import type { FirestoreProjectUpdatePayload } from './projectEdit';
import {
  normalizeCommentProjectSlug,
  planCommentLikeBatch,
  validateCommentBody,
} from './projectComments';
import type { VisitorVisitPayload } from './visitorTracker';

function parseHistoricalSignals(raw: unknown): DailySignalPoint[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const parsed: DailySignalPoint[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const pt = item as Record<string, unknown>;
    if (typeof pt.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(pt.date)) continue;
    parsed.push({
      date: pt.date,
      githubStarsDelta: Math.max(0, Number(pt.githubStarsDelta) || 0),
      internalLikes: Math.max(0, Number(pt.internalLikes) || 0),
      internalBookmarks: Math.max(0, Number(pt.internalBookmarks) || 0),
    });
  }
  return parsed.length > 0 ? parsed : undefined;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function buildPublicActorFields(user: User): {
  actorUid: string;
  actorName: string;
  actorHandle: string;
} {
  const displayName = (user.displayName || 'W-Vibe Member').trim().slice(0, 100) || 'W-Vibe Member';
  return {
    actorUid: user.uid,
    actorName: displayName,
    actorHandle: '',
  };
}

function sanitizeActivityDocId(prefix: string, suffix: string): string {
  const raw = `${prefix}_${suffix}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  return raw.slice(0, 128);
}

function sanitizePhotoUrl(raw: string | null | undefined): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed.length > 500 || !/^https?:\/\/.+/.test(trimmed)) return '';
  return trimmed;
}

function resolveAuthProvider(user: User): MemberRecord['provider'] {
  const pid = user.providerData?.[0]?.providerId || '';
  if (pid === 'google.com') return 'google.com';
  if (pid === 'password') return 'password';
  return 'other';
}

function mapMemberDoc(id: string, data: Record<string, unknown>): MemberRecord {
  const role: MemberRole = data.role === 'admin' ? 'admin' : 'member';
  const status: MemberStatus =
    data.status === 'suspended' || data.status === 'deleted' ? data.status : 'active';
  const provider: MemberRecord['provider'] =
    data.provider === 'google.com' || data.provider === 'password' ? data.provider : 'other';
  const pageRaw = String(data.lastPage || 'home');
  const lastPage: ActivePage =
    pageRaw === 'projects' ||
    pageRaw === 'discover' ||
    pageRaw === 'stars' ||
    pageRaw === 'maker' ||
    pageRaw === 'submit' ||
    pageRaw === 'admin'
      ? pageRaw
      : 'home';

  return {
    uid: String(data.uid || id),
    email: String(data.email || ''),
    displayName: String(data.displayName || 'W-Vibe Member'),
    handle: String(data.handle || ''),
    photoUrl: String(data.photoUrl || ''),
    provider,
    role,
    status,
    suspensionReason: String(data.suspensionReason || ''),
    suspendedBy: String(data.suspendedBy || ''),
    suspendedAtIso: String(data.suspendedAtIso || ''),
    loginCount: Math.max(1, Number(data.loginCount) || 1),
    lastPage,
    createdAtIso: toIsoString(data.createdAt),
    lastLoginAtIso: toIsoString(data.lastLoginAt),
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

export async function syncSignedInUserProfile(
  user: User,
  lastPage: ActivePage = 'home'
): Promise<void> {
  const memberPath = `memberDirectory/${user.uid}`;
  const publicPath = `users/${user.uid}/public/profile`;
  const privatePath = `users/${user.uid}/private/info`;
  const email = (user.email || 'unknown@example.com').slice(0, 200);
  const displayName = (user.displayName || email.split('@')[0] || 'W-Vibe Maker').slice(0, 100);
  const handle = user.email ? `@${user.email.split('@')[0].slice(0, 50)}` : '';
  const photoUrl = sanitizePhotoUrl(user.photoURL);
  const provider = resolveAuthProvider(user);
  const isSuperAdmin = isFixedAdminEmail(user.email);

  let memberIsSuspended = false;
  try {
    const memberRef = doc(db, 'memberDirectory', user.uid);
    const existingMember = await getDoc(memberRef);
    if (!existingMember.exists()) {
      await setDoc(memberRef, {
        uid: user.uid,
        email,
        displayName,
        handle,
        photoUrl,
        provider,
        role: isSuperAdmin ? 'admin' : 'member',
        status: 'active',
        suspensionReason: '',
        suspendedBy: '',
        suspendedAtIso: '',
        loginCount: 1,
        lastPage,
        createdAt: serverTimestamp(),
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const mData = existingMember.data();
      const currentStatus = String(mData.status || 'active');
      if (!isSuperAdmin && currentStatus !== 'active') {
        memberIsSuspended = true;
      } else {
        await updateDoc(memberRef, {
          displayName,
          handle,
          photoUrl,
          provider,
          lastPage,
          lastLoginAt: serverTimestamp(),
          loginCount: increment(1),
          updatedAt: serverTimestamp(),
          ...(isSuperAdmin && mData.role !== 'admin' ? { role: 'admin', status: 'active' } : {}),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, memberPath);
  }

  if (memberIsSuspended) {
    return;
  }

  try {
    await setDoc(
      doc(db, 'users', user.uid, 'public', 'profile'),
      {
        uid: user.uid,
        displayName,
        handle,
        bio: '',
        country: 'KR',
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, publicPath);
  }

  try {
    const privateRef = doc(db, 'users', user.uid, 'private', 'info');
    const existing = await getDoc(privateRef);
    if (!existing.exists()) {
      await setDoc(privateRef, {
        uid: user.uid,
        email,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, privatePath);
  }
}

export function subscribeToFirestoreProjects(
  onData: (projects: CatalogProject[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'projects';
  const q = query(collection(db, 'projects'), orderBy('updatedAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: CatalogProject[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          slug: String(data.slug || d.id),
          name: String(data.name || ''),
          tagline: String(data.tagline || ''),
          taglineKo: String(data.taglineKo || ''),
          description: String(data.description || ''),
          descriptionKo: String(data.descriptionKo || ''),
          contentType: data.contentType || 'web_app',
          categories: Array.isArray(data.categories) ? data.categories.map(String) : [],
          techStack: Array.isArray(data.techStack) ? data.techStack.map(String) : [],
          developmentPlatform: data.developmentPlatform || 'custom',
          hostingProvider: data.hostingProvider || 'unknown',
          backendTech: data.backendTech || 'unknown',
          country: String(data.country || 'KR'),
          language: data.language || 'ko',
          license: String(data.license || 'Unknown'),
          pricingModel: data.pricingModel || 'free',
          verificationStatus: data.verificationStatus || 'unverified',
          provenanceSource: data.provenanceSource || 'maker_submitted',
          liveDemoUrl: String(data.liveDemoUrl || ''),
          websiteUrl: String(data.websiteUrl || ''),
          githubRepo: String(data.githubRepo || ''),
          githubUrl: String(data.githubUrl || ''),
          thumbnailUrl: String(data.thumbnailUrl || ''),
          makerName: String(data.makerName || ''),
          makerHandle: String(data.makerHandle || ''),
          ownerUid: String(data.ownerUid || ''),
          githubStars: Number(data.githubStars || 0),
          githubForks: Number(data.githubForks || 0),
          likesCount: Number(data.likesCount || 0),
          bookmarksCount: Number(data.bookmarksCount || 0),
          lastSyncedAt: String(data.lastSyncedAt || ''),
          createdAtIso: toIsoString(data.createdAt),
          updatedAtIso: toIsoString(data.updatedAt),
          mobileConfig: parseMobileConfigFromFirestore(data.mobileConfig),
          isCuratedSeed: false,
          ...(typeof data.isCurated === 'boolean'
            ? { isCurated: data.isCurated }
            : typeof data.curated === 'boolean'
              ? { isCurated: data.curated }
              : {}),
          ...(typeof data.isVibeCoded === 'boolean'
            ? { isVibeCoded: data.isVibeCoded }
            : typeof data.vibeCoded === 'boolean'
              ? { isVibeCoded: data.vibeCoded }
              : {}),
          ...(typeof data.isFeatured === 'boolean' ? { isFeatured: data.isFeatured } : {}),
          ...(typeof data.leaderboardRank === 'number' && Number.isFinite(data.leaderboardRank)
            ? { leaderboardRank: data.leaderboardRank }
            : {}),
          historicalSignals: parseHistoricalSignals(data.historicalSignals),
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeToUserBookmarks(
  userId: string,
  onData: (projectIds: Set<string>) => void
): Unsubscribe {
  const path = `users/${userId}/bookmarks`;
  const q = query(collection(db, 'users', userId, 'bookmarks'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      onData(new Set(snap.docs.map((d) => d.id)));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToUserLikes(
  userId: string,
  onData: (projectIds: Set<string>) => void
): Unsubscribe {
  const path = `users/${userId}/likes`;
  const q = query(collection(db, 'users', userId, 'likes'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      onData(new Set(snap.docs.map((d) => d.id)));
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function createFirestoreProject(
  user: User,
  payload: Omit<
    CatalogProject,
    'id' | 'ownerUid' | 'likesCount' | 'bookmarksCount' | 'createdAtIso' | 'updatedAtIso'
  >
): Promise<string> {
  const projectId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const path = `projects/${projectId}`;
  const mobileConfig = normalizeMobileConfig(payload.mobileConfig);
  try {
    await setDoc(doc(db, 'projects', projectId), {
      slug: payload.slug.slice(0, 100),
      name: payload.name.slice(0, 120),
      tagline: payload.tagline.slice(0, 220),
      taglineKo: payload.taglineKo.slice(0, 220),
      description: payload.description.slice(0, 4000),
      descriptionKo: payload.descriptionKo.slice(0, 4000),
      contentType: payload.contentType,
      categories: payload.categories.slice(0, 6),
      techStack: payload.techStack.slice(0, 12),
      developmentPlatform: payload.developmentPlatform,
      hostingProvider: payload.hostingProvider,
      backendTech: payload.backendTech,
      country: payload.country.slice(0, 12),
      language: payload.language,
      license: payload.license.slice(0, 64),
      pricingModel: payload.pricingModel,
      verificationStatus: 'unverified',
      provenanceSource: payload.provenanceSource,
      liveDemoUrl: payload.liveDemoUrl.slice(0, 500),
      websiteUrl: payload.websiteUrl.slice(0, 500),
      githubRepo: payload.githubRepo.slice(0, 160),
      githubUrl: payload.githubUrl.slice(0, 500),
      thumbnailUrl: payload.thumbnailUrl.slice(0, 500),
      makerName: payload.makerName.slice(0, 100),
      makerHandle: payload.makerHandle.slice(0, 80),
      ownerUid: user.uid,
      githubStars: Math.max(0, Math.floor(payload.githubStars)),
      githubForks: Math.max(0, Math.floor(payload.githubForks)),
      likesCount: 0,
      bookmarksCount: 0,
      lastSyncedAt: payload.lastSyncedAt.slice(0, 64),
      ...(mobileConfig ? { mobileConfig } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return projectId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProjectGitHubStats(
  projectId: string,
  stars: number,
  forks: number,
  license: string
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      githubStars: Math.max(0, Math.floor(stars)),
      githubForks: Math.max(0, Math.floor(forks)),
      license: license.slice(0, 64),
      lastSyncedAt: new Date().toISOString(),
      provenanceSource: 'github_sync',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateProjectInFirestore(
  projectId: string,
  payload: FirestoreProjectUpdatePayload
): Promise<void> {
  const path = `projects/${projectId}`;
  const mobileConfig = normalizeMobileConfig(payload.mobileConfig);
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      name: payload.name.slice(0, 120),
      tagline: payload.tagline.slice(0, 220),
      taglineKo: payload.taglineKo.slice(0, 220),
      description: payload.description.slice(0, 4000),
      descriptionKo: payload.descriptionKo.slice(0, 4000),
      contentType: payload.contentType,
      categories: payload.categories.slice(0, 6),
      techStack: payload.techStack.slice(0, 12),
      developmentPlatform: payload.developmentPlatform,
      hostingProvider: payload.hostingProvider,
      backendTech: payload.backendTech,
      country: payload.country.slice(0, 12),
      language: payload.language,
      license: payload.license.slice(0, 64),
      pricingModel: payload.pricingModel,
      liveDemoUrl: payload.liveDemoUrl.slice(0, 500),
      websiteUrl: payload.websiteUrl.slice(0, 500),
      githubRepo: payload.githubRepo.slice(0, 160),
      githubUrl: payload.githubUrl.slice(0, 500),
      thumbnailUrl: payload.thumbnailUrl.slice(0, 500),
      makerName: payload.makerName.slice(0, 100),
      makerHandle: payload.makerHandle.slice(0, 80),
      githubStars: Math.max(0, Math.floor(payload.githubStars)),
      githubForks: Math.max(0, Math.floor(payload.githubForks)),
      lastSyncedAt: payload.lastSyncedAt.slice(0, 64),
      provenanceSource: payload.provenanceSource,
      mobileConfig: mobileConfig ? mobileConfig : deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteFirestoreProject(projectId: string): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function safeEngagementSlug(project: Pick<CatalogProject, 'id' | 'slug'>): string {
  const raw = (project.slug || project.id || 'pr').trim().slice(0, 120);
  return raw.length >= 2 ? raw : raw.padEnd(2, '_');
}

function safeEngagementName(project: Pick<CatalogProject, 'name' | 'slug'>): string {
  const raw = (project.name || project.slug || 'Project').trim().slice(0, 120);
  return raw.length >= 1 ? raw : 'Project';
}

const engagementMutationQueues = new Map<string, Promise<void>>();

function enqueueEngagementMutation(key: string, task: () => Promise<void>): Promise<void> {
  const previous = engagementMutationQueues.get(key) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(task);
  const tracked = next.finally(() => {
    if (engagementMutationQueues.get(key) === tracked) {
      engagementMutationQueues.delete(key);
    }
  });
  engagementMutationQueues.set(key, tracked);
  return tracked;
}

export async function toggleFirestoreBookmark(
  user: User,
  project: CatalogProject,
  currentlyBookmarked: boolean
): Promise<void> {
  const queueKey = `bookmark:${user.uid}:${project.id}`;
  return enqueueEngagementMutation(queueKey, async () => {
    const bookmarkPath = `users/${user.uid}/bookmarks/${project.id}`;
    const bookmarkRef = doc(db, 'users', user.uid, 'bookmarks', project.id);
    const activityRef = doc(
      db,
      'projectActivities',
      sanitizeActivityDocId('act_bookmark', `${project.id}_${user.uid}`)
    );
    const parentRef = doc(db, 'projects', project.id);
    const projectSlug = safeEngagementSlug(project);
    const projectName = safeEngagementName(project);

    try {
      const [bookmarkSnap, activitySnap, parentSnap] = await Promise.all([
        getDoc(bookmarkRef),
        getDoc(activityRef),
        project.isCuratedSeed ? Promise.resolve(null) : getDoc(parentRef),
      ]);

      const plan = planEngagementBatch({
        action: 'bookmark',
        currentlyActive: currentlyBookmarked,
        isCuratedSeed: Boolean(project.isCuratedSeed),
        userDocExists: bookmarkSnap.exists(),
        activityDocExists: activitySnap.exists(),
        parentProjectExists: Boolean(parentSnap?.exists()),
        currentParentCount: Number(parentSnap?.data()?.bookmarksCount ?? 0),
      });

      if (!plan.hasWrites) return;

      const batch = writeBatch(db);
      const actor = buildPublicActorFields(user);

      if (plan.userDocOp === 'create') {
        batch.set(bookmarkRef, {
          projectId: project.id,
          projectSlug,
          projectName,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
      } else if (plan.userDocOp === 'delete') {
        batch.delete(bookmarkRef);
      }

      if (plan.activityOp === 'create') {
        batch.set(activityRef, {
          projectId: project.id.slice(0, 128),
          projectSlug,
          ...actor,
          type: 'bookmark',
          reportReason: '',
          createdAt: serverTimestamp(),
        });
      } else if (plan.activityOp === 'delete') {
        batch.delete(activityRef);
      }

      if (plan.parentCountDelta !== 0) {
        batch.update(parentRef, {
          bookmarksCount: increment(plan.parentCountDelta),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, bookmarkPath);
    }
  });
}

export async function toggleFirestoreLike(
  user: User,
  project: CatalogProject,
  currentlyLiked: boolean
): Promise<void> {
  const queueKey = `like:${user.uid}:${project.id}`;
  return enqueueEngagementMutation(queueKey, async () => {
    const userLikePath = `users/${user.uid}/likes/${project.id}`;
    const userLikeRef = doc(db, 'users', user.uid, 'likes', project.id);
    const activityRef = doc(
      db,
      'projectActivities',
      sanitizeActivityDocId('act_like', `${project.id}_${user.uid}`)
    );
    const actor = buildPublicActorFields(user);
    const projectSlug = safeEngagementSlug(project);
    const projectName = safeEngagementName(project);

    try {
      const projectLikeRef = doc(db, 'projects', project.id, 'likes', user.uid);
      const parentRef = doc(db, 'projects', project.id);

      const [userLikeSnap, activitySnap, projectLikeSnap, parentSnap] = await Promise.all([
        getDoc(userLikeRef),
        getDoc(activityRef),
        project.isCuratedSeed ? Promise.resolve(null) : getDoc(projectLikeRef),
        project.isCuratedSeed ? Promise.resolve(null) : getDoc(parentRef),
      ]);

      const plan = planEngagementBatch({
        action: 'like',
        currentlyActive: currentlyLiked,
        isCuratedSeed: Boolean(project.isCuratedSeed),
        userDocExists: userLikeSnap.exists(),
        activityDocExists: activitySnap.exists(),
        projectLikeDocExists: Boolean(projectLikeSnap?.exists()),
        parentProjectExists: Boolean(parentSnap?.exists()),
        currentParentCount: Number(parentSnap?.data()?.likesCount ?? 0),
      });

      if (!plan.hasWrites) return;

      const batch = writeBatch(db);

      if (plan.userDocOp === 'create') {
        batch.set(userLikeRef, {
          projectId: project.id,
          projectSlug,
          projectName,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
      } else if (plan.userDocOp === 'delete') {
        batch.delete(userLikeRef);
      }

      if (plan.activityOp === 'create') {
        batch.set(activityRef, {
          projectId: project.id.slice(0, 128),
          projectSlug,
          ...actor,
          type: 'like',
          reportReason: '',
          createdAt: serverTimestamp(),
        });
      } else if (plan.activityOp === 'delete') {
        batch.delete(activityRef);
      }

      if (plan.projectLikeOp === 'create') {
        batch.set(projectLikeRef, {
          projectId: project.id,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
      } else if (plan.projectLikeOp === 'delete') {
        batch.delete(projectLikeRef);
      }

      if (plan.parentCountDelta !== 0) {
        batch.update(parentRef, {
          likesCount: increment(plan.parentCountDelta),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userLikePath);
    }
  });
}

export async function submitReportToFirestore(
  user: User,
  project: CatalogProject,
  reason: ProjectReportRecord['reason'],
  details: string
): Promise<void> {
  const reportId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `reports/${reportId}`;
  const activityId = sanitizeActivityDocId('act_report', reportId);
  const actor = buildPublicActorFields(user);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'reports', reportId), {
      projectId: project.id.slice(0, 128),
      projectSlug: project.slug.slice(0, 120),
      reporterUid: user.uid,
      reason,
      details: details.slice(0, 1000),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'projectActivities', activityId), {
      projectId: project.id.slice(0, 128),
      projectSlug: project.slug.slice(0, 120),
      ...actor,
      type: 'report',
      reportReason: reason,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

function mapActivityDoc(d: { id: string; data: () => Record<string, unknown> }, fallbackProjectId = ''): ProjectActivityRecord {
  const data = d.data();
  const typeRaw = data.type;
  const type: CommunityActivityType =
    typeRaw === 'bookmark' || typeRaw === 'report' ? typeRaw : 'like';
  return {
    id: d.id,
    projectId: String(data.projectId || fallbackProjectId),
    projectSlug: String(data.projectSlug || ''),
    actorUid: String(data.actorUid || ''),
    actorName: String(data.actorName || 'W-Vibe Member'),
    actorHandle: String(data.actorHandle || ''),
    type,
    reportReason:
      type === 'report' && typeof data.reportReason === 'string'
        ? (data.reportReason as ProjectReportRecord['reason'])
        : '',
    createdAtIso: toIsoString(data.createdAt),
    source: 'firestore' as const,
  };
}

export function subscribeToProjectActivities(
  projectId: string,
  onData: (activities: ProjectActivityRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'projectActivities';
  const q = query(
    collection(db, 'projectActivities'),
    where('projectId', '==', projectId),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapActivityDoc(d, projectId)));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeToGlobalProjectActivities(
  limitCount: number,
  onData: (activities: ProjectActivityRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'projectActivities';
  const q = query(
    collection(db, 'projectActivities'),
    orderBy('createdAt', 'desc'),
    limit(Math.max(1, Math.min(80, limitCount)))
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapActivityDoc(d)));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function submitOwnershipClaimToFirestore(
  user: User,
  project: CatalogProject,
  verificationMethod: OwnershipClaimRecord['verificationMethod'],
  proofNote: string
): Promise<void> {
  const claimId = `clm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `ownershipClaims/${claimId}`;
  try {
    await setDoc(doc(db, 'ownershipClaims', claimId), {
      projectId: project.id.slice(0, 128),
      projectSlug: project.slug.slice(0, 120),
      claimantUid: user.uid,
      verificationMethod,
      proofNote: proofNote.slice(0, 1000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeToUserReports(
  userId: string,
  onData: (reports: ProjectReportRecord[]) => void
): Unsubscribe {
  const path = 'reports';
  const q = query(collection(db, 'reports'), where('reporterUid', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: String(data.projectId || ''),
            projectSlug: String(data.projectSlug || ''),
            reporterUid: String(data.reporterUid || ''),
            reason: data.reason || 'broken_link',
            details: String(data.details || ''),
            status: data.status || 'open',
            createdAtIso: toIsoString(data.createdAt),
          };
        })
      );
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeToUserClaims(
  userId: string,
  onData: (claims: OwnershipClaimRecord[]) => void
): Unsubscribe {
  const path = 'ownershipClaims';
  const q = query(collection(db, 'ownershipClaims'), where('claimantUid', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: String(data.projectId || ''),
            projectSlug: String(data.projectSlug || ''),
            claimantUid: String(data.claimantUid || ''),
            verificationMethod: data.verificationMethod || 'github_repo',
            proofNote: String(data.proofNote || ''),
            status: data.status || 'pending',
            createdAtIso: toIsoString(data.createdAt),
          };
        })
      );
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function subscribeNewsletterInFirestore(
  user: User,
  email: string,
  preferredLanguage: AppLanguage
): Promise<void> {
  const subId = `sub_${user.uid.slice(0, 64)}`;
  const path = `newsletterSubscribers/${subId}`;
  try {
    await setDoc(doc(db, 'newsletterSubscribers', subId), {
      uid: user.uid,
      email: email.slice(0, 200),
      preferredLanguage,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export function subscribeToProjectMilestones(
  projectId: string,
  onData: (milestones: ProjectMilestoneRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'projectMilestones';
  const q = query(
    collection(db, 'projectMilestones'),
    where('projectId', '==', projectId),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list: ProjectMilestoneRecord[] = snap.docs.map((d) => {
        const data = d.data();
        const kindRaw = String(data.kind || 'update');
        const kind: CreatorMilestoneKind =
          kindRaw === 'release' ||
          kindRaw === 'launch' ||
          kindRaw === 'feature' ||
          kindRaw === 'fix'
            ? kindRaw
            : 'update';
        const createdAtIso = toIsoString(data.createdAt);
        const occurredAtIso =
          typeof data.occurredAtIso === 'string' && data.occurredAtIso
            ? data.occurredAtIso
            : createdAtIso;
        return {
          id: d.id,
          projectId: String(data.projectId || projectId),
          projectSlug: String(data.projectSlug || ''),
          authorUid: String(data.authorUid || ''),
          authorName: String(data.authorName || 'Maker'),
          authorHandle: String(data.authorHandle || ''),
          kind,
          versionTag: String(data.versionTag || ''),
          title: String(data.title || ''),
          summary: String(data.summary || ''),
          externalUrl: String(data.externalUrl || ''),
          occurredAtIso,
          createdAtIso,
          source: 'firestore' as const,
        };
      });
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function createProjectMilestoneInFirestore(
  user: User,
  project: Pick<CatalogProject, 'id' | 'slug'>,
  payload: {
    kind: CreatorMilestoneKind;
    versionTag: string;
    title: string;
    summary: string;
    externalUrl: string;
    occurredAtIso: string;
  }
): Promise<ProjectMilestoneRecord> {
  const milestoneId = `ms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `projectMilestones/${milestoneId}`;
  const actor = buildPublicActorFields(user);

  const docPayload = {
    projectId: project.id.slice(0, 128),
    projectSlug: project.slug.slice(0, 120),
    authorUid: user.uid,
    authorName: actor.actorName.slice(0, 100),
    authorHandle: actor.actorHandle.slice(0, 80),
    kind: payload.kind,
    versionTag: payload.versionTag.trim().slice(0, 40),
    title: payload.title.trim().slice(0, 140),
    summary: payload.summary.trim().slice(0, 800),
    externalUrl: payload.externalUrl.trim().slice(0, 500),
    occurredAtIso: payload.occurredAtIso.slice(0, 40),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'projectMilestones', milestoneId), docPayload);
    return {
      id: milestoneId,
      projectId: docPayload.projectId,
      projectSlug: docPayload.projectSlug,
      authorUid: docPayload.authorUid,
      authorName: docPayload.authorName,
      authorHandle: docPayload.authorHandle,
      kind: docPayload.kind,
      versionTag: docPayload.versionTag,
      title: docPayload.title,
      summary: docPayload.summary,
      externalUrl: docPayload.externalUrl,
      occurredAtIso: docPayload.occurredAtIso,
      createdAtIso: new Date().toISOString(),
      source: 'firestore',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteProjectMilestoneInFirestore(milestoneId: string): Promise<void> {
  const path = `projectMilestones/${milestoneId}`;
  try {
    await deleteDoc(doc(db, 'projectMilestones', milestoneId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeToCurrentMemberRecord(
  uid: string,
  onData: (member: MemberRecord | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `memberDirectory/${uid}`;
  return onSnapshot(
    doc(db, 'memberDirectory', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapMemberDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeToAllMembers(
  onData: (members: MemberRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'memberDirectory';
  const q = query(collection(db, 'memberDirectory'), orderBy('lastLoginAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => mapMemberDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function adminUpdateMemberStatus(
  memberUid: string,
  status: 'active' | 'suspended',
  reason: string,
  adminEmail: string
): Promise<void> {
  const path = `memberDirectory/${memberUid}`;
  try {
    await updateDoc(doc(db, 'memberDirectory', memberUid), {
      status,
      suspensionReason: status === 'suspended' ? reason.trim().slice(0, 400) : '',
      suspendedBy: status === 'suspended' ? adminEmail.trim().slice(0, 200) : '',
      suspendedAtIso: status === 'suspended' ? new Date().toISOString() : '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminDeleteMember(
  memberUid: string,
  options: { deleteOwnedProjects?: boolean; ownedProjectIds?: string[] } = {}
): Promise<void> {
  const path = `memberDirectory/${memberUid}`;
  try {
    const deleteRefs = [
      doc(db, 'memberDirectory', memberUid),
      doc(db, 'users', memberUid, 'public', 'profile'),
      doc(db, 'users', memberUid, 'private', 'info'),
    ];

    const [bookmarksSnap, likesSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', memberUid, 'bookmarks'), where('userId', '==', memberUid))),
      getDocs(query(collection(db, 'users', memberUid, 'likes'), where('userId', '==', memberUid))),
    ]);

    for (const d of bookmarksSnap.docs) deleteRefs.push(d.ref);
    for (const d of likesSnap.docs) deleteRefs.push(d.ref);

    if (options.deleteOwnedProjects && Array.isArray(options.ownedProjectIds)) {
      for (const projId of options.ownedProjectIds) {
        if (projId) deleteRefs.push(doc(db, 'projects', projId));
      }
    }

    for (let i = 0; i < deleteRefs.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of deleteRefs.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function subscribeToAllReports(
  onData: (reports: ProjectReportRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'reports';
  const q = query(collection(db, 'reports'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: String(data.projectId || ''),
            projectSlug: String(data.projectSlug || ''),
            reporterUid: String(data.reporterUid || ''),
            reason: data.reason || 'broken_link',
            details: String(data.details || ''),
            status: data.status || 'open',
            createdAtIso: toIsoString(data.createdAt),
          };
        })
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function adminUpdateReportStatus(
  reportId: string,
  status: ProjectReportRecord['status']
): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export function subscribeToAllClaims(
  onData: (claims: OwnershipClaimRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'ownershipClaims';
  const q = query(collection(db, 'ownershipClaims'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            projectId: String(data.projectId || ''),
            projectSlug: String(data.projectSlug || ''),
            claimantUid: String(data.claimantUid || ''),
            verificationMethod: data.verificationMethod || 'github_repo',
            proofNote: String(data.proofNote || ''),
            status: data.status || 'pending',
            createdAtIso: toIsoString(data.createdAt),
          };
        })
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function adminResolveClaim(
  claimId: string,
  projectId: string,
  status: 'approved' | 'rejected'
): Promise<void> {
  const path = `ownershipClaims/${claimId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'ownershipClaims', claimId), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (status === 'approved' && projectId) {
      batch.update(doc(db, 'projects', projectId), {
        verificationStatus: 'verified',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminUpdateProjectVerification(
  projectId: string,
  verificationStatus: VerificationStatus
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      verificationStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncVisitorSessionToFirestore(
  user: User,
  payload: VisitorVisitPayload
): Promise<void> {
  if (!user.uid || user.emailVerified === false) return;
  const sessionId = payload.sessionId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  const path = `visitorSessions/${sessionId}`;
  try {
    const ref = doc(db, 'visitorSessions', sessionId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        sessionId,
        dateKey: payload.dateKey,
        uid: user.uid,
        isAuthenticated: true,
        deviceType: payload.deviceType,
        language: payload.language,
        lastPage: payload.page,
        visitedPages: [payload.page],
        pageViews: 1,
        referrerHost: payload.referrerHost.slice(0, 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = snap.data();
      const prevPages = Array.isArray(existingData.visitedPages)
        ? existingData.visitedPages.map(String)
        : [];
      const visitedPages = Array.from(new Set([...prevPages, payload.page])).slice(0, 10);
      const nextViews = Math.min(1000, Math.max(1, Number(existingData.pageViews || 1) + 1));
      await updateDoc(ref, {
        language: payload.language,
        lastPage: payload.page,
        visitedPages,
        pageViews: nextViews,
        deviceType: payload.deviceType,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal telemetry sync failure
  }
}

export function subscribeToVisitorSessions(
  onData: (sessions: VisitorSessionRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'visitorSessions';
  const q = query(collection(db, 'visitorSessions'), orderBy('updatedAt', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          const deviceRaw = String(data.deviceType || 'desktop');
          const deviceType: VisitorDeviceType =
            deviceRaw === 'mobile' || deviceRaw === 'tablet' ? deviceRaw : 'desktop';
          const langRaw = String(data.language || 'ko');
          const language: AppLanguage =
            langRaw === 'en' || langRaw === 'zh' || langRaw === 'ja' ? langRaw : 'ko';
          const lastPageRaw = String(data.lastPage || 'home');
          const lastPage: ActivePage =
            lastPageRaw === 'projects' ||
            lastPageRaw === 'discover' ||
            lastPageRaw === 'stars' ||
            lastPageRaw === 'maker' ||
            lastPageRaw === 'submit' ||
            lastPageRaw === 'admin'
              ? lastPageRaw
              : 'home';
          const visitedPages = Array.isArray(data.visitedPages)
            ? data.visitedPages.map((p) => String(p) as ActivePage)
            : [lastPage];
          return {
            sessionId: String(data.sessionId || d.id),
            dateKey: String(data.dateKey || ''),
            uid: String(data.uid || ''),
            isAuthenticated: Boolean(data.isAuthenticated),
            deviceType,
            language,
            lastPage,
            visitedPages,
            pageViews: Math.max(1, Number(data.pageViews || 1)),
            referrerHost: String(data.referrerHost || ''),
            createdAtIso: toIsoString(data.createdAt),
            updatedAtIso: toIsoString(data.updatedAt),
          };
        })
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

function mapProjectCommentDoc(id: string, data: Record<string, unknown>): ProjectCommentRecord {
  const createdAtIso = toIsoString(data.createdAt);
  const updatedAtIso = data.updatedAt ? toIsoString(data.updatedAt) : createdAtIso;
  return {
    id,
    projectId: String(data.projectId || ''),
    projectSlug: String(data.projectSlug || ''),
    authorUid: String(data.authorUid || ''),
    authorName: String(data.authorName || 'W-Vibe Member'),
    authorHandle: String(data.authorHandle || ''),
    body: String(data.body || ''),
    likesCount: Math.max(0, Number(data.likesCount || 0)),
    createdAtIso,
    updatedAtIso,
    source: 'firestore',
  };
}

export function subscribeToProjectComments(
  onData: (comments: ProjectCommentRecord[]) => void,
  onError?: (err: Error) => void,
  limitCount = 250
): Unsubscribe {
  const path = 'projectComments';
  const q = query(
    collection(db, 'projectComments'),
    orderBy('createdAt', 'desc'),
    limit(Math.max(1, Math.min(400, limitCount)))
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => mapProjectCommentDoc(d.id, d.data() as Record<string, unknown>))
      );
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export function subscribeToUserCommentLikes(
  userId: string,
  onData: (commentIds: Set<string>) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${userId}/commentLikes`;
  const q = query(collection(db, 'users', userId, 'commentLikes'), where('userId', '==', userId));
  return onSnapshot(
    q,
    (snap) => {
      onData(new Set(snap.docs.map((d) => d.id)));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) onError(wrapped);
      }
    }
  );
}

export async function createProjectCommentInFirestore(
  user: User,
  project: Pick<CatalogProject, 'id' | 'slug'>,
  rawBody: string
): Promise<ProjectCommentRecord> {
  const validated = validateCommentBody(rawBody);
  if (!validated.ok) {
    throw new Error(
      validated.reason === 'empty'
        ? 'Comment cannot be empty'
        : 'Comment exceeds maximum 1000 character length'
    );
  }

  const commentId = `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `projectComments/${commentId}`;
  const actor = buildPublicActorFields(user);
  const projectId = project.id.slice(0, 128);
  const projectSlug = normalizeCommentProjectSlug(project.slug, projectId);
  const nowIso = new Date().toISOString();

  try {
    await setDoc(doc(db, 'projectComments', commentId), {
      projectId,
      projectSlug,
      authorUid: actor.actorUid,
      authorName: actor.actorName,
      authorHandle: actor.actorHandle,
      body: validated.body,
      likesCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: commentId,
      projectId,
      projectSlug,
      authorUid: actor.actorUid,
      authorName: actor.actorName,
      authorHandle: actor.actorHandle,
      body: validated.body,
      likesCount: 0,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
      source: 'firestore',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteProjectCommentInFirestore(commentId: string): Promise<void> {
  const path = `projectComments/${commentId}`;
  try {
    await deleteDoc(doc(db, 'projectComments', commentId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function toggleCommentLikeInFirestore(
  user: User,
  comment: Pick<ProjectCommentRecord, 'id' | 'projectId'>,
  currentlyLiked: boolean
): Promise<void> {
  const queueKey = `comment_like:${user.uid}:${comment.id}`;
  return enqueueEngagementMutation(queueKey, async () => {
    const userCommentLikePath = `users/${user.uid}/commentLikes/${comment.id}`;
    const userCommentLikeRef = doc(db, 'users', user.uid, 'commentLikes', comment.id);
    const commentLikeRef = doc(db, 'projectComments', comment.id, 'likes', user.uid);
    const commentRef = doc(db, 'projectComments', comment.id);

    try {
      const [userLikeSnap, commentLikeSnap, commentSnap] = await Promise.all([
        getDoc(userCommentLikeRef),
        getDoc(commentLikeRef),
        getDoc(commentRef),
      ]);

      const plan = planCommentLikeBatch({
        currentlyLiked,
        userCommentLikeExists: userLikeSnap.exists(),
        commentLikeDocExists: commentLikeSnap.exists(),
        parentCommentExists: commentSnap.exists(),
        currentLikesCount: Number(commentSnap.data()?.likesCount ?? 0),
      });

      if (!plan.hasWrites) return;

      const batch = writeBatch(db);
      const safeProjectId = comment.projectId.slice(0, 128);

      if (plan.userCommentLikeOp === 'create') {
        batch.set(userCommentLikeRef, {
          commentId: comment.id,
          projectId: safeProjectId,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
      } else if (plan.userCommentLikeOp === 'delete') {
        batch.delete(userCommentLikeRef);
      }

      if (plan.commentLikeOp === 'create') {
        batch.set(commentLikeRef, {
          commentId: comment.id,
          projectId: safeProjectId,
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
      } else if (plan.commentLikeOp === 'delete') {
        batch.delete(commentLikeRef);
      }

      if (plan.parentLikesDelta !== 0) {
        batch.update(commentRef, {
          likesCount: increment(plan.parentLikesDelta),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, userCommentLikePath);
    }
  });
}



