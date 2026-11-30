import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAuthenticatedEngagementSets,
  resolveEngagementAuthGuard,
} from './engagementAuth';

test('resolveEngagementAuthGuard blocks unauthenticated likes and bookmarks', () => {
  assert.deepEqual(resolveEngagementAuthGuard(null, 'like'), {
    allowed: false,
    reason: 'auth_required',
    action: 'like',
  });
  assert.deepEqual(resolveEngagementAuthGuard(undefined, 'bookmark'), {
    allowed: false,
    reason: 'auth_required',
    action: 'bookmark',
  });
  assert.deepEqual(resolveEngagementAuthGuard({ uid: '' }, 'like'), {
    allowed: false,
    reason: 'auth_required',
    action: 'like',
  });
  assert.deepEqual(resolveEngagementAuthGuard({ uid: 'user_123' }, 'like'), {
    allowed: true,
  });
  assert.deepEqual(resolveEngagementAuthGuard({ uid: 'user_123' }, 'bookmark'), {
    allowed: true,
  });
});

test('computeAuthenticatedEngagementSets returns empty sets for guests and merges optimistic state for signed-in users', () => {
  const guestResult = computeAuthenticatedEngagementSets({
    user: null,
    firestoreLikes: new Set(['p1']),
    firestoreBookmarks: new Set(['p2']),
    optimisticLikes: new Map([['p3', true]]),
    optimisticBookmarks: new Map([['p4', true]]),
  });
  assert.equal(guestResult.likedIds.size, 0);
  assert.equal(guestResult.bookmarkedIds.size, 0);

  const authResult = computeAuthenticatedEngagementSets({
    user: { uid: 'user_123' },
    firestoreLikes: new Set(['p1', 'p2']),
    firestoreBookmarks: new Set(['p1']),
    optimisticLikes: new Map([
      ['p2', false],
      ['p3', true],
    ]),
    optimisticBookmarks: new Map([['p4', true]]),
  });
  assert.deepEqual(Array.from(authResult.likedIds).sort(), ['p1', 'p3']);
  assert.deepEqual(Array.from(authResult.bookmarkedIds).sort(), ['p1', 'p4']);
});
