import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canMemberPerformAction,
  FIXED_ADMIN_EMAIL,
  isAdminUser,
  isFixedAdminEmail,
  isMemberSuspended,
} from './adminAuth';

test('FIXED_ADMIN_EMAIL is locked to kwpark0047@gmail.com', () => {
  assert.equal(FIXED_ADMIN_EMAIL, 'kwpark0047@gmail.com');
  assert.equal(isFixedAdminEmail('kwpark0047@gmail.com'), true);
  assert.equal(isFixedAdminEmail('  KWPARK0047@GMAIL.COM '), true);
  assert.equal(isFixedAdminEmail('kwpark0047@iceu.kr'), false);
  assert.equal(isFixedAdminEmail('other@gmail.com'), false);
  assert.equal(isFixedAdminEmail(null), false);
});

test('isAdminUser grants access strictly to verified fixed admin identity', () => {
  assert.equal(
    isAdminUser({ uid: 'admin_1', email: 'kwpark0047@gmail.com', emailVerified: true }),
    true
  );
  assert.equal(
    isAdminUser({ uid: 'admin_1', email: 'KWPARK0047@gmail.com', emailVerified: true }),
    true
  );
  // Unverified token spoofing must be rejected
  assert.equal(
    isAdminUser({ uid: 'spoof_1', email: 'kwpark0047@gmail.com', emailVerified: false }),
    false
  );
  // Non-admin user
  assert.equal(
    isAdminUser({ uid: 'user_1', email: 'member@gmail.com', emailVerified: true }),
    false
  );
  assert.equal(isAdminUser(null), false);
});

test('isMemberSuspended and canMemberPerformAction enforce suspension and deletion states while exempting fixed admin', () => {
  assert.deepEqual(canMemberPerformAction(null, null), {
    allowed: false,
    reason: 'unauthenticated',
  });

  assert.deepEqual(
    canMemberPerformAction(
      { uid: 'u1', email: 'user@example.com', emailVerified: true },
      { status: 'active', email: 'user@example.com' }
    ),
    { allowed: true, reason: null }
  );

  assert.equal(
    isMemberSuspended({ status: 'suspended', email: 'user@example.com' }),
    true
  );
  assert.deepEqual(
    canMemberPerformAction(
      { uid: 'u1', email: 'user@example.com', emailVerified: true },
      { status: 'suspended', email: 'user@example.com' }
    ),
    { allowed: false, reason: 'suspended' }
  );

  assert.equal(
    isMemberSuspended({ status: 'deleted', email: 'user@example.com' }),
    true
  );
  assert.deepEqual(
    canMemberPerformAction(
      { uid: 'u1', email: 'user@example.com', emailVerified: true },
      { status: 'deleted', email: 'user@example.com' }
    ),
    { allowed: false, reason: 'deleted' }
  );

  // Fixed admin can never be locked out
  assert.equal(
    isMemberSuspended({ status: 'suspended', email: 'kwpark0047@gmail.com' }),
    false
  );
  assert.deepEqual(
    canMemberPerformAction(
      { uid: 'admin', email: 'kwpark0047@gmail.com', emailVerified: true },
      { status: 'suspended', email: 'kwpark0047@gmail.com' }
    ),
    { allowed: true, reason: null }
  );
});
