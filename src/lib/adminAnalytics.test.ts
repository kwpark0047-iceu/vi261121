import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  CatalogProject,
  MemberRecord,
  OwnershipClaimRecord,
  ProjectReportRecord,
  VisitorSessionRecord,
} from '../types/vibeatlas';
import {
  aggregateVisitorStats,
  computeMemberDirectoryStats,
  computeProjectAdminStats,
  filterAndSortMembers,
  mergeVisitorSessions,
} from './adminAnalytics';

const NOW_MS = Date.parse('2026-11-30T12:00:00.000Z');

const MEMBERS: MemberRecord[] = [
  {
    uid: 'u_admin',
    email: 'kwpark0047@gmail.com',
    displayName: 'KW Park',
    handle: '@kwpark0047',
    photoUrl: '',
    provider: 'google.com',
    role: 'admin',
    status: 'active',
    suspensionReason: '',
    suspendedBy: '',
    suspendedAtIso: '',
    loginCount: 15,
    lastPage: 'admin',
    createdAtIso: '2026-10-01T00:00:00.000Z',
    lastLoginAtIso: '2026-11-30T10:00:00.000Z',
    updatedAtIso: '2026-11-30T10:00:00.000Z',
  },
  {
    uid: 'u_member_1',
    email: 'alice@example.com',
    displayName: 'Alice Builder',
    handle: '@alice',
    photoUrl: '',
    provider: 'google.com',
    role: 'member',
    status: 'active',
    suspensionReason: '',
    suspendedBy: '',
    suspendedAtIso: '',
    loginCount: 4,
    lastPage: 'projects',
    createdAtIso: '2026-11-28T00:00:00.000Z',
    lastLoginAtIso: '2026-11-29T18:00:00.000Z',
    updatedAtIso: '2026-11-29T18:00:00.000Z',
  },
  {
    uid: 'u_member_2',
    email: 'spammer@example.com',
    displayName: 'Spam Bot',
    handle: '@spam',
    photoUrl: '',
    provider: 'google.com',
    role: 'member',
    status: 'suspended',
    suspensionReason: 'Repeated spam submissions',
    suspendedBy: 'kwpark0047@gmail.com',
    suspendedAtIso: '2026-11-25T00:00:00.000Z',
    loginCount: 2,
    lastPage: 'submit',
    createdAtIso: '2026-11-10T00:00:00.000Z',
    lastLoginAtIso: '2026-11-24T00:00:00.000Z',
    updatedAtIso: '2026-11-25T00:00:00.000Z',
  },
];

test('computeMemberDirectoryStats summarizes counts accurately', () => {
  const stats = computeMemberDirectoryStats(MEMBERS, NOW_MS);
  assert.equal(stats.totalMembers, 3);
  assert.equal(stats.activeMembers, 2);
  assert.equal(stats.suspendedMembers, 1);
  assert.equal(stats.deletedMembers, 0);
  assert.equal(stats.adminCount, 1);
  assert.equal(stats.newLast7Days, 1);
  assert.equal(stats.activeLast24Hours, 2);
});

test('filterAndSortMembers supports search, status, role, and sorting', () => {
  const suspended = filterAndSortMembers(MEMBERS, { status: 'suspended' });
  assert.equal(suspended.length, 1);
  assert.equal(suspended[0]?.uid, 'u_member_2');

  const queryMatch = filterAndSortMembers(MEMBERS, { q: 'alice' });
  assert.equal(queryMatch.length, 1);
  assert.equal(queryMatch[0]?.uid, 'u_member_1');

  const byLogins = filterAndSortMembers(MEMBERS, { sort: 'most_logins' });
  assert.deepEqual(
    byLogins.map((m) => m.uid),
    ['u_admin', 'u_member_1', 'u_member_2']
  );
});

test('computeProjectAdminStats separates live registered projects from curated seeds and summarizes queues', () => {
  const base: CatalogProject = {
    id: 'p1',
    slug: 'p-1',
    name: 'Live App',
    tagline: 'Live tagline',
    taglineKo: '라이브 태그라인',
    description: 'Detailed live description for project one.',
    descriptionKo: '상세 설명입니다.',
    contentType: 'web_app',
    categories: ['Web Tool'],
    techStack: ['React'],
    developmentPlatform: 'cursor',
    hostingProvider: 'vercel',
    backendTech: 'firebase',
    country: 'KR',
    language: 'ko',
    license: 'MIT',
    pricingModel: 'free',
    verificationStatus: 'verified',
    provenanceSource: 'maker_submitted',
    liveDemoUrl: 'https://demo.example.com',
    websiteUrl: '',
    githubRepo: 'org/live',
    githubUrl: 'https://github.com/org/live',
    thumbnailUrl: '',
    makerName: 'Alice',
    makerHandle: '@alice',
    ownerUid: 'u_member_1',
    githubStars: 50,
    githubForks: 4,
    likesCount: 12,
    bookmarksCount: 8,
    lastSyncedAt: '',
    createdAtIso: '2026-11-29T00:00:00.000Z',
    updatedAtIso: '2026-11-30T00:00:00.000Z',
    isCuratedSeed: false,
  };

  const seed: CatalogProject = { ...base, id: 'seed_1', slug: 'seed-1', isCuratedSeed: true, likesCount: 99 };
  const reports: ProjectReportRecord[] = [
    { id: 'r1', projectId: 'p1', projectSlug: 'p-1', reporterUid: 'u1', reason: 'broken_link', details: 'broken', status: 'open', createdAtIso: '2026-11-30T00:00:00Z' },
  ];
  const claims: OwnershipClaimRecord[] = [
    { id: 'c1', projectId: 'p1', projectSlug: 'p-1', claimantUid: 'u1', verificationMethod: 'github_repo', proofNote: 'proof', status: 'pending', createdAtIso: '2026-11-30T00:00:00Z' },
  ];

  const stats = computeProjectAdminStats([base, seed], reports, claims, NOW_MS, 7);
  assert.equal(stats.totalCatalogProjects, 2);
  assert.equal(stats.registeredProjectsCount, 1);
  assert.equal(stats.curatedSeedsCount, 1);
  assert.equal(stats.totalLikes, 12);
  assert.equal(stats.totalBookmarks, 8);
  assert.equal(stats.openReportsCount, 1);
  assert.equal(stats.pendingClaimsCount, 1);
  assert.equal(stats.monthlySubmissions.length, 7);
});

test('mergeVisitorSessions and aggregateVisitorStats compute daily, page, device, and language metrics', () => {
  const s1: VisitorSessionRecord = {
    sessionId: 'vs_1',
    dateKey: '2026-11-30',
    uid: 'u_member_1',
    isAuthenticated: true,
    deviceType: 'desktop',
    language: 'ko',
    lastPage: 'projects',
    visitedPages: ['home', 'projects'],
    pageViews: 4,
    referrerHost: 'google.com',
    createdAtIso: '2026-11-30T08:00:00.000Z',
    updatedAtIso: '2026-11-30T09:00:00.000Z',
  };
  const s2: VisitorSessionRecord = {
    sessionId: 'vs_2',
    dateKey: '2026-11-29',
    uid: '',
    isAuthenticated: false,
    deviceType: 'mobile',
    language: 'en',
    lastPage: 'discover',
    visitedPages: ['discover'],
    pageViews: 2,
    referrerHost: '',
    createdAtIso: '2026-11-29T11:00:00.000Z',
    updatedAtIso: '2026-11-29T11:10:00.000Z',
  };

  const merged = mergeVisitorSessions([s1], [{ ...s1, pageViews: 6, visitedPages: ['home', 'projects', 'discover'] }, s2]);
  assert.equal(merged.length, 2);

  const agg = aggregateVisitorStats(merged, 7, NOW_MS);
  assert.equal(agg.todayUniqueVisitors, 1);
  assert.equal(agg.todayPageViews, 6);
  assert.equal(agg.last7dUniqueVisitors, 2);
  assert.equal(agg.totalPageViews, 8);
  assert.equal(agg.avgViewsPerSession, 4);
  assert.equal(agg.authenticatedSessionsCount, 1);
  assert.equal(agg.guestSessionsCount, 1);
  assert.equal(agg.dailySeries.length, 7);
  assert.equal(agg.byDevice[0]?.count, 1);
  assert.equal(agg.byLanguage.length, 2);
});
