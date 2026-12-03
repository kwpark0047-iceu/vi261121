import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  CatalogProject,
  GitHubMilestonesPayload,
  ProjectMilestoneRecord,
} from '../types/vibeatlas';
import {
  buildTimelineEntries,
  cleanReleaseSummary,
  computeGapDaysBetweenEntries,
  computeTimelineCadence,
  filterTimelineEntries,
  filterTimelineEntriesByQuery,
  resolveTimelineEntryDetails,
  summarizeTimelineCounts,
} from './projectTimeline';
import { validateMilestoneLogInput } from './validation';

const SAMPLE_PROJECT: Pick<
  CatalogProject,
  | 'id'
  | 'name'
  | 'slug'
  | 'makerName'
  | 'createdAtIso'
  | 'lastSyncedAt'
  | 'githubUrl'
  | 'websiteUrl'
  | 'liveDemoUrl'
  | 'githubStars'
> = {
  id: 'proj-alpha',
  name: 'Alpha Agent',
  slug: 'alpha-agent',
  makerName: 'Minjun Park',
  createdAtIso: '2026-10-01T08:00:00.000Z',
  lastSyncedAt: '2026-11-18T12:00:00.000Z',
  githubUrl: 'https://github.com/acme/alpha-agent',
  websiteUrl: 'https://alpha.example.com',
  liveDemoUrl: '',
  githubStars: 1240,
};

const SAMPLE_GH_MILESTONES: GitHubMilestonesPayload = {
  repo: 'acme/alpha-agent',
  fetchedAt: '2026-11-20T09:00:00.000Z',
  releases: [
    {
      id: '101',
      tagName: 'v1.2.0',
      name: 'v1.2.0 — Streaming MCP Bridge',
      bodySummary: '## Highlights\nAdded [streaming tools](https://example.com) and <b>faster</b> tool routing.',
      htmlUrl: 'https://github.com/acme/alpha-agent/releases/tag/v1.2.0',
      publishedAtIso: '2026-11-19T15:00:00.000Z',
      prerelease: false,
      authorLogin: 'minjun',
    },
  ],
  commits: [
    {
      sha: 'abcdef1234567890',
      shortSha: 'abcdef1',
      messageHeadline: 'feat: support incremental token counting',
      authorLogin: 'minjun',
      authorName: 'Minjun Park',
      htmlUrl: 'https://github.com/acme/alpha-agent/commit/abcdef1234567890',
      committedAtIso: '2026-11-20T08:00:00.000Z',
    },
    {
      sha: '9999991234567890',
      shortSha: '9999991',
      messageHeadline: 'fix: prevent unsafe redirect',
      authorLogin: '',
      authorName: 'Contributor',
      htmlUrl: 'javascript:alert(1)',
      committedAtIso: '2026-11-05T10:00:00.000Z',
    },
  ],
};

const SAMPLE_CREATOR_LOGS: ProjectMilestoneRecord[] = [
  {
    id: 'ms-1',
    projectId: 'proj-alpha',
    projectSlug: 'alpha-agent',
    authorUid: 'user-1',
    authorName: 'Minjun Park',
    authorHandle: '@minjun',
    kind: 'feature',
    versionTag: 'v1.1.0',
    title: 'Launched Korea-US multi-region worker routing',
    summary: 'Reduced cold-start latency across edge regions.',
    externalUrl: 'https://alpha.example.com/changelog/v1-1',
    occurredAtIso: '2026-10-25T00:00:00.000Z',
    createdAtIso: '2026-10-25T01:00:00.000Z',
    source: 'firestore',
  },
  {
    id: 'ms-other',
    projectId: 'proj-other',
    projectSlug: 'other',
    authorUid: 'user-2',
    authorName: 'Other',
    authorHandle: '',
    kind: 'release',
    versionTag: 'v9.0',
    title: 'Should not appear on proj-alpha',
    summary: '',
    externalUrl: '',
    occurredAtIso: '2026-11-10T00:00:00.000Z',
    createdAtIso: '2026-11-10T00:00:00.000Z',
    source: 'firestore',
  },
];

test('cleanReleaseSummary strips HTML/markdown noise and preserves readable text', () => {
  const cleaned = cleanReleaseSummary(SAMPLE_GH_MILESTONES.releases[0].bodySummary);
  assert.equal(cleaned.includes('<b>'), false);
  assert.match(cleaned, /Highlights/);
  assert.match(cleaned, /streaming tools/);
});

test('buildTimelineEntries merges sources, sanitizes unsafe URLs, and excludes foreign projects', () => {
  const entries = buildTimelineEntries({
    project: SAMPLE_PROJECT,
    makerVerification: {
      isClaimedByMaker: true,
      matchedClaim: {
        id: 'clm-1',
        projectId: 'proj-alpha',
        projectSlug: 'alpha-agent',
        claimantUid: 'user-1',
        verificationMethod: 'github_repo',
        proofNote: 'Verified owner',
        status: 'approved',
        createdAtIso: '2026-10-12T09:00:00.000Z',
      },
    },
    language: 'en',
    githubMilestones: SAMPLE_GH_MILESTONES,
    creatorMilestones: SAMPLE_CREATOR_LOGS,
    sortOrder: 'newest',
  });

  // Should contain 1 release + 2 commits + 1 matching creator log + 3 catalog events = 7
  assert.equal(entries.length, 7);
  assert.equal(entries[0].id, 'gh_cmt_abcdef1234567890');
  assert.equal(entries[entries.length - 1].id, 'cat_launch_proj-alpha');

  const unsafeCommit = entries.find((e) => e.id === 'gh_cmt_9999991234567890');
  assert.equal(unsafeCommit?.externalUrl, '');
  assert.equal(entries.some((e) => e.id === 'cr_ms-other'), false);
});

test('buildTimelineEntries supports oldest-first chronological ordering', () => {
  const entries = buildTimelineEntries({
    project: SAMPLE_PROJECT,
    makerVerification: { isClaimedByMaker: false, matchedClaim: null },
    language: 'ko',
    githubMilestones: SAMPLE_GH_MILESTONES,
    creatorMilestones: SAMPLE_CREATOR_LOGS,
    sortOrder: 'oldest',
  });

  assert.equal(entries[0].id, 'cat_launch_proj-alpha');
  assert.equal(entries[entries.length - 1].id, 'gh_cmt_abcdef1234567890');
});

test('filterTimelineEntries and summarizeTimelineCounts categorize milestones accurately', () => {
  const entries = buildTimelineEntries({
    project: SAMPLE_PROJECT,
    makerVerification: { isClaimedByMaker: false, matchedClaim: null },
    language: 'en',
    githubMilestones: SAMPLE_GH_MILESTONES,
    creatorMilestones: SAMPLE_CREATOR_LOGS,
  });

  const counts = summarizeTimelineCounts(entries);
  assert.deepEqual(counts, {
    all: 6,
    releases: 1,
    commits: 2,
    creatorLogs: 1,
  });

  assert.equal(filterTimelineEntries(entries, 'releases').length, 1);
  assert.equal(filterTimelineEntries(entries, 'commits').length, 2);
  assert.equal(filterTimelineEntries(entries, 'creator_logs').length, 1);
});

test('computeGapDaysBetweenEntries surfaces week+ intervals and hides minor daily steps', () => {
  const entries = buildTimelineEntries({
    project: SAMPLE_PROJECT,
    makerVerification: { isClaimedByMaker: false, matchedClaim: null },
    language: 'en',
    githubMilestones: SAMPLE_GH_MILESTONES,
    creatorMilestones: SAMPLE_CREATOR_LOGS,
    sortOrder: 'newest',
  });

  // Entry 0 (Nov 20 commit) vs Entry 1 (Nov 19 release) -> 1 day -> returns 0
  assert.equal(computeGapDaysBetweenEntries(entries[0], entries[1]), 0);
  // Entry 3 (Nov 05 commit) vs Entry 4 (Oct 25 creator log) -> 11 days -> returns 11
  assert.equal(computeGapDaysBetweenEntries(entries[3], entries[4]), 11);
});

test('computeTimelineCadence produces valid D3 time-scale coordinates within [4, 96]', () => {
  const entries = buildTimelineEntries({
    project: SAMPLE_PROJECT,
    makerVerification: { isClaimedByMaker: false, matchedClaim: null },
    language: 'en',
    githubMilestones: SAMPLE_GH_MILESTONES,
    creatorMilestones: SAMPLE_CREATOR_LOGS,
  });

  const cadence = computeTimelineCadence(entries);
  assert.ok(cadence);
  assert.equal(cadence.startDate, '2026-10-01');
  assert.equal(cadence.endDate, '2026-11-20');
  assert.equal(cadence.spanDays, 50);
  for (const m of cadence.markers) {
    assert.ok(m.xPercent >= 4 && m.xPercent <= 96);
  }
});

test('validateMilestoneLogInput enforces bounds and blocks javascript: URLs', () => {
  const badUrl = validateMilestoneLogInput(
    {
      kind: 'release',
      versionTag: 'v1.0.0',
      title: 'Initial release',
      summary: 'Shipped MVP',
      externalUrl: 'javascript:alert(1)',
      occurredDate: '2026-11-20',
    },
    'en'
  );
  assert.equal(badUrl.success, false);

  const ok = validateMilestoneLogInput(
    {
      kind: 'release',
      versionTag: 'v1.0.0',
      title: 'Initial release',
      summary: 'Shipped MVP',
      externalUrl: 'https://github.com/acme/alpha-agent/releases/tag/v1.0.0',
      occurredDate: '2026-11-20',
    },
    'en'
  );
  assert.equal(ok.success, true);
});

test('buildTimelineEntries and resolveTimelineEntryDetails preserve optional details and notes for expandable rows', () => {
  const longReleaseBody = 'Line overview. '.repeat(25);
  const entries = buildTimelineEntries({
    project: SAMPLE_PROJECT,
    makerVerification: { isClaimedByMaker: false, matchedClaim: null },
    language: 'en',
    githubMilestones: {
      repo: 'acme/alpha-agent',
      fetchedAt: '2026-11-20T09:00:00.000Z',
      releases: [
        {
          id: '202',
          tagName: 'v1.3.0',
          name: 'v1.3.0',
          bodySummary: longReleaseBody,
          htmlUrl: 'https://github.com/acme/alpha-agent/releases/tag/v1.3.0',
          publishedAtIso: '2026-11-20T09:00:00.000Z',
          prerelease: false,
          authorLogin: 'minjun',
        },
      ],
      commits: SAMPLE_GH_MILESTONES.commits,
    },
    creatorMilestones: [
      {
        ...SAMPLE_CREATOR_LOGS[0]!,
        details: 'Edge workers now fail over automatically between ICN and NRT.',
        notes: 'Requires worker runtime >= 2.4.',
      },
    ],
  });

  const releaseEntry = entries.find((e) => e.id === 'gh_rel_202');
  assert.ok(releaseEntry);
  const relCtx = resolveTimelineEntryDetails(releaseEntry!);
  assert.equal(relCtx.hasExpandableContext, true);
  assert.ok(relCtx.notes.length > (releaseEntry?.summary.length ?? 0));

  const creatorEntry = entries.find((e) => e.id === 'cr_ms-1');
  assert.ok(creatorEntry);
  const creatorCtx = resolveTimelineEntryDetails(creatorEntry!);
  assert.equal(creatorCtx.hasExpandableContext, true);
  assert.equal(
    creatorCtx.details,
    'Edge workers now fail over automatically between ICN and NRT.'
  );
  assert.equal(creatorCtx.notes, 'Requires worker runtime >= 2.4.');

  const commitEntry = entries.find((e) => e.id === 'gh_cmt_abcdef1234567890');
  assert.ok(commitEntry);
  const commitCtx = resolveTimelineEntryDetails(commitEntry!);
  assert.equal(commitCtx.hasExpandableContext, false);
});

test('filterTimelineEntriesByQuery matches titles, version tags, and source/status keywords', () => {
  const entries = buildTimelineEntries({
    project: SAMPLE_PROJECT,
    makerVerification: {
      isClaimedByMaker: true,
      matchedClaim: {
        id: 'claim-1',
        projectId: SAMPLE_PROJECT.id,
        projectSlug: SAMPLE_PROJECT.slug,
        claimantUid: 'u1',
        verificationMethod: 'github_repo',
        proofNote: 'Verified owner',
        status: 'approved',
        createdAtIso: '2026-11-15T10:00:00.000Z',
      },
    },
    language: 'en',
    githubMilestones: SAMPLE_GH_MILESTONES,
    creatorMilestones: SAMPLE_CREATOR_LOGS,
  });

  assert.equal(filterTimelineEntriesByQuery(entries, '').length, entries.length);

  const byVersion = filterTimelineEntriesByQuery(entries, 'v1.2.0');
  assert.deepEqual(
    byVersion.map((e) => e.id),
    ['gh_rel_101']
  );

  const byVerifiedKeyword = filterTimelineEntriesByQuery(entries, 'verified');
  assert.equal(byVerifiedKeyword.some((e) => e.id === `cat_verified_${SAMPLE_PROJECT.id}`), true);

  const byCommitKeyword = filterTimelineEntriesByQuery(entries, 'commit');
  assert.equal(byCommitKeyword.every((e) => e.source === 'github_commit'), true);
  assert.equal(byCommitKeyword.length, 2);

  assert.deepEqual(filterTimelineEntriesByQuery(entries, 'no-such-match'), []);
});

