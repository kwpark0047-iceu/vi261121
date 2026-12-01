export type EngagementAction = 'like' | 'bookmark' | 'comment' | 'comment_like';

export type AuthEngagementGuardResult =
  | { allowed: true }
  | { allowed: false; reason: 'auth_required'; action: EngagementAction };

export function resolveEngagementAuthGuard(
  user: { uid: string } | null | undefined,
  action: EngagementAction
): AuthEngagementGuardResult {
  if (!user || !user.uid) {
    return {
      allowed: false,
      reason: 'auth_required',
      action,
    };
  }
  return { allowed: true };
}

export function computeAuthenticatedEngagementSets(params: {
  user: { uid: string } | null | undefined;
  firestoreLikes: ReadonlySet<string>;
  firestoreBookmarks: ReadonlySet<string>;
  optimisticLikes?: ReadonlyMap<string, boolean>;
  optimisticBookmarks?: ReadonlyMap<string, boolean>;
}): {
  likedIds: Set<string>;
  bookmarkedIds: Set<string>;
} {
  if (!params.user || !params.user.uid) {
    return {
      likedIds: new Set<string>(),
      bookmarkedIds: new Set<string>(),
    };
  }

  const likedIds = new Set<string>(params.firestoreLikes);
  if (params.optimisticLikes) {
    for (const [projectId, nextLiked] of params.optimisticLikes.entries()) {
      if (nextLiked) likedIds.add(projectId);
      else likedIds.delete(projectId);
    }
  }

  const bookmarkedIds = new Set<string>(params.firestoreBookmarks);
  if (params.optimisticBookmarks) {
    for (const [projectId, nextBookmarked] of params.optimisticBookmarks.entries()) {
      if (nextBookmarked) bookmarkedIds.add(projectId);
      else bookmarkedIds.delete(projectId);
    }
  }

  return { likedIds, bookmarkedIds };
}
