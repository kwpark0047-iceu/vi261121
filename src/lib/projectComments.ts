import type { ProjectCommentRecord } from '../types/vibeatlas';
import type { BatchDocOp } from './engagementBatchPlan';

export const MIN_COMMENT_LENGTH = 1;
export const MAX_COMMENT_LENGTH = 1000;

export type CommentSortOption = 'newest' | 'most_liked';

export type CommentValidationResult =
  | { ok: true; body: string }
  | { ok: false; reason: 'empty' | 'too_long'; length: number };

export function normalizeCommentText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
}

export function validateCommentBody(raw: string): CommentValidationResult {
  const body = normalizeCommentText(raw);
  if (body.length < MIN_COMMENT_LENGTH) {
    return { ok: false, reason: 'empty', length: body.length };
  }
  if (body.length > MAX_COMMENT_LENGTH) {
    return { ok: false, reason: 'too_long', length: body.length };
  }
  return { ok: true, body };
}

export function normalizeCommentProjectSlug(slug: string, projectId: string): string {
  const raw = (slug || projectId || 'pr').trim().slice(0, 120);
  return raw.length >= 2 ? raw : raw.padEnd(2, '_');
}

export function sortProjectComments(
  comments: ReadonlyArray<ProjectCommentRecord>,
  sort: CommentSortOption = 'newest'
): ProjectCommentRecord[] {
  return [...comments].sort((a, b) => {
    if (sort === 'most_liked') {
      const likeDiff = (b.likesCount || 0) - (a.likesCount || 0);
      if (likeDiff !== 0) return likeDiff;
    }
    const timeDiff = Date.parse(b.createdAtIso || '') - Date.parse(a.createdAtIso || '');
    if (!Number.isNaN(timeDiff) && timeDiff !== 0) return timeDiff;
    return a.id.localeCompare(b.id);
  });
}

export function groupCommentsByProjectId(
  comments: ReadonlyArray<ProjectCommentRecord>,
  sort: CommentSortOption = 'newest'
): Map<string, ProjectCommentRecord[]> {
  const grouped = new Map<string, ProjectCommentRecord[]>();
  for (const comment of sortProjectComments(comments, sort)) {
    if (!comment.projectId) continue;
    const list = grouped.get(comment.projectId);
    if (list) {
      list.push(comment);
    } else {
      grouped.set(comment.projectId, [comment]);
    }
  }
  return grouped;
}

export function computeAuthenticatedCommentLikeSet(params: {
  user: { uid: string } | null | undefined;
  firestoreLikedCommentIds: ReadonlySet<string>;
  optimisticCommentLikes?: ReadonlyMap<string, boolean>;
}): Set<string> {
  if (!params.user || !params.user.uid) {
    return new Set<string>();
  }
  const liked = new Set<string>(params.firestoreLikedCommentIds);
  if (params.optimisticCommentLikes) {
    for (const [commentId, nextLiked] of params.optimisticCommentLikes.entries()) {
      if (nextLiked) liked.add(commentId);
      else liked.delete(commentId);
    }
  }
  return liked;
}

export function computeDisplayCommentLikesCount(params: {
  commentId: string;
  baseLikesCount: number;
  firestoreLikedCommentIds: ReadonlySet<string>;
  optimisticCommentLikes?: ReadonlyMap<string, boolean>;
  user: { uid: string } | null | undefined;
}): number {
  const safeBase = Math.max(0, Math.floor(params.baseLikesCount || 0));
  if (!params.user || !params.user.uid || !params.optimisticCommentLikes) {
    return safeBase;
  }
  const optimisticNext = params.optimisticCommentLikes.get(params.commentId);
  if (optimisticNext === undefined) {
    return safeBase;
  }
  const persistedLiked = params.firestoreLikedCommentIds.has(params.commentId);
  if (optimisticNext === persistedLiked) {
    return safeBase;
  }
  return optimisticNext ? safeBase + 1 : Math.max(0, safeBase - 1);
}

export function canUserDeleteComment(
  comment: Pick<ProjectCommentRecord, 'authorUid'>,
  userUid: string | null | undefined,
  isAdmin = false
): boolean {
  if (!userUid) return false;
  return Boolean(isAdmin || comment.authorUid === userUid);
}

export interface CommentLikeBatchPlan {
  userCommentLikeOp: BatchDocOp;
  commentLikeOp: BatchDocOp;
  parentLikesDelta: -1 | 0 | 1;
  hasWrites: boolean;
}

export interface PlanCommentLikeBatchInput {
  currentlyLiked: boolean;
  userCommentLikeExists: boolean;
  commentLikeDocExists: boolean;
  parentCommentExists: boolean;
  currentLikesCount: number;
}

/**
 * Computes an idempotent atomic batch plan for toggling a comment like,
 * matching firestore.rules `existsAfter` and `getAfter` counter invariants.
 */
export function planCommentLikeBatch(input: PlanCommentLikeBatchInput): CommentLikeBatchPlan {
  const safeCount = Number.isFinite(input.currentLikesCount)
    ? Math.max(0, Math.floor(input.currentLikesCount))
    : 0;

  if (!input.currentlyLiked) {
    const userCommentLikeOp: BatchDocOp = input.userCommentLikeExists ? 'none' : 'create';
    let commentLikeOp: BatchDocOp = 'none';
    let parentLikesDelta: -1 | 0 | 1 = 0;

    if (input.parentCommentExists && !input.commentLikeDocExists) {
      commentLikeOp = 'create';
      parentLikesDelta = 1;
    }

    return {
      userCommentLikeOp,
      commentLikeOp,
      parentLikesDelta,
      hasWrites:
        userCommentLikeOp !== 'none' || commentLikeOp !== 'none' || parentLikesDelta !== 0,
    };
  }

  const userCommentLikeOp: BatchDocOp = input.userCommentLikeExists ? 'delete' : 'none';
  let commentLikeOp: BatchDocOp = 'none';
  let parentLikesDelta: -1 | 0 | 1 = 0;

  if (input.parentCommentExists && input.commentLikeDocExists && safeCount > 0) {
    commentLikeOp = 'delete';
    parentLikesDelta = -1;
  }

  return {
    userCommentLikeOp,
    commentLikeOp,
    parentLikesDelta,
    hasWrites: userCommentLikeOp !== 'none' || commentLikeOp !== 'none' || parentLikesDelta !== 0,
  };
}
