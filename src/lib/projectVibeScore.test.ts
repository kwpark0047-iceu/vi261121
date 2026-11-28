import test from 'node:test';
import assert from 'node:assert/strict';
import type { CatalogProject, ProjectActivityRecord } from '../types/vibeatlas';
import {
  calculateProjectVibeScore,
  classifyVibeScoreGrade,
} from './projectVibeScore';

function makeProject(overrides: Partial<CatalogProject> = {}): CatalogProject {
  return {
    id: 'proj-1',
    slug: 'proj-1',
    name: 'Test Project',
    tagline: 'Short tagline',
    taglineKo: '테스트 소개',
    description: 'Description text',
    descriptionKo: '설명 텍스트',
    contentType: 'ai_tool',
    categories: ['AI Agent'],
    techStack: ['TypeScript'],
    developmentPlatform: 'cursor',
    hostingProvider: 'vercel',
    backendTech: 'nodejs',
    country: 'KR',
    language: 'bilingual',
    license: 'MIT',
    pricingModel: 'open_source',
    verificationStatus: 'verified',
    provenanceSource: 'maker_submitted',
    liveDemoUrl: '',
    websiteUrl: '',
    githubRepo: '',
    githubUrl: '',
    thumbnailUrl: '',
    makerName: 'Maker',
    makerHandle: '@maker',
    ownerUid: 'u-1',
    githubStars: 0,
    githubForks: 0,
    likesCount: 40,
    bookmarksCount: 80,
    lastSyncedAt: '',
    createdAtIso: '2026-10-01T00:00:00.000Z',
    updatedAtIso: '2026-11-26T00:00:00.000Z',
    isCuratedSeed: true,
    historicalSignals: [
      { date: '2026-11-15', githubStarsDelta: 0, internalLikes: 12, internalBookmarks: 24 },
      { date: '2026-11-20', githubStarsDelta: 0, internalLikes: 24, internalBookmarks: 52 },
      { date: '2026-11-25', githubStarsDelta: 0, internalLikes: 40, internalBookmarks: 80 },
    ],
    ...overrides,
  };
}

function makeActivity(
  id: string,
  type: ProjectActivityRecord['type'],
  createdAtIso: string,
  source: ProjectActivityRecord['source'] = 'firestore'
): ProjectActivityRecord {
  return {
    id,
    projectId: 'proj-1',
    projectSlug: 'proj-1',
    actorUid: `actor-${id}`,
    actorName: 'Member',
    actorHandle: '',
    type,
    reportReason: '',
    createdAtIso,
    source,
  };
}

const NOW_MS = Date.parse('2026-11-28T12:00:00.000Z');

test('classifyVibeScoreGrade maps score thresholds accurately', () => {
  assert.equal(classifyVibeScoreGrade(0), 'emerging');
  assert.equal(classifyVibeScoreGrade(29), 'emerging');
  assert.equal(classifyVibeScoreGrade(30), 'steady');
  assert.equal(classifyVibeScoreGrade(54), 'steady');
  assert.equal(classifyVibeScoreGrade(55), 'vibrant');
  assert.equal(classifyVibeScoreGrade(79), 'vibrant');
  assert.equal(classifyVibeScoreGrade(80), 'electric');
  assert.equal(classifyVibeScoreGrade(100), 'electric');
});

test('high likes, bookmarks, and frequent recent activity achieve Electric score', () => {
  const project = makeProject({
    likesCount: 55,
    bookmarksCount: 95,
    updatedAtIso: '2026-11-27T10:00:00.000Z',
  });
  const activities = [
    makeActivity('1', 'like', '2026-11-28T09:00:00.000Z'),
    makeActivity('2', 'bookmark', '2026-11-28T06:00:00.000Z'),
    makeActivity('3', 'like', '2026-11-27T14:00:00.000Z'),
    makeActivity('4', 'bookmark', '2026-11-26T14:00:00.000Z'),
    makeActivity('5', 'like', '2026-11-24T12:00:00.000Z'),
    makeActivity('6', 'like', '2026-11-23T12:00:00.000Z'),
  ];

  const result = calculateProjectVibeScore({
    project,
    allProjects: [project],
    activities,
    nowMs: NOW_MS,
  });

  assert.ok(result.score >= 85, `Expected Electric score >= 85, got ${result.score}`);
  assert.equal(result.grade, 'electric');
  assert.equal(result.components.likes.score, 35);
  assert.equal(result.components.bookmarks.score, 35);
  assert.ok(result.components.activityFrequency.score >= 18);
  assert.equal(result.recentEventCount, 6);
});

test('zero likes, zero bookmarks, and stale inactivity result in score 0 (emerging)', () => {
  const inactive = makeProject({
    likesCount: 0,
    bookmarksCount: 0,
    createdAtIso: '2025-05-01T00:00:00.000Z',
    updatedAtIso: '2025-05-01T00:00:00.000Z',
    lastSyncedAt: '',
    historicalSignals: [],
  });

  const result = calculateProjectVibeScore({
    project: inactive,
    allProjects: [inactive],
    activities: [],
    nowMs: NOW_MS,
  });

  assert.equal(result.score, 0);
  assert.equal(result.grade, 'emerging');
  assert.equal(result.components.likes.score, 0);
  assert.equal(result.components.bookmarks.score, 0);
  assert.equal(result.components.activityFrequency.score, 0);
});

test('frequent recent activity boosts score compared to old activity with identical likes/bookmarks', () => {
  const base = makeProject({
    likesCount: 20,
    bookmarksCount: 35,
    updatedAtIso: '2026-10-01T00:00:00.000Z',
    historicalSignals: [],
  });

  const oldOnly = calculateProjectVibeScore({
    project: base,
    activities: [
      makeActivity('old1', 'like', '2026-10-10T00:00:00.000Z'),
      makeActivity('old2', 'bookmark', '2026-10-11T00:00:00.000Z'),
    ],
    nowMs: NOW_MS,
  });

  const recentBurst = calculateProjectVibeScore({
    project: { ...base, updatedAtIso: '2026-11-28T00:00:00.000Z' },
    activities: [
      makeActivity('r1', 'like', '2026-11-28T08:00:00.000Z'),
      makeActivity('r2', 'bookmark', '2026-11-27T18:00:00.000Z'),
      makeActivity('r3', 'like', '2026-11-26T12:00:00.000Z'),
      makeActivity('r4', 'bookmark', '2026-11-25T12:00:00.000Z'),
    ],
    nowMs: NOW_MS,
  });

  assert.equal(oldOnly.recentEventCount, 0);
  assert.equal(recentBurst.recentEventCount, 4);
  assert.ok(
    recentBurst.components.activityFrequency.score >
      oldOnly.components.activityFrequency.score + 10
  );
  assert.ok(recentBurst.score > oldOnly.score);
});

test('live isLiked and isBookmarked states increment score cleanly without double counting local activity', () => {
  const userProject = makeProject({
    isCuratedSeed: false,
    likesCount: 10,
    bookmarksCount: 15,
    historicalSignals: [],
  });

  const base = calculateProjectVibeScore({
    project: userProject,
    nowMs: NOW_MS,
  });

  const toggled = calculateProjectVibeScore({
    project: userProject,
    isLiked: true,
    isBookmarked: true,
    nowMs: NOW_MS,
  });

  assert.equal(toggled.effectiveLikes, 11);
  assert.equal(toggled.effectiveBookmarks, 16);
  assert.ok(toggled.score > base.score);
});
