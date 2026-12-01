export type BatchDocOp = 'create' | 'delete' | 'none';

export interface EngagementBatchPlan {
  userDocOp: BatchDocOp;
  activityOp: BatchDocOp;
  projectLikeOp: BatchDocOp;
  parentCountDelta: -1 | 0 | 1;
  hasWrites: boolean;
}

export interface PlanEngagementBatchInput {
  action: 'like' | 'bookmark';
  currentlyActive: boolean;
  isCuratedSeed: boolean;
  userDocExists: boolean;
  activityDocExists: boolean;
  projectLikeDocExists?: boolean;
  parentProjectExists: boolean;
  currentParentCount: number;
}

/**
 * Computes idempotent, security-rule-safe batch operations for toggling a user
 * like or bookmark so stale activity/subcollection documents never trigger
 * invalid `update` calls on immutable `projectActivities` or `delete` on
 * non-existent docs.
 */
export function planEngagementBatch(input: PlanEngagementBatchInput): EngagementBatchPlan {
  const safeCount = Number.isFinite(input.currentParentCount)
    ? Math.max(0, Math.floor(input.currentParentCount))
    : 0;

  if (!input.currentlyActive) {
    const userDocOp: BatchDocOp = input.userDocExists ? 'none' : 'create';
    const activityOp: BatchDocOp = input.activityDocExists ? 'none' : 'create';

    let projectLikeOp: BatchDocOp = 'none';
    let parentCountDelta: -1 | 0 | 1 = 0;

    if (!input.isCuratedSeed && input.parentProjectExists) {
      if (input.action === 'like') {
        if (!input.projectLikeDocExists) {
          projectLikeOp = 'create';
          parentCountDelta = 1;
        }
      } else if (!input.userDocExists) {
        parentCountDelta = 1;
      }
    }

    return {
      userDocOp,
      activityOp,
      projectLikeOp,
      parentCountDelta,
      hasWrites:
        userDocOp !== 'none' ||
        activityOp !== 'none' ||
        projectLikeOp !== 'none' ||
        parentCountDelta !== 0,
    };
  }

  const userDocOp: BatchDocOp = input.userDocExists ? 'delete' : 'none';
  const activityOp: BatchDocOp = input.activityDocExists ? 'delete' : 'none';

  let projectLikeOp: BatchDocOp = 'none';
  let parentCountDelta: -1 | 0 | 1 = 0;

  if (!input.isCuratedSeed && input.parentProjectExists && safeCount > 0) {
    if (input.action === 'like') {
      if (input.projectLikeDocExists) {
        projectLikeOp = 'delete';
        parentCountDelta = -1;
      }
    } else if (input.userDocExists) {
      parentCountDelta = -1;
    }
  }

  return {
    userDocOp,
    activityOp,
    projectLikeOp,
    parentCountDelta,
    hasWrites:
      userDocOp !== 'none' ||
      activityOp !== 'none' ||
      projectLikeOp !== 'none' ||
      parentCountDelta !== 0,
  };
}
