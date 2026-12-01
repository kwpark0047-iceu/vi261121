import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProjectCommentRecord } from '../types/vibeatlas';
import {
  canUserDeleteComment,
  computeAuthenticatedCommentLikeSet,
  computeDisplayCommentLikesCount,
  groupCommentsByProjectId,
  MAX_COMMENT_LENGTH,
  normalizeCommentProjectSlug,
  planCommentLikeBatch,
  sortProjectComments,
  validateCommentBody,
} from './projectComments';

function makeComment(overrides: Partial<ProjectCommentRecord> = {}): ProjectCommentRecord {
  return {
    id: 'cmt_1',
    projectId: 'proj_1',
    projectSlug: 'proj-one',
    authorUid: 'user_1',
    authorName: 'Alice',
    authorHandle: '',
    body: 'Great tool!',
    likesCount: 0,
    createdAtIso: '2026-12-01T00:00:00.000Z',
    updatedAtIso: '2026-12-01T00:00:00.000Z',
    source: 'firestore',
    ...overrides,
  };
}

test('validateCommentBody rejects empty or whitespace-only text and overly long text', () => {
  assert.deepEqual(validateCommentBody('   \n\t  '), {
    ok: false,
    reason: 'empty',
    length: 0,
  });

  const tooLong = 'a'.repeat(MAX_COMMENT_LENGTH + 1);
  assert.deepEqual(validateCommentBody(tooLong), {
    ok: false,
    reason: 'too_long',
    length: MAX_COMMENT_LENGTH + 1,
  });

  const valid = validateCommentBody('  첫 번째 줄\r\n\r\n\r\n\r\n\r\n두 번째 줄  ');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.body, '첫 번째 줄\n\n\n두 번째 줄');
  }
});

test('normalizeCommentProjectSlug enforces minimum 2 characters and 120 max characters', () => {
  assert.equal(normalizeCommentProjectSlug('a', 'p'), 'a_');
  assert.equal(normalizeCommentProjectSlug('', 'p'), 'p_');
  assert.equal(normalizeCommentProjectSlug('my-slug', 'proj_1'), 'my-slug');
  assert.equal(normalizeCommentProjectSlug('x'.repeat(150), 'proj_1').length, 120);
});

test('sortProjectComments and groupCommentsByProjectId order by newest or most_liked', () => {
  const c1 = makeComment({
    id: 'cmt_1',
    projectId: 'proj_a',
    likesCount: 2,
    createdAtIso: '2026-12-01T01:00:00.000Z',
  });
  const c2 = makeComment({
    id: 'cmt_2',
    projectId: 'proj_a',
    likesCount: 9,
    createdAtIso: '2026-12-01T00:30:00.000Z',
  });
  const c3 = makeComment({
    id: 'cmt_3',
    projectId: 'proj_b',
    likesCount: 1,
    createdAtIso: '2026-12-01T02:00:00.000Z',
  });

  assert.deepEqual(
    sortProjectComments([c1, c2, c3], 'newest').map((c) => c.id),
    ['cmt_3', 'cmt_1', 'cmt_2']
  );
  assert.deepEqual(
    sortProjectComments([c1, c2, c3], 'most_liked').map((c) => c.id),
    ['cmt_2', 'cmt_1', 'cmt_3']
  );

  const grouped = groupCommentsByProjectId([c1, c2, c3], 'most_liked');
  assert.deepEqual(
    grouped.get('proj_a')?.map((c) => c.id),
    ['cmt_2', 'cmt_1']
  );
  assert.deepEqual(
    grouped.get('proj_b')?.map((c) => c.id),
    ['cmt_3']
  );
});

test('computeAuthenticatedCommentLikeSet and computeDisplayCommentLikesCount reconcile optimistic updates', () => {
  const guestSet = computeAuthenticatedCommentLikeSet({
    user: null,
    firestoreLikedCommentIds: new Set(['cmt_1']),
    optimisticCommentLikes: new Map([['cmt_2', true]]),
  });
  assert.equal(guestSet.size, 0);

  const user = { uid: 'u1' };
  const firestoreSet = new Set(['cmt_1']);
  const optimistic = new Map<string, boolean>([
    ['cmt_1', false],
    ['cmt_2', true],
  ]);

  const effective = computeAuthenticatedCommentLikeSet({
    user,
    firestoreLikedCommentIds: firestoreSet,
    optimisticCommentLikes: optimistic,
  });
  assert.equal(effective.has('cmt_1'), false);
  assert.equal(effective.has('cmt_2'), true);

  assert.equal(
    computeDisplayCommentLikesCount({
      commentId: 'cmt_1',
      baseLikesCount: 3,
      firestoreLikedCommentIds: firestoreSet,
      optimisticCommentLikes: optimistic,
      user,
    }),
    2
  );
  assert.equal(
    computeDisplayCommentLikesCount({
      commentId: 'cmt_2',
      baseLikesCount: 0,
      firestoreLikedCommentIds: firestoreSet,
      optimisticCommentLikes: optimistic,
      user,
    }),
    1
  );
});

test('canUserDeleteComment allows only author or admin', () => {
  const cmt = makeComment({ authorUid: 'author_1' });
  assert.equal(canUserDeleteComment(cmt, null, false), false);
  assert.equal(canUserDeleteComment(cmt, 'other_user', false), false);
  assert.equal(canUserDeleteComment(cmt, 'author_1', false), true);
  assert.equal(canUserDeleteComment(cmt, 'other_user', true), true);
});

test('planCommentLikeBatch creates and deletes comment like docs atomically without underflow', () => {
  const likeFresh = planCommentLikeBatch({
    currentlyLiked: false,
    userCommentLikeExists: false,
    commentLikeDocExists: false,
    parentCommentExists: true,
    currentLikesCount: 4,
  });
  assert.deepEqual(likeFresh, {
    userCommentLikeOp: 'create',
    commentLikeOp: 'create',
    parentLikesDelta: 1,
    hasWrites: true,
  });

  const likeReconcile = planCommentLikeBatch({
    currentlyLiked: false,
    userCommentLikeExists: false,
    commentLikeDocExists: true,
    parentCommentExists: true,
    currentLikesCount: 4,
  });
  assert.deepEqual(likeReconcile, {
    userCommentLikeOp: 'create',
    commentLikeOp: 'none',
    parentLikesDelta: 0,
    hasWrites: true,
  });

  const unlikeFresh = planCommentLikeBatch({
    currentlyLiked: true,
    userCommentLikeExists: true,
    commentLikeDocExists: true,
    parentCommentExists: true,
    currentLikesCount: 4,
  });
  assert.deepEqual(unlikeFresh, {
    userCommentLikeOp: 'delete',
    commentLikeOp: 'delete',
    parentLikesDelta: -1,
    hasWrites: true,
  });

  const unlikeZeroGuard = planCommentLikeBatch({
    currentlyLiked: true,
    userCommentLikeExists: true,
    commentLikeDocExists: true,
    parentCommentExists: true,
    currentLikesCount: 0,
  });
  assert.deepEqual(unlikeZeroGuard, {
    userCommentLikeOp: 'delete',
    commentLikeOp: 'none',
    parentLikesDelta: 0,
    hasWrites: true,
  });

  const unlikeDeletedParent = planCommentLikeBatch({
    currentlyLiked: true,
    userCommentLikeExists: true,
    commentLikeDocExists: false,
    parentCommentExists: false,
    currentLikesCount: 0,
  });
  assert.deepEqual(unlikeDeletedParent, {
    userCommentLikeOp: 'delete',
    commentLikeOp: 'none',
    parentLikesDelta: 0,
    hasWrites: true,
  });
});
