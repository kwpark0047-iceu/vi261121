import type {
  AppLanguage,
  GitHubCommitEvent,
  GitHubPullRequestEvent,
  GitHubPullRequestState,
} from '../types/vibeatlas';

export type RecentGitHubActivityFilter = 'all' | 'commits' | 'prs';

export interface RecentGitHubActivityItem {
  id: string;
  kind: 'commit' | 'pr';
  title: string;
  authorLabel: string;
  htmlUrl: string;
  timestampIso: string;
  timestampMs: number;
  shortSha?: string;
  prNumber?: number;
  prState?: GitHubPullRequestState;
  prDraft?: boolean;
}

function safeParseMs(iso: string): number {
  if (!iso || !iso.trim()) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export function mapGitHubPullRequestsToEvents(
  rawPulls: unknown[],
  slug: string
): GitHubPullRequestEvent[] {
  return rawPulls
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, 10)
    .map((item) => {
      const prNumber = Number(item.number || 0);
      const userObj = item.user as Record<string, unknown> | null | undefined;
      const mergedAtIso = typeof item.merged_at === 'string' ? item.merged_at : '';
      const createdAtIso = typeof item.created_at === 'string' ? item.created_at : '';
      const updatedAtIso =
        typeof item.updated_at === 'string' && item.updated_at
          ? item.updated_at
          : mergedAtIso || createdAtIso;

      let state: GitHubPullRequestState = 'open';
      if (mergedAtIso) {
        state = 'merged';
      } else if (String(item.state || '').toLowerCase() === 'closed') {
        state = 'closed';
      }

      return {
        id: String(item.id || prNumber || Math.random()),
        number: Number.isFinite(prNumber) ? prNumber : 0,
        title: String(item.title || 'Pull Request').trim().slice(0, 160),
        state,
        draft: Boolean(item.draft),
        authorLogin:
          userObj && typeof userObj.login === 'string' ? userObj.login.slice(0, 80) : '',
        htmlUrl:
          typeof item.html_url === 'string'
            ? item.html_url
            : `https://github.com/${slug}/pull/${prNumber}`,
        updatedAtIso,
        createdAtIso,
        mergedAtIso,
      };
    })
    .filter((pr) => pr.number > 0 && Boolean(pr.updatedAtIso || pr.createdAtIso));
}

export function mergeRecentGitHubActivityItems(
  commits: ReadonlyArray<GitHubCommitEvent>,
  pullRequests: ReadonlyArray<GitHubPullRequestEvent>,
  limit = 12
): RecentGitHubActivityItem[] {
  const merged: RecentGitHubActivityItem[] = [];

  for (const commit of commits) {
    const timestampIso = commit.committedAtIso;
    merged.push({
      id: `commit-${commit.sha}`,
      kind: 'commit',
      title: commit.messageHeadline,
      authorLabel: commit.authorLogin ? `@${commit.authorLogin}` : commit.authorName || 'Contributor',
      htmlUrl: commit.htmlUrl,
      timestampIso,
      timestampMs: safeParseMs(timestampIso),
      shortSha: commit.shortSha || commit.sha.slice(0, 7),
    });
  }

  for (const pr of pullRequests) {
    const timestampIso = pr.mergedAtIso || pr.updatedAtIso || pr.createdAtIso;
    merged.push({
      id: `pr-${pr.id}-${pr.number}`,
      kind: 'pr',
      title: pr.title,
      authorLabel: pr.authorLogin ? `@${pr.authorLogin}` : 'Contributor',
      htmlUrl: pr.htmlUrl,
      timestampIso,
      timestampMs: safeParseMs(timestampIso),
      prNumber: pr.number,
      prState: pr.state,
      prDraft: pr.draft,
    });
  }

  return merged
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .slice(0, Math.max(1, limit));
}

export function filterRecentGitHubActivityItems(
  items: ReadonlyArray<RecentGitHubActivityItem>,
  filter: RecentGitHubActivityFilter
): RecentGitHubActivityItem[] {
  if (filter === 'commits') return items.filter((item) => item.kind === 'commit');
  if (filter === 'prs') return items.filter((item) => item.kind === 'pr');
  return [...items];
}

export function summarizeRecentGitHubActivityCounts(
  items: ReadonlyArray<RecentGitHubActivityItem>
): { all: number; commits: number; prs: number } {
  let commits = 0;
  let prs = 0;
  for (const item of items) {
    if (item.kind === 'commit') commits += 1;
    else if (item.kind === 'pr') prs += 1;
  }
  return {
    all: items.length,
    commits,
    prs,
  };
}

export function isRateLimitErrorMessage(message: string | null | undefined): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes('rate limit') ||
    lower.includes('rate exceeded') ||
    lower.includes('429') ||
    lower.includes('quota')
  );
}

export function formatRateLimitResetLabel(
  resetAtIso: string | null | undefined,
  language: AppLanguage,
  nowMs: number = Date.now()
): string {
  if (!resetAtIso) return '';
  const resetMs = Date.parse(resetAtIso);
  if (!Number.isFinite(resetMs)) return '';
  const remainingSec = Math.max(0, Math.ceil((resetMs - nowMs) / 1000));
  if (remainingSec <= 5) {
    switch (language) {
      case 'ko':
        return '잠시 후 재시도 가능';
      case 'zh':
        return '稍后即可重试';
      case 'ja':
        return 'まもなく再試行可能';
      default:
        return 'Retry available momentarily';
    }
  }
  const minutes = Math.ceil(remainingSec / 60);
  if (remainingSec < 90) {
    switch (language) {
      case 'ko':
        return `약 ${remainingSec}초 후 초기화`;
      case 'zh':
        return `约 ${remainingSec} 秒后重置`;
      case 'ja':
        return `約 ${remainingSec} 秒後にリセット`;
      default:
        return `Resets in ~${remainingSec}s`;
    }
  }
  switch (language) {
    case 'ko':
      return `약 ${minutes}분 후 초기화`;
    case 'zh':
      return `约 ${minutes} 分钟后重置`;
    case 'ja':
      return `約 ${minutes} 分後にリセット`;
    default:
      return `Resets in ~${minutes}m`;
  }
}
