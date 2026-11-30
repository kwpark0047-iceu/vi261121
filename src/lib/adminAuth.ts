import type { MemberRecord } from '../types/vibeatlas';

export const FIXED_ADMIN_EMAIL = 'kwpark0047@gmail.com';

export interface AdminUserCandidate {
  uid?: string | null;
  email?: string | null;
  emailVerified?: boolean | null;
}

export function isFixedAdminEmail(email: string | null | undefined): boolean {
  if (typeof email !== 'string') return false;
  return email.trim().toLowerCase() === FIXED_ADMIN_EMAIL;
}

export function isAdminUser(
  user: AdminUserCandidate | null | undefined,
  memberDoc?: Pick<MemberRecord, 'role' | 'status' | 'email'> | null
): boolean {
  if (!user || !user.uid) return false;
  if (user.emailVerified === false) return false;
  if (isFixedAdminEmail(user.email)) {
    return true;
  }
  if (
    memberDoc &&
    isFixedAdminEmail(memberDoc.email) &&
    memberDoc.role === 'admin' &&
    memberDoc.status === 'active'
  ) {
    return true;
  }
  return false;
}

export function isMemberSuspended(memberDoc: Pick<MemberRecord, 'status' | 'email'> | null | undefined): boolean {
  if (!memberDoc) return false;
  if (isFixedAdminEmail(memberDoc.email)) return false;
  return memberDoc.status === 'suspended' || memberDoc.status === 'deleted';
}

export type MemberActionBlockReason = 'unauthenticated' | 'suspended' | 'deleted' | null;

export interface MemberActionPermission {
  allowed: boolean;
  reason: MemberActionBlockReason;
}

export function canMemberPerformAction(
  user: AdminUserCandidate | null | undefined,
  memberDoc?: Pick<MemberRecord, 'status' | 'email'> | null
): MemberActionPermission {
  if (!user || !user.uid) {
    return { allowed: false, reason: 'unauthenticated' };
  }
  if (isFixedAdminEmail(user.email)) {
    return { allowed: true, reason: null };
  }
  if (memberDoc?.status === 'deleted') {
    return { allowed: false, reason: 'deleted' };
  }
  if (memberDoc?.status === 'suspended') {
    return { allowed: false, reason: 'suspended' };
  }
  return { allowed: true, reason: null };
}
