import test from 'node:test';
import assert from 'node:assert/strict';
import { planEngagementBatch } from './engagementBatchPlan';

test('planEngagementBatch creates all like docs and increments likesCount on fresh non-seed project', () => {
  const plan = planEngagementBatch({
    action: 'like',
    currentlyActive: false,
    isCuratedSeed: false,
    userDocExists: false,
    activityDocExists: false,
    projectLikeDocExists: false,
    parentProjectExists: true,
    currentParentCount: 2,
  });

  assert.deepEqual(plan, {
    userDocOp: 'create',
    activityOp: 'create',
    projectLikeOp: 'create',
    parentCountDelta: 1,
    hasWrites: true,
  });
});

test('planEngagementBatch reconciles missing user like doc when activity and project like already exist', () => {
  const plan = planEngagementBatch({
    action: 'like',
    currentlyActive: false,
    isCuratedSeed: false,
    userDocExists: false,
    activityDocExists: true,
    projectLikeDocExists: true,
    parentProjectExists: true,
    currentParentCount: 2,
  });

  assert.deepEqual(plan, {
    userDocOp: 'create',
    activityOp: 'none',
    projectLikeOp: 'none',
    parentCountDelta: 0,
    hasWrites: true,
  });
});

test('planEngagementBatch skips writes when all like docs already exist', () => {
  const plan = planEngagementBatch({
    action: 'like',
    currentlyActive: false,
    isCuratedSeed: false,
    userDocExists: true,
    activityDocExists: true,
    projectLikeDocExists: true,
    parentProjectExists: true,
    currentParentCount: 2,
  });

  assert.deepEqual(plan, {
    userDocOp: 'none',
    activityOp: 'none',
    projectLikeOp: 'none',
    parentCountDelta: 0,
    hasWrites: false,
  });
});

test('planEngagementBatch skips deleting missing activity doc and avoids negative parent count on unlike', () => {
  const plan = planEngagementBatch({
    action: 'like',
    currentlyActive: true,
    isCuratedSeed: false,
    userDocExists: true,
    activityDocExists: false,
    projectLikeDocExists: true,
    parentProjectExists: true,
    currentParentCount: 0,
  });

  assert.deepEqual(plan, {
    userDocOp: 'delete',
    activityOp: 'none',
    projectLikeOp: 'none',
    parentCountDelta: 0,
    hasWrites: true,
  });
});

test('planEngagementBatch handles bookmark add/remove idempotently for curated seed and firestore projects', () => {
  const seedAdd = planEngagementBatch({
    action: 'bookmark',
    currentlyActive: false,
    isCuratedSeed: true,
    userDocExists: false,
    activityDocExists: true,
    parentProjectExists: false,
    currentParentCount: 10,
  });

  assert.deepEqual(seedAdd, {
    userDocOp: 'create',
    activityOp: 'none',
    projectLikeOp: 'none',
    parentCountDelta: 0,
    hasWrites: true,
  });

  const fsRemove = planEngagementBatch({
    action: 'bookmark',
    currentlyActive: true,
    isCuratedSeed: false,
    userDocExists: true,
    activityDocExists: true,
    parentProjectExists: true,
    currentParentCount: 3,
  });

  assert.deepEqual(fsRemove, {
    userDocOp: 'delete',
    activityOp: 'delete',
    projectLikeOp: 'none',
    parentCountDelta: -1,
    hasWrites: true,
  });
});
