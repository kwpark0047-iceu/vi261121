import { parseGitHubContributorsCount } from './githubMaintenance';
import { computeDailyStarMetric } from './githubTrendingBubbles';
import { parseGitHubLanguagesMap } from './languageDistribution';
import {
  isRateLimitErrorMessage,
  mapGitHubPullRequestsToEvents,
} from './recentGithubActivity';
import {
  classifyTranslationErrorCode,
  type TranslationSpeedMode,
} from './repoDescriptionTranslator';
import type {
  AppLanguage,
  GitHubAiTrendingRepo,
  GitHubCommitEvent,
  GitHubMilestonesPayload,
  GitHubPullRequestEvent,
  GitHubRankedRepo,
  GitHubRecentActivityPayload,
  GitHubReleaseEvent,
  GitHubRepoMetadata,
  GitHubRepoPulsePayload,
  GitHubTopRepoPreset,
  GitHubWeeklyCommitBucket,
} from '../types/vibeatlas';

const CACHE_TTL_MS = 15 * 60 * 1000;
const DIRECT_GITHUB_TIMEOUT_MS = 10_000;
const STORAGE_PREFIX = 'vibeatlas:gh_api_cache:v1:';
const STORAGE_OBJECT_PREFIX = 'vibeatlas:gh_obj_cache:v1:';
const STORAGE_RATE_LIMIT_KEY = 'vibeatlas:gh_rate_limit_until:v1';
const STORAGE_HISTORY_KEY = 'vibeatlas:gh_ai_history:v1';
let inMemoryRateLimitUntilMs = 0;

export const TOP_STARRED_PRESET_QUERIES: Record<GitHubTopRepoPreset, string> = {
  all: 'stars:>50000',
  web_apps: 'topic:webapp stars:>500',
  ai_agents: 'topic:ai stars:>3000',
  typescript: 'language:TypeScript stars:>10000',
  python: 'language:Python stars:>15000',
  rust: 'language:Rust stars:>5000',
  go: 'language:Go stars:>10000',
};

export interface SafeJsonParseResult<T> {
  ok: boolean;
  status: number;
  isNonJsonHtml: boolean;
  data: T | null;
  error?: string;
}

export interface TopStarredResult {
  preset: GitHubTopRepoPreset;
  fetchedAt: string;
  staleCache: boolean;
  items: GitHubRankedRepo[];
  source: 'backend' | 'github_direct' | 'client_cache';
  rateLimited?: boolean;
  resetAtIso?: string | null;
}

export interface AiTrendingResult {
  fetchedAt: string;
  staleCache: boolean;
  items: GitHubAiTrendingRepo[];
  source: 'backend' | 'github_direct' | 'client_cache';
  rateLimited?: boolean;
  resetAtIso?: string | null;
}

export interface TranslateDescriptionsResult {
  ok: boolean;
  status: number;
  translations: Record<string, string>;
  cachedCount?: number;
  translatedCount?: number;
  errorCode?: string;
  error?: string;
}

export type GitHubApiErrorCode =
  | 'DATA_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'NETWORK_ERROR';

export class GitHubApiClientError extends Error {
  readonly status: number;
  readonly resetAtIso: string | null;
  readonly errorCode: GitHubApiErrorCode;

  constructor(
    message: string,
    status = 500,
    resetAtIso: string | null = null,
    errorCode: GitHubApiErrorCode = 'NETWORK_ERROR'
  ) {
    super(message);
    this.name = 'GitHubApiClientError';
    this.status = status;
    this.resetAtIso = resetAtIso;
    this.errorCode = errorCode;
  }
}

interface StoredCachePayload<T> {
  expiresAt: number;
  fetchedAt: string;
  items: T[];
}

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException
    ? err.name === 'AbortError'
    : Boolean(err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError');
}

export function buildBackendApiUrl(apiPath: string, baseUrlOverride?: string): string {
  const normalizedPath = apiPath.replace(/^\/+/, '');
  const metaEnv =
    typeof import.meta !== 'undefined'
      ? (import.meta as { env?: { BASE_URL?: string } }).env
      : undefined;
  const rawBase = baseUrlOverride ?? metaEnv?.BASE_URL ?? '/';
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  return `${normalizedBase}${normalizedPath}`;
}

export function looksLikeHtmlPayload(rawText: string): boolean {
  const trimmed = rawText.trimStart().toLowerCase();
  return (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<head') ||
    trimmed.startsWith('<body') ||
    trimmed.startsWith('<?xml') ||
    trimmed.startsWith('<')
  );
}

export async function readJsonResponseSafely<T>(resp: Response): Promise<SafeJsonParseResult<T>> {
  const contentType = (resp.headers.get('content-type') || '').toLowerCase();
  const rawText = await resp.text();
  const htmlContentType = contentType.includes('text/html') || contentType.includes('application/xhtml');
  const htmlBody = looksLikeHtmlPayload(rawText);

  if (htmlContentType || htmlBody) {
    return {
      ok: false,
      status: resp.status,
      isNonJsonHtml: true,
      data: null,
      error: 'Backend API endpoint is unavailable on this deployment (received HTML fallback).',
    };
  }

  if (!rawText.trim()) {
    return {
      ok: false,
      status: resp.status,
      isNonJsonHtml: false,
      data: null,
      error: `Empty API response (HTTP ${resp.status}).`,
    };
  }

  try {
    const parsed = JSON.parse(rawText) as T;
    return {
      ok: resp.ok,
      status: resp.status,
      isNonJsonHtml: false,
      data: parsed,
    };
  } catch {
    return {
      ok: false,
      status: resp.status,
      isNonJsonHtml: htmlBody,
      data: null,
      error: `Invalid JSON payload received from API (HTTP ${resp.status}).`,
    };
  }
}

function getSafeLocalStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readClientCache<T>(cacheKey: string): StoredCachePayload<T> | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${STORAGE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredCachePayload<T>>;
    if (
      typeof parsed.expiresAt === 'number' &&
      typeof parsed.fetchedAt === 'string' &&
      Array.isArray(parsed.items) &&
      parsed.items.length > 0
    ) {
      return {
        expiresAt: parsed.expiresAt,
        fetchedAt: parsed.fetchedAt,
        items: parsed.items as T[],
      };
    }
  } catch {
    // Ignore corrupt localStorage entries
  }
  return null;
}

function writeClientCache<T>(cacheKey: string, fetchedAt: string, items: T[]): void {
  const storage = getSafeLocalStorage();
  if (!storage || items.length === 0) return;
  try {
    const payload: StoredCachePayload<T> = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      fetchedAt,
      items,
    };
    storage.setItem(`${STORAGE_PREFIX}${cacheKey}`, JSON.stringify(payload));
  } catch {
    // Non-fatal if storage quota exceeded or disabled
  }
}

interface StoredObjectCachePayload<T> {
  expiresAt: number;
  fetchedAt: string;
  value: T;
}

function readClientObjectCache<T>(cacheKey: string): StoredObjectCachePayload<T> | null {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(`${STORAGE_OBJECT_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredObjectCachePayload<T>>;
    if (
      typeof parsed.expiresAt === 'number' &&
      typeof parsed.fetchedAt === 'string' &&
      parsed.value !== undefined &&
      parsed.value !== null
    ) {
      return {
        expiresAt: parsed.expiresAt,
        fetchedAt: parsed.fetchedAt,
        value: parsed.value as T,
      };
    }
  } catch {
    // Ignore corrupt cache entries
  }
  return null;
}

function writeClientObjectCache<T>(cacheKey: string, fetchedAt: string, value: T): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    const payload: StoredObjectCachePayload<T> = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      fetchedAt,
      value,
    };
    storage.setItem(`${STORAGE_OBJECT_PREFIX}${cacheKey}`, JSON.stringify(payload));
  } catch {
    // Non-fatal if storage quota exceeded or disabled
  }
}

function readClientAiHistory(): Record<string, Record<string, number>> {
  const storage = getSafeLocalStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(STORAGE_HISTORY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, Record<string, number>>;
    }
  } catch {
    // Ignore corrupt history
  }
  return {};
}

function writeClientAiHistory(history: Record<string, Record<string, number>>): void {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    const entries = Object.entries(history).slice(-120);
    storage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage errors
  }
}

export function resetGitHubClientRateLimitForTesting(): void {
  inMemoryRateLimitUntilMs = 0;
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.removeItem(STORAGE_RATE_LIMIT_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}

function getActiveRateLimitCooldown(nowMs: number = Date.now()): {
  active: boolean;
  resetAtIso: string | null;
} {
  let untilMs = inMemoryRateLimitUntilMs;
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      const raw = storage.getItem(STORAGE_RATE_LIMIT_KEY);
      if (raw) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > untilMs) {
          untilMs = parsed;
        }
      }
    } catch {
      // Ignore storage errors
    }
  }
  if (untilMs > nowMs) {
    return {
      active: true,
      resetAtIso: new Date(untilMs).toISOString(),
    };
  }
  return { active: false, resetAtIso: null };
}

function markRateLimitCooldown(resetAtIso: string | null, fallbackMinutes = 2): string {
  const nowMs = Date.now();
  const parsedResetMs = resetAtIso ? Date.parse(resetAtIso) : NaN;
  const maxCooldownMs = nowMs + 15 * 60 * 1000;
  const targetMs =
    Number.isFinite(parsedResetMs) && parsedResetMs > nowMs
      ? Math.min(parsedResetMs, maxCooldownMs)
      : nowMs + fallbackMinutes * 60 * 1000;

  if (targetMs > inMemoryRateLimitUntilMs) {
    inMemoryRateLimitUntilMs = targetMs;
  }
  const storage = getSafeLocalStorage();
  if (storage) {
    try {
      storage.setItem(STORAGE_RATE_LIMIT_KEY, String(inMemoryRateLimitUntilMs));
    } catch {
      // Ignore storage errors
    }
  }
  return new Date(inMemoryRateLimitUntilMs).toISOString();
}

function parseRateLimitResetIso(resp: Response): string | null {
  const resetHeader = resp.headers.get('x-ratelimit-reset');
  const resetEpoch = resetHeader ? Number(resetHeader) : NaN;
  return Number.isFinite(resetEpoch) && resetEpoch > 0
    ? new Date(resetEpoch * 1000).toISOString()
    : null;
}

function isRateLimitedResponse(status: number, data: unknown, resp?: Response): boolean {
  if (status === 429) return true;
  if (resp && resp.headers.get('x-ratelimit-remaining') === '0' && status === 403) {
    return true;
  }
  const msg =
    data && typeof data === 'object'
      ? String(
          (data as { message?: unknown; error?: unknown }).message ??
            (data as { error?: unknown }).error ??
            ''
        )
      : '';
  if (isRateLimitErrorMessage(msg)) return true;
  return status === 403 && !msg;
}

function createLinkedAbortSignal(externalSignal?: AbortSignal, timeoutMs = DIRECT_GITHUB_TIMEOUT_MS): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();

  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

export function mapGitHubSearchItemToRankedRepo(entry: unknown, idx: number): GitHubRankedRepo {
  const repo = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
  const ownerObj = repo.owner as Record<string, unknown> | null | undefined;
  const licenseObj = repo.license as Record<string, unknown> | null | undefined;
  const fullName = String(repo.full_name || '');

  return {
    rank: idx + 1,
    id: Number(repo.id || idx + 1),
    fullName,
    name: String(repo.name || fullName),
    ownerLogin:
      ownerObj && typeof ownerObj.login === 'string'
        ? ownerObj.login
        : fullName.split('/')[0] || '',
    ownerAvatarUrl:
      ownerObj && typeof ownerObj.avatar_url === 'string' ? ownerObj.avatar_url : '',
    description: typeof repo.description === 'string' ? repo.description : '',
    htmlUrl:
      typeof repo.html_url === 'string' ? repo.html_url : `https://github.com/${fullName}`,
    homepage: typeof repo.homepage === 'string' ? repo.homepage : '',
    stars: Number(repo.stargazers_count || 0),
    forks: Number(repo.forks_count || 0),
    openIssues: Number(repo.open_issues_count || 0),
    language: typeof repo.language === 'string' ? repo.language : '',
    license:
      licenseObj && typeof licenseObj.spdx_id === 'string' && licenseObj.spdx_id !== 'NOASSERTION'
        ? licenseObj.spdx_id
        : 'Unknown',
    topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 6).map(String) : [],
    pushedAt: typeof repo.pushed_at === 'string' ? repo.pushed_at : '',
  };
}

export function mapGitHubRepoToMetadata(raw: Record<string, unknown>, slug: string): GitHubRepoMetadata {
  const [owner, repo] = slug.split('/');
  const licenseObj = raw.license as Record<string, unknown> | null | undefined;
  const ownerObj = raw.owner as Record<string, unknown> | null | undefined;

  return {
    fullName: String(raw.full_name || slug),
    name: String(raw.name || repo || slug),
    description: String(raw.description || ''),
    homepage: typeof raw.homepage === 'string' ? raw.homepage : '',
    htmlUrl: String(raw.html_url || `https://github.com/${slug}`),
    stars: Number(raw.stargazers_count || 0),
    forks: Number(raw.forks_count || 0),
    openIssues: Number(raw.open_issues_count || 0),
    watchers:
      typeof raw.subscribers_count === 'number'
        ? raw.subscribers_count
        : Number(raw.watchers_count || 0),
    defaultBranch: typeof raw.default_branch === 'string' ? raw.default_branch : '',
    archived: Boolean(raw.archived),
    license:
      licenseObj && typeof licenseObj.spdx_id === 'string' && licenseObj.spdx_id !== 'NOASSERTION'
        ? licenseObj.spdx_id
        : 'Unknown',
    language: typeof raw.language === 'string' ? raw.language : '',
    topics: Array.isArray(raw.topics) ? raw.topics.slice(0, 8).map(String) : [],
    ownerLogin: ownerObj && typeof ownerObj.login === 'string' ? ownerObj.login : owner || '',
    pushedAt: typeof raw.pushed_at === 'string' ? raw.pushed_at : new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
  };
}

export function mapGitHubReleasesToEvents(rawReleases: unknown[], slug: string): GitHubReleaseEvent[] {
  return rawReleases
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .filter((item) => !item.draft)
    .slice(0, 8)
    .map((item) => {
      const authorObj = item.author as Record<string, unknown> | null | undefined;
      const tagName = String(item.tag_name || '').slice(0, 48);
      const name = String(item.name || tagName || 'Release').slice(0, 140);
      const rawBody = typeof item.body === 'string' ? item.body : '';
      return {
        id: String(item.id || tagName || name),
        tagName,
        name,
        bodySummary: rawBody.slice(0, 600),
        htmlUrl:
          typeof item.html_url === 'string'
            ? item.html_url
            : `https://github.com/${slug}/releases`,
        publishedAtIso:
          typeof item.published_at === 'string' && item.published_at
            ? item.published_at
            : typeof item.created_at === 'string'
              ? item.created_at
              : '',
        prerelease: Boolean(item.prerelease),
        authorLogin: authorObj && typeof authorObj.login === 'string' ? authorObj.login : '',
      };
    })
    .filter((rel) => Boolean(rel.publishedAtIso));
}

export function mapGitHubCommitsToEvents(
  rawCommits: unknown[],
  slug: string,
  limit = 10
): GitHubCommitEvent[] {
  return rawCommits
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, Math.max(1, limit))
    .map((item) => {
      const sha = String(item.sha || '');
      const commitObj = item.commit as Record<string, unknown> | null | undefined;
      const commitAuthorObj = commitObj?.author as Record<string, unknown> | null | undefined;
      const ghAuthorObj = item.author as Record<string, unknown> | null | undefined;
      const rawMessage = commitObj && typeof commitObj.message === 'string' ? commitObj.message : '';
      const firstLine = rawMessage.split('\n')[0]?.trim() || 'Repository commit';
      const dateIso = commitAuthorObj && typeof commitAuthorObj.date === 'string' ? commitAuthorObj.date : '';
      const authorName =
        commitAuthorObj && typeof commitAuthorObj.name === 'string' ? commitAuthorObj.name : 'Contributor';
      return {
        sha,
        shortSha: sha.slice(0, 7),
        messageHeadline: firstLine.slice(0, 160),
        authorLogin: ghAuthorObj && typeof ghAuthorObj.login === 'string' ? ghAuthorObj.login : '',
        authorName: authorName.slice(0, 80),
        htmlUrl:
          typeof item.html_url === 'string'
            ? item.html_url
            : `https://github.com/${slug}/commit/${sha}`,
        committedAtIso: dateIso,
      };
    })
    .filter((c) => Boolean(c.sha && c.committedAtIso));
}

export function mapGitHubCommitActivityToBuckets(rawWeeks: unknown): GitHubWeeklyCommitBucket[] {
  if (!Array.isArray(rawWeeks)) return [];
  const buckets: GitHubWeeklyCommitBucket[] = [];

  for (const item of rawWeeks) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const weekStartSec = Number(rec.week);
    if (!Number.isFinite(weekStartSec) || weekStartSec <= 0) continue;

    const rawDays = Array.isArray(rec.days) ? rec.days : [];
    const normalizedDays: [number, number, number, number, number, number, number] = [
      0, 0, 0, 0, 0, 0, 0,
    ];
    let computedTotal = 0;
    for (let i = 0; i < 7; i += 1) {
      const val = Number(rawDays[i] ?? 0);
      const safe = Number.isFinite(val) && val > 0 ? Math.round(val) : 0;
      normalizedDays[i] = safe;
      computedTotal += safe;
    }

    const rawTotal = Number(rec.total);
    const total =
      Number.isFinite(rawTotal) && rawTotal >= 0 ? Math.round(rawTotal) : computedTotal;

    buckets.push({
      weekStartSec: Math.round(weekStartSec),
      total,
      days: normalizedDays,
    });
  }

  return buckets.sort((a, b) => a.weekStartSec - b.weekStartSec);
}

export function buildAiTrendingReposFromSearchPayloads(
  activeItems: unknown[],
  risingItems: unknown[],
  historyInput: Record<string, Record<string, number>> = {},
  nowMs: number = Date.now()
): { items: GitHubAiTrendingRepo[]; updatedHistory: Record<string, Record<string, number>> } {
  const dedupedRaw: unknown[] = [];
  const seenRepoKeys = new Set<string>();
  for (const entry of [...risingItems, ...activeItems]) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const fullName = String(rec.full_name || '').toLowerCase();
    if (!fullName || seenRepoKeys.has(fullName)) continue;
    seenRepoKeys.add(fullName);
    dedupedRaw.push(entry);
  }

  const history: Record<string, Record<string, number>> = { ...historyInput };
  const todayUtc = new Date(nowMs).toISOString().slice(0, 10);

  const items: GitHubAiTrendingRepo[] = dedupedRaw
    .slice(0, 75)
    .map((entry, idx) => {
      const repo = entry as Record<string, unknown>;
      const ownerObj = repo.owner as Record<string, unknown> | null | undefined;
      const licenseObj = repo.license as Record<string, unknown> | null | undefined;
      const fullName = String(repo.full_name || '');
      const stars = Number(repo.stargazers_count || 0);
      const createdAt = typeof repo.created_at === 'string' ? repo.created_at : '';
      const pushedAt = typeof repo.pushed_at === 'string' ? repo.pushed_at : '';

      const historyKey = fullName.toLowerCase();
      if (historyKey && stars > 0) {
        const existingSnapshots = history[historyKey] ? { ...history[historyKey] } : {};
        existingSnapshots[todayUtc] = stars;
        history[historyKey] = existingSnapshots;
      }

      const metric = computeDailyStarMetric({
        stars,
        createdAt,
        pushedAt,
        snapshots: history[historyKey],
        nowMs,
      });

      return {
        rank: idx + 1,
        id: Number(repo.id || idx + 1),
        fullName,
        name: String(repo.name || fullName),
        ownerLogin:
          ownerObj && typeof ownerObj.login === 'string'
            ? ownerObj.login
            : fullName.split('/')[0] || '',
        ownerAvatarUrl:
          ownerObj && typeof ownerObj.avatar_url === 'string' ? ownerObj.avatar_url : '',
        description: typeof repo.description === 'string' ? repo.description : '',
        htmlUrl:
          typeof repo.html_url === 'string' ? repo.html_url : `https://github.com/${fullName}`,
        homepage: typeof repo.homepage === 'string' ? repo.homepage : '',
        stars,
        forks: Number(repo.forks_count || 0),
        openIssues: Number(repo.open_issues_count || 0),
        language: typeof repo.language === 'string' ? repo.language : '',
        license:
          licenseObj && typeof licenseObj.spdx_id === 'string' && licenseObj.spdx_id !== 'NOASSERTION'
            ? licenseObj.spdx_id
            : 'Unknown',
        topics: Array.isArray(repo.topics) ? repo.topics.slice(0, 6).map(String) : [],
        createdAt,
        pushedAt,
        dailyStars: metric.dailyStars,
        dailyRateSource: metric.dailyRateSource,
      } satisfies GitHubAiTrendingRepo;
    })
    .filter((item) => Boolean(item.fullName))
    .sort((a, b) => b.dailyStars - a.dailyStars || b.stars - a.stars)
    .map((item, idx) => ({ ...item, rank: idx + 1 }));

  return { items, updatedHistory: history };
}

function shouldFallbackFromBackend(parsed: SafeJsonParseResult<unknown>): boolean {
  if (parsed.isNonJsonHtml) return true;
  if (parsed.status === 404 || parsed.status === 405 || parsed.status >= 500) {
    // If the backend intentionally responded with structured JSON 404 for a specific missing repo, don't retry
    if (
      parsed.status === 404 &&
      parsed.data &&
      typeof parsed.data === 'object' &&
      'error' in parsed.data &&
      typeof (parsed.data as { error?: unknown }).error === 'string' &&
      (parsed.data as { error: string }).error.toLowerCase().includes('repository')
    ) {
      return false;
    }
    return true;
  }
  return !parsed.data || typeof parsed.data !== 'object';
}

export async function fetchTopStarredRepos(
  preset: GitHubTopRepoPreset,
  options?: { forceRefresh?: boolean; signal?: AbortSignal; fetchImpl?: typeof fetch }
): Promise<TopStarredResult> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const forceRefresh = Boolean(options?.forceRefresh);
  const cacheKey = `top-starred:${preset}`;
  const cached = readClientCache<GitHubRankedRepo>(cacheKey);

  // 0. Fresh local cache satisfies non-forced calls without spending quota
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return {
      preset,
      fetchedAt: cached.fetchedAt,
      staleCache: false,
      items: cached.items,
      source: 'client_cache',
    };
  }

  // 1. Try backend endpoint first
  let backendRateLimited: { error: string; resetAtIso: string | null } | null = null;
  try {
    const refreshParam = forceRefresh ? '&refresh=1' : '';
    const backendUrl = buildBackendApiUrl(
      `/api/github/top-starred?preset=${encodeURIComponent(preset)}${refreshParam}`
    );
    const resp = await fetchFn(backendUrl, { signal: options?.signal });
    const parsed = await readJsonResponseSafely<{
      preset?: GitHubTopRepoPreset;
      fetchedAt?: string;
      staleCache?: boolean;
      items?: GitHubRankedRepo[];
      error?: string;
      resetAtIso?: string | null;
      rateLimited?: boolean;
    }>(resp);

    if (parsed.ok && parsed.data && Array.isArray(parsed.data.items)) {
      const fetchedAt = parsed.data.fetchedAt || new Date().toISOString();
      writeClientCache(cacheKey, fetchedAt, parsed.data.items);
      return {
        preset: parsed.data.preset ?? preset,
        fetchedAt,
        staleCache: Boolean(parsed.data.staleCache),
        items: parsed.data.items,
        source: 'backend',
        rateLimited: Boolean(parsed.data.rateLimited),
        resetAtIso: parsed.data.resetAtIso ?? null,
      };
    }

    if (!shouldFallbackFromBackend(parsed)) {
      if (isRateLimitedResponse(parsed.status, parsed.data, resp)) {
        const resetAtIso = parsed.data?.resetAtIso ?? parseRateLimitResetIso(resp);
        const markedIso = markRateLimitCooldown(resetAtIso);
        backendRateLimited = {
          error: parsed.data?.error || 'GitHub Search API rate limit reached.',
          resetAtIso: markedIso,
        };
      } else if (parsed.status >= 400) {
        throw new GitHubApiClientError(
          parsed.data?.error || parsed.error || `Request failed with status ${parsed.status}`,
          parsed.status,
          parsed.data?.resetAtIso ?? null,
          parsed.status === 404 ? 'NOT_FOUND' : 'DATA_UNAVAILABLE'
        );
      }
    }
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (err instanceof GitHubApiClientError && err.status !== 429 && err.status !== 403) {
      throw err;
    }
  }

  // 2. If active rate-limit cooldown, serve stale cache immediately or short-circuit cleanly
  const cooldown = getActiveRateLimitCooldown();
  if (cooldown.active) {
    if (cached) {
      return {
        preset,
        fetchedAt: cached.fetchedAt,
        staleCache: true,
        items: cached.items,
        source: 'client_cache',
        rateLimited: true,
        resetAtIso: cooldown.resetAtIso,
      };
    }
    throw new GitHubApiClientError(
      backendRateLimited?.error || 'GitHub Search API rate limit reached. Please try again in a minute.',
      429,
      cooldown.resetAtIso,
      'RATE_LIMITED'
    );
  }

  // 3. Direct CORS call to GitHub's public REST API
  const query = TOP_STARRED_PRESET_QUERIES[preset] ?? TOP_STARRED_PRESET_QUERIES.all;
  const directEndpoint = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100&page=1`;
  const { signal, cleanup } = createLinkedAbortSignal(options?.signal);

  try {
    const resp = await fetchFn(directEndpoint, {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    });

    const parsed = await readJsonResponseSafely<{ items?: unknown[]; message?: string }>(resp);

    if (resp.status === 403 || resp.status === 429 || isRateLimitedResponse(resp.status, parsed.data, resp)) {
      const resetAtIso = parsed.isNonJsonHtml
        ? null
        : markRateLimitCooldown(parseRateLimitResetIso(resp) ?? backendRateLimited?.resetAtIso ?? null);
      if (cached) {
        return {
          preset,
          fetchedAt: cached.fetchedAt,
          staleCache: true,
          items: cached.items,
          source: 'client_cache',
          rateLimited: true,
          resetAtIso,
        };
      }
      if (parsed.isNonJsonHtml || !parsed.data) {
        throw new GitHubApiClientError(
          'Data unavailable',
          resp.status,
          null,
          'DATA_UNAVAILABLE'
        );
      }
      throw new GitHubApiClientError(
        backendRateLimited?.error || 'GitHub Search API rate limit reached. Please try again in a minute.',
        429,
        resetAtIso,
        'RATE_LIMITED'
      );
    }

    if (!resp.ok || parsed.isNonJsonHtml || !parsed.ok || !parsed.data || !Array.isArray(parsed.data.items)) {
      if (cached) {
        return {
          preset,
          fetchedAt: cached.fetchedAt,
          staleCache: true,
          items: cached.items,
          source: 'client_cache',
        };
      }
      const status = !resp.ok ? resp.status : parsed.isNonJsonHtml ? 503 : 502;
      throw new GitHubApiClientError('Data unavailable', status, null, 'DATA_UNAVAILABLE');
    }

    const rawItems = parsed.data.items;
    const items = rawItems.slice(0, 100).map((entry, idx) => mapGitHubSearchItemToRankedRepo(entry, idx));
    const fetchedAt = new Date().toISOString();
    writeClientCache(cacheKey, fetchedAt, items);

    return {
      preset,
      fetchedAt,
      staleCache: false,
      items,
      source: 'github_direct',
    };
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (cached) {
      return {
        preset,
        fetchedAt: cached.fetchedAt,
        staleCache: true,
        items: cached.items,
        source: 'client_cache',
      };
    }
    if (err instanceof GitHubApiClientError) throw err;
    throw new GitHubApiClientError(
      backendRateLimited?.error ||
        (err instanceof Error ? err.message : 'Unable to reach GitHub Search API.'),
      502,
      backendRateLimited?.resetAtIso ?? null,
      'NETWORK_ERROR'
    );
  } finally {
    cleanup();
  }
}

export async function fetchAiTrendingRepos(options?: {
  forceRefresh?: boolean;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<AiTrendingResult> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const forceRefresh = Boolean(options?.forceRefresh);
  const cacheKey = 'ai-trending';
  const cached = readClientCache<GitHubAiTrendingRepo>(cacheKey);

  // 0. Fresh localStorage cache satisfies non-forced requests immediately
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return {
      fetchedAt: cached.fetchedAt,
      staleCache: false,
      items: cached.items,
      source: 'client_cache',
    };
  }

  // 1. Try backend endpoint first
  let backendRateLimited: { error: string; resetAtIso: string | null } | null = null;
  try {
    const backendUrl = buildBackendApiUrl(
      forceRefresh ? '/api/github/ai-trending?refresh=1' : '/api/github/ai-trending'
    );
    const resp = await fetchFn(backendUrl, { signal: options?.signal });
    const parsed = await readJsonResponseSafely<{
      fetchedAt?: string;
      staleCache?: boolean;
      items?: GitHubAiTrendingRepo[];
      error?: string;
      resetAtIso?: string | null;
      rateLimited?: boolean;
    }>(resp);

    if (parsed.ok && parsed.data && Array.isArray(parsed.data.items)) {
      const fetchedAt = parsed.data.fetchedAt || new Date().toISOString();
      writeClientCache(cacheKey, fetchedAt, parsed.data.items);
      return {
        fetchedAt,
        staleCache: Boolean(parsed.data.staleCache),
        items: parsed.data.items,
        source: 'backend',
        rateLimited: Boolean(parsed.data.rateLimited),
        resetAtIso: parsed.data.resetAtIso ?? null,
      };
    }

    if (!shouldFallbackFromBackend(parsed)) {
      if (isRateLimitedResponse(parsed.status, parsed.data, resp)) {
        const markedIso = markRateLimitCooldown(parsed.data?.resetAtIso ?? parseRateLimitResetIso(resp));
        backendRateLimited = {
          error: parsed.data?.error || 'GitHub Search API rate limit reached. Try again shortly.',
          resetAtIso: markedIso,
        };
      } else {
        throw new GitHubApiClientError(
          parsed.data?.error || parsed.error || `HTTP ${parsed.status}`,
          parsed.status,
          parsed.data?.resetAtIso ?? null
        );
      }
    }
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (err instanceof GitHubApiClientError && err.status !== 429 && err.status !== 403) {
      throw err;
    }
  }

  // 2. Check cooldown before calling GitHub directly
  const cooldown = getActiveRateLimitCooldown();
  if (cooldown.active) {
    if (cached) {
      return {
        fetchedAt: cached.fetchedAt,
        staleCache: true,
        items: cached.items,
        source: 'client_cache',
        rateLimited: true,
        resetAtIso: cooldown.resetAtIso,
      };
    }
    throw new GitHubApiClientError(
      backendRateLimited?.error || 'GitHub Search API rate limit reached. Try again shortly.',
      429,
      cooldown.resetAtIso,
      'RATE_LIMITED'
    );
  }

  // 3. Direct GitHub public search API fallback
  const sinceDate = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
  const risingSinceDate = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const activeQuery = `topic:ai pushed:>=${sinceDate} stars:>500`;
  const risingQuery = `topic:ai created:>=${risingSinceDate} stars:>250`;
  const activeEndpoint = `https://api.github.com/search/repositories?q=${encodeURIComponent(activeQuery)}&sort=stars&order=desc&per_page=60&page=1`;
  const risingEndpoint = `https://api.github.com/search/repositories?q=${encodeURIComponent(risingQuery)}&sort=stars&order=desc&per_page=30&page=1`;

  const { signal, cleanup } = createLinkedAbortSignal(options?.signal);

  try {
    const [activeResp, risingResp] = await Promise.all([
      fetchFn(activeEndpoint, { headers: { Accept: 'application/vnd.github+json' }, signal }),
      fetchFn(risingEndpoint, { headers: { Accept: 'application/vnd.github+json' }, signal }).catch(
        () => null
      ),
    ]);

    const activeParsed = await readJsonResponseSafely<{ items?: unknown[]; message?: string }>(activeResp);

    if (
      activeResp.status === 403 ||
      activeResp.status === 429 ||
      isRateLimitedResponse(activeResp.status, activeParsed.data, activeResp)
    ) {
      const resetAtIso = activeParsed.isNonJsonHtml
        ? null
        : markRateLimitCooldown(parseRateLimitResetIso(activeResp));
      if (cached) {
        return {
          fetchedAt: cached.fetchedAt,
          staleCache: true,
          items: cached.items,
          source: 'client_cache',
          rateLimited: true,
          resetAtIso,
        };
      }
      if (activeParsed.isNonJsonHtml || !activeParsed.data) {
        throw new GitHubApiClientError('Data unavailable', activeResp.status, null, 'DATA_UNAVAILABLE');
      }
      throw new GitHubApiClientError(
        'GitHub Search API rate limit reached. Try again shortly.',
        429,
        resetAtIso,
        'RATE_LIMITED'
      );
    }

    if (
      !activeResp.ok ||
      activeParsed.isNonJsonHtml ||
      !activeParsed.ok ||
      !activeParsed.data ||
      !Array.isArray(activeParsed.data.items)
    ) {
      if (cached) {
        return {
          fetchedAt: cached.fetchedAt,
          staleCache: true,
          items: cached.items,
          source: 'client_cache',
        };
      }
      const status = !activeResp.ok ? activeResp.status : activeParsed.isNonJsonHtml ? 503 : 502;
      throw new GitHubApiClientError('Data unavailable', status, null, 'DATA_UNAVAILABLE');
    }

    const activeItems = activeParsed.data.items;
    let risingItems: unknown[] = [];
    if (risingResp && risingResp.ok) {
      const risingParsed = await readJsonResponseSafely<{ items?: unknown[] }>(risingResp);
      if (risingParsed.ok && Array.isArray(risingParsed.data?.items)) {
        risingItems = risingParsed.data.items;
      }
    }

    const history = readClientAiHistory();
    const { items, updatedHistory } = buildAiTrendingReposFromSearchPayloads(
      activeItems,
      risingItems,
      history
    );

    if (items.length === 0) {
      if (cached) {
        return {
          fetchedAt: cached.fetchedAt,
          staleCache: true,
          items: cached.items,
          source: 'client_cache',
        };
      }
      throw new GitHubApiClientError('GitHub Search API returned no active AI repositories.', 502);
    }

    writeClientAiHistory(updatedHistory);
    const fetchedAt = new Date().toISOString();
    writeClientCache(cacheKey, fetchedAt, items);

    return {
      fetchedAt,
      staleCache: false,
      items,
      source: 'github_direct',
    };
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (cached) {
      return {
        fetchedAt: cached.fetchedAt,
        staleCache: true,
        items: cached.items,
        source: 'client_cache',
      };
    }
    if (err instanceof GitHubApiClientError) throw err;
    throw new GitHubApiClientError(
      err instanceof Error ? err.message : 'Failed to reach GitHub Search API.',
      502
    );
  } finally {
    cleanup();
  }
}

export async function fetchGitHubRepoMetadata(
  slug: string,
  options?: {
    forceRefresh?: boolean;
    includeContributors?: boolean;
    includeLanguages?: boolean;
    signal?: AbortSignal;
    fetchImpl?: typeof fetch;
  }
): Promise<GitHubRepoMetadata> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const forceRefresh = Boolean(options?.forceRefresh);
  const includeContributors = options?.includeContributors ?? true;
  const includeLanguages = options?.includeLanguages ?? true;
  const cacheKey = `repo:${slug.toLowerCase()}`;
  const cached = readClientObjectCache<GitHubRepoMetadata>(cacheKey);

  if (
    !forceRefresh &&
    cached &&
    cached.expiresAt > Date.now() &&
    typeof cached.value.openIssues === 'number' &&
    (!includeContributors || cached.value.contributorsCount !== undefined) &&
    (!includeLanguages || cached.value.languages !== undefined)
  ) {
    return { ...cached.value, staleCache: false };
  }

  // 1. Try backend endpoint first
  let backendRateLimited: { error: string; resetAtIso: string | null } | null = null;
  try {
    const refreshParam = forceRefresh ? '&refresh=1' : '';
    const contributorsParam = includeContributors ? '' : '&includeContributors=0';
    const languagesParam = includeLanguages ? '' : '&includeLanguages=0';
    const backendUrl = buildBackendApiUrl(
      `/api/github/repo?repo=${encodeURIComponent(slug)}${refreshParam}${contributorsParam}${languagesParam}`
    );
    const resp = await fetchFn(backendUrl, { signal: options?.signal });
    const parsed = await readJsonResponseSafely<{
      repo?: GitHubRepoMetadata;
      error?: string;
      resetAtIso?: string | null;
      staleCache?: boolean;
      rateLimited?: boolean;
    }>(resp);

    if (parsed.ok && parsed.data?.repo) {
      if (!parsed.data.staleCache) {
        writeClientObjectCache(cacheKey, parsed.data.repo.fetchedAt, parsed.data.repo);
      }
      return {
        ...parsed.data.repo,
        staleCache: Boolean(parsed.data.staleCache),
        rateLimited: Boolean(parsed.data.rateLimited),
        resetAtIso: parsed.data.resetAtIso ?? null,
      };
    }

    if (!shouldFallbackFromBackend(parsed)) {
      if (isRateLimitedResponse(parsed.status, parsed.data, resp)) {
        const markedIso = markRateLimitCooldown(parsed.data?.resetAtIso ?? parseRateLimitResetIso(resp));
        backendRateLimited = {
          error: parsed.data?.error || 'GitHub API rate limit reached. Try again later.',
          resetAtIso: markedIso,
        };
      } else {
        throw new GitHubApiClientError(
          parsed.data?.error || parsed.error || `GitHub API returned status ${parsed.status}.`,
          parsed.status,
          parsed.data?.resetAtIso ?? null,
          parsed.status === 404 ? 'NOT_FOUND' : 'DATA_UNAVAILABLE'
        );
      }
    }
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (err instanceof GitHubApiClientError && err.status !== 429 && err.status !== 403) {
      throw err;
    }
  }

  const cooldown = getActiveRateLimitCooldown();
  if (cooldown.active) {
    if (cached) {
      return {
        ...cached.value,
        staleCache: true,
        rateLimited: true,
        resetAtIso: cooldown.resetAtIso,
      };
    }
    throw new GitHubApiClientError(
      backendRateLimited?.error || 'GitHub API rate limit reached. Try again later.',
      429,
      cooldown.resetAtIso,
      'RATE_LIMITED'
    );
  }

  // 2. Fallback to direct GitHub REST API
  const [owner, repo] = slug.split('/');
  if (!owner || !repo) {
    throw new GitHubApiClientError('Invalid GitHub repository format (expected owner/repo).', 400);
  }

  const endpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const contributorsEndpoint = `${endpoint}/contributors?per_page=1`;
  const languagesEndpoint = `${endpoint}/languages`;
  const { signal, cleanup } = createLinkedAbortSignal(options?.signal, 8500);
  try {
    const [resp, contributorsResp, languagesResp] = await Promise.all([
      fetchFn(endpoint, {
        headers: { Accept: 'application/vnd.github+json' },
        signal,
      }),
      includeContributors
        ? fetchFn(contributorsEndpoint, {
            headers: { Accept: 'application/vnd.github+json' },
            signal,
          }).catch(() => null)
        : Promise.resolve(null),
      includeLanguages
        ? fetchFn(languagesEndpoint, {
            headers: { Accept: 'application/vnd.github+json' },
            signal,
          }).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (resp.status === 404) {
      throw new GitHubApiClientError(`GitHub repository "${slug}" was not found.`, 404, null, 'NOT_FOUND');
    }
    const parsed = await readJsonResponseSafely<Record<string, unknown>>(resp);
    if (resp.status === 403 || resp.status === 429 || isRateLimitedResponse(resp.status, parsed.data, resp)) {
      const markedIso = markRateLimitCooldown(parseRateLimitResetIso(resp));
      if (cached) {
        return {
          ...cached.value,
          staleCache: true,
          rateLimited: true,
          resetAtIso: markedIso,
        };
      }
      throw new GitHubApiClientError(
        'GitHub API rate limit reached. Try again later.',
        429,
        markedIso,
        'RATE_LIMITED'
      );
    }
    if (!resp.ok) {
      if (cached) {
        return { ...cached.value, staleCache: true };
      }
      throw new GitHubApiClientError(`GitHub API returned status ${resp.status}.`, resp.status);
    }
    if (!parsed.data) {
      if (cached) {
        return { ...cached.value, staleCache: true };
      }
      throw new GitHubApiClientError(parsed.error || 'Invalid repository payload from GitHub.', 502);
    }
    const mapped = mapGitHubRepoToMetadata(parsed.data, slug);
    if (includeContributors) {
      let parsedContributors: number | null = null;
      if (contributorsResp) {
        const linkHeader = contributorsResp.headers.get('link');
        let bodyJson: unknown = null;
        if (
          contributorsResp.ok &&
          contributorsResp.status !== 204 &&
          !/rel=["']last["']/i.test(linkHeader || '')
        ) {
          bodyJson = await contributorsResp.json().catch(() => null);
        }
        parsedContributors = parseGitHubContributorsCount({
          status: contributorsResp.status,
          linkHeader,
          bodyJson,
        });
      }
      mapped.contributorsCount =
        parsedContributors !== null
          ? parsedContributors
          : typeof cached?.value.contributorsCount === 'number'
            ? cached.value.contributorsCount
            : null;
    } else if (cached?.value.contributorsCount !== undefined) {
      mapped.contributorsCount = cached.value.contributorsCount;
    }

    if (includeLanguages) {
      let parsedLanguages: Record<string, number> | null = null;
      if (languagesResp && languagesResp.ok) {
        const languagesJson = await languagesResp.json().catch(() => null);
        parsedLanguages = parseGitHubLanguagesMap(languagesJson);
      }
      mapped.languages =
        parsedLanguages !== null
          ? parsedLanguages
          : cached?.value.languages && typeof cached.value.languages === 'object'
            ? cached.value.languages
            : null;
    } else if (cached?.value.languages !== undefined) {
      mapped.languages = cached.value.languages;
    }

    writeClientObjectCache(cacheKey, mapped.fetchedAt, mapped);
    return mapped;
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (cached && !(err instanceof GitHubApiClientError && err.status === 404)) {
      return { ...cached.value, staleCache: true };
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function fetchGitHubMilestones(
  slug: string,
  options?: { forceRefresh?: boolean; signal?: AbortSignal; fetchImpl?: typeof fetch }
): Promise<GitHubMilestonesPayload> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const forceRefresh = Boolean(options?.forceRefresh);
  const cacheKey = `milestones:${slug.toLowerCase()}`;
  const cached = readClientObjectCache<GitHubMilestonesPayload>(cacheKey);

  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, staleCache: false };
  }

  // 1. Try backend endpoint first
  let backendRateLimited: { error: string; resetAtIso: string | null } | null = null;
  try {
    const refreshParam = forceRefresh ? '&refresh=1' : '';
    const backendUrl = buildBackendApiUrl(
      `/api/github/milestones?repo=${encodeURIComponent(slug)}${refreshParam}`
    );
    const resp = await fetchFn(backendUrl, { signal: options?.signal });
    const parsed = await readJsonResponseSafely<GitHubMilestonesPayload & { error?: string }>(resp);

    if (parsed.ok && parsed.data && Array.isArray(parsed.data.releases) && Array.isArray(parsed.data.commits)) {
      if (!parsed.data.staleCache) {
        writeClientObjectCache(cacheKey, parsed.data.fetchedAt, parsed.data);
      }
      return parsed.data;
    }

    if (!shouldFallbackFromBackend(parsed)) {
      if (isRateLimitedResponse(parsed.status, parsed.data, resp)) {
        const markedIso = markRateLimitCooldown(parsed.data?.resetAtIso ?? parseRateLimitResetIso(resp));
        backendRateLimited = {
          error:
            parsed.data?.error ||
            'GitHub API rate limit reached while fetching repository milestones. Try again shortly.',
          resetAtIso: markedIso,
        };
      } else {
        throw new GitHubApiClientError(
          parsed.data?.error || parsed.error || `HTTP ${parsed.status}`,
          parsed.status,
          parsed.data?.resetAtIso ?? null,
          parsed.status === 404 ? 'NOT_FOUND' : 'DATA_UNAVAILABLE'
        );
      }
    }
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (err instanceof GitHubApiClientError && err.status !== 429 && err.status !== 403) {
      throw err;
    }
  }

  const cooldown = getActiveRateLimitCooldown();
  if (cooldown.active) {
    if (cached) {
      return {
        ...cached.value,
        staleCache: true,
        rateLimited: true,
        resetAtIso: cooldown.resetAtIso,
      };
    }
    throw new GitHubApiClientError(
      backendRateLimited?.error ||
        'GitHub API rate limit reached while fetching repository milestones. Try again shortly.',
      429,
      cooldown.resetAtIso,
      'RATE_LIMITED'
    );
  }

  // 2. Fallback to direct GitHub releases + commits REST API
  const [owner, repo] = slug.split('/');
  if (!owner || !repo) {
    throw new GitHubApiClientError('Invalid GitHub repository format (expected owner/repo).', 400);
  }

  const releasesEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=8`;
  const commitsEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=10`;
  const { signal, cleanup } = createLinkedAbortSignal(options?.signal, 8500);

  try {
    const [releasesResp, commitsResp] = await Promise.all([
      fetchFn(releasesEndpoint, { headers: { Accept: 'application/vnd.github+json' }, signal }),
      fetchFn(commitsEndpoint, { headers: { Accept: 'application/vnd.github+json' }, signal }),
    ]);

    if (
      releasesResp.status === 403 ||
      releasesResp.status === 429 ||
      commitsResp.status === 403 ||
      commitsResp.status === 429
    ) {
      const resetAtIso = markRateLimitCooldown(
        parseRateLimitResetIso(commitsResp) ?? parseRateLimitResetIso(releasesResp)
      );
      if (cached) {
        return {
          ...cached.value,
          staleCache: true,
          rateLimited: true,
          resetAtIso,
        };
      }
      throw new GitHubApiClientError(
        'GitHub API rate limit reached while fetching repository milestones. Try again shortly.',
        429,
        resetAtIso,
        'RATE_LIMITED'
      );
    }

    if (commitsResp.status === 404 && releasesResp.status === 404) {
      throw new GitHubApiClientError(`GitHub repository "${slug}" was not found.`, 404, null, 'NOT_FOUND');
    }

    let releases: GitHubReleaseEvent[] = [];
    if (releasesResp.ok) {
      const parsedReleases = await readJsonResponseSafely<unknown[]>(releasesResp);
      if (Array.isArray(parsedReleases.data)) {
        releases = mapGitHubReleasesToEvents(parsedReleases.data, slug);
      }
    }

    let commits: GitHubCommitEvent[] = [];
    if (commitsResp.ok) {
      const parsedCommits = await readJsonResponseSafely<unknown[]>(commitsResp);
      if (Array.isArray(parsedCommits.data)) {
        commits = mapGitHubCommitsToEvents(parsedCommits.data, slug);
      }
    }

    const payload: GitHubMilestonesPayload = {
      repo: slug,
      fetchedAt: new Date().toISOString(),
      releases,
      commits,
      staleCache: false,
    };
    writeClientObjectCache(cacheKey, payload.fetchedAt, payload);
    return payload;
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (cached && !(err instanceof GitHubApiClientError && err.status === 404)) {
      return { ...cached.value, staleCache: true };
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function fetchGitHubRecentActivity(
  slug: string,
  options?: { forceRefresh?: boolean; signal?: AbortSignal; fetchImpl?: typeof fetch }
): Promise<GitHubRecentActivityPayload> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const forceRefresh = Boolean(options?.forceRefresh);
  const cacheKey = `recent-activity:${slug.toLowerCase()}`;
  const cached = readClientObjectCache<GitHubRecentActivityPayload>(cacheKey);

  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return { ...cached.value, staleCache: false };
  }

  // 1. Try backend endpoint first
  let backendRateLimited: { error: string; resetAtIso: string | null } | null = null;
  try {
    const refreshParam = forceRefresh ? '&refresh=1' : '';
    const backendUrl = buildBackendApiUrl(
      `/api/github/recent-activity?repo=${encodeURIComponent(slug)}${refreshParam}`
    );
    const resp = await fetchFn(backendUrl, { signal: options?.signal });
    const parsed = await readJsonResponseSafely<GitHubRecentActivityPayload & { error?: string }>(
      resp
    );

    if (
      parsed.ok &&
      parsed.data &&
      Array.isArray(parsed.data.commits) &&
      Array.isArray(parsed.data.pullRequests)
    ) {
      if (!parsed.data.staleCache) {
        writeClientObjectCache(cacheKey, parsed.data.fetchedAt, parsed.data);
      }
      return parsed.data;
    }

    if (!shouldFallbackFromBackend(parsed)) {
      if (isRateLimitedResponse(parsed.status, parsed.data, resp)) {
        const markedIso = markRateLimitCooldown(parsed.data?.resetAtIso ?? parseRateLimitResetIso(resp));
        backendRateLimited = {
          error:
            parsed.data?.error ||
            'GitHub API rate limit reached while loading recent activity. Try again shortly.',
          resetAtIso: markedIso,
        };
      } else {
        throw new GitHubApiClientError(
          parsed.data?.error || parsed.error || `HTTP ${parsed.status}`,
          parsed.status,
          parsed.data?.resetAtIso ?? null,
          parsed.status === 404 ? 'NOT_FOUND' : 'DATA_UNAVAILABLE'
        );
      }
    }
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (err instanceof GitHubApiClientError && err.status !== 429 && err.status !== 403) {
      throw err;
    }
  }

  // 2. Check cooldown before calling GitHub REST API directly
  const cooldown = getActiveRateLimitCooldown();
  if (cooldown.active) {
    if (cached) {
      return {
        ...cached.value,
        staleCache: true,
        rateLimited: true,
        resetAtIso: cooldown.resetAtIso,
      };
    }
    throw new GitHubApiClientError(
      backendRateLimited?.error ||
        'GitHub API rate limit reached while loading recent activity. Try again shortly.',
      429,
      cooldown.resetAtIso,
      'RATE_LIMITED'
    );
  }

  // 3. Fallback to direct GitHub commits + pulls REST API
  const [owner, repo] = slug.split('/');
  if (!owner || !repo) {
    throw new GitHubApiClientError('Invalid GitHub repository format (expected owner/repo).', 400);
  }

  const commitsEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=8`;
  const pullsEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=all&sort=updated&direction=desc&per_page=8`;
  const { signal, cleanup } = createLinkedAbortSignal(options?.signal, 8500);

  try {
    const [commitsResp, pullsResp] = await Promise.all([
      fetchFn(commitsEndpoint, { headers: { Accept: 'application/vnd.github+json' }, signal }),
      fetchFn(pullsEndpoint, { headers: { Accept: 'application/vnd.github+json' }, signal }),
    ]);

    const commitsParsed = commitsResp.ok
      ? await readJsonResponseSafely<unknown[]>(commitsResp)
      : await readJsonResponseSafely<{ message?: string }>(commitsResp);
    const pullsParsed = pullsResp.ok
      ? await readJsonResponseSafely<unknown[]>(pullsResp)
      : await readJsonResponseSafely<{ message?: string }>(pullsResp);

    const commitsRateLimited =
      commitsResp.status === 403 ||
      commitsResp.status === 429 ||
      (!commitsResp.ok && isRateLimitedResponse(commitsResp.status, commitsParsed.data as { message?: string } | null, commitsResp));
    const pullsRateLimited =
      pullsResp.status === 403 ||
      pullsResp.status === 429 ||
      (!pullsResp.ok && isRateLimitedResponse(pullsResp.status, pullsParsed.data as { message?: string } | null, pullsResp));

    if (commitsRateLimited && pullsRateLimited) {
      const resetAtIso = markRateLimitCooldown(
        parseRateLimitResetIso(commitsResp) ?? parseRateLimitResetIso(pullsResp)
      );
      if (cached) {
        return {
          ...cached.value,
          staleCache: true,
          rateLimited: true,
          resetAtIso,
        };
      }
      throw new GitHubApiClientError(
        'GitHub API rate limit reached while loading recent activity. Try again shortly.',
        429,
        resetAtIso,
        'RATE_LIMITED'
      );
    }

    if (commitsResp.status === 404 && pullsResp.status === 404) {
      throw new GitHubApiClientError(`GitHub repository "${slug}" was not found.`, 404, null, 'NOT_FOUND');
    }

    let commits: GitHubCommitEvent[] = [];
    if (commitsResp.ok && Array.isArray(commitsParsed.data)) {
      commits = mapGitHubCommitsToEvents(commitsParsed.data, slug);
    }

    let pullRequests: GitHubPullRequestEvent[] = [];
    if (pullsResp.ok && Array.isArray(pullsParsed.data)) {
      pullRequests = mapGitHubPullRequestsToEvents(pullsParsed.data, slug);
    }

    const partialRateLimited = commitsRateLimited || pullsRateLimited;
    const resetAtIso = partialRateLimited
      ? markRateLimitCooldown(
          parseRateLimitResetIso(commitsRateLimited ? commitsResp : pullsResp)
        )
      : null;

    if (commits.length === 0 && pullRequests.length === 0 && cached) {
      return {
        ...cached.value,
        staleCache: true,
        rateLimited: partialRateLimited,
        resetAtIso,
      };
    }

    const payload: GitHubRecentActivityPayload = {
      repo: slug,
      fetchedAt: new Date().toISOString(),
      commits,
      pullRequests,
      staleCache: false,
      ...(partialRateLimited ? { rateLimited: true, resetAtIso } : {}),
    };

    if (!partialRateLimited && (commits.length > 0 || pullRequests.length > 0)) {
      writeClientObjectCache(cacheKey, payload.fetchedAt, payload);
    }
    return payload;
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (cached && !(err instanceof GitHubApiClientError && err.status === 404)) {
      return { ...cached.value, staleCache: true };
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function fetchGitHubRepoPulse(
  slug: string,
  options?: { forceRefresh?: boolean; signal?: AbortSignal; fetchImpl?: typeof fetch }
): Promise<GitHubRepoPulsePayload> {
  const fetchFn = options?.fetchImpl ?? fetch;
  const forceRefresh = Boolean(options?.forceRefresh);
  const cacheKey = `pulse:${slug.toLowerCase()}`;
  const cached = readClientObjectCache<GitHubRepoPulsePayload>(cacheKey);

  if (
    !forceRefresh &&
    cached &&
    cached.expiresAt > Date.now() &&
    !cached.value.statsPending
  ) {
    return { ...cached.value, staleCache: false };
  }

  // 1. Try backend endpoint first
  let backendRateLimited: { error: string; resetAtIso: string | null } | null = null;
  try {
    const refreshParam = forceRefresh ? '&refresh=1' : '';
    const backendUrl = buildBackendApiUrl(
      `/api/github/pulse?repo=${encodeURIComponent(slug)}${refreshParam}`
    );
    const resp = await fetchFn(backendUrl, { signal: options?.signal });
    const parsed = await readJsonResponseSafely<GitHubRepoPulsePayload & { error?: string }>(resp);

    if (
      parsed.ok &&
      parsed.data &&
      Array.isArray(parsed.data.weeklyCommitActivity) &&
      Array.isArray(parsed.data.recentCommits)
    ) {
      if (!parsed.data.staleCache && !parsed.data.statsPending) {
        writeClientObjectCache(cacheKey, parsed.data.fetchedAt, parsed.data);
      }
      return parsed.data;
    }

    if (!shouldFallbackFromBackend(parsed)) {
      if (isRateLimitedResponse(parsed.status, parsed.data, resp)) {
        const markedIso = markRateLimitCooldown(
          parsed.data?.resetAtIso ?? parseRateLimitResetIso(resp)
        );
        backendRateLimited = {
          error:
            parsed.data?.error ||
            'GitHub API rate limit reached while loading repository pulse. Try again shortly.',
          resetAtIso: markedIso,
        };
      } else {
        throw new GitHubApiClientError(
          parsed.data?.error || parsed.error || `HTTP ${parsed.status}`,
          parsed.status,
          parsed.data?.resetAtIso ?? null,
          parsed.status === 404 ? 'NOT_FOUND' : 'DATA_UNAVAILABLE'
        );
      }
    }
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (err instanceof GitHubApiClientError && err.status !== 429 && err.status !== 403) {
      throw err;
    }
  }

  // 2. Respect rate-limit cooldown
  const cooldown = getActiveRateLimitCooldown();
  if (cooldown.active) {
    if (cached) {
      return {
        ...cached.value,
        staleCache: true,
        rateLimited: true,
        resetAtIso: cooldown.resetAtIso,
      };
    }
    throw new GitHubApiClientError(
      backendRateLimited?.error ||
        'GitHub API rate limit reached while loading repository pulse. Try again shortly.',
      429,
      cooldown.resetAtIso,
      'RATE_LIMITED'
    );
  }

  // 3. Direct GitHub REST API fallback (/stats/commit_activity + /commits?per_page=30 if needed)
  const [owner, repo] = slug.split('/');
  if (!owner || !repo) {
    throw new GitHubApiClientError('Invalid GitHub repository format (expected owner/repo).', 400);
  }

  const activityEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/stats/commit_activity`;
  const commitsEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=30`;
  const { signal, cleanup } = createLinkedAbortSignal(options?.signal, 8500);

  try {
    const activityResp = await fetchFn(activityEndpoint, {
      headers: { Accept: 'application/vnd.github+json' },
      signal,
    });

    if (activityResp.status === 404) {
      throw new GitHubApiClientError(`GitHub repository "${slug}" was not found.`, 404, null, 'NOT_FOUND');
    }

    if (activityResp.status === 403 || activityResp.status === 429) {
      const resetAtIso = markRateLimitCooldown(parseRateLimitResetIso(activityResp));
      if (cached) {
        return {
          ...cached.value,
          staleCache: true,
          rateLimited: true,
          resetAtIso,
        };
      }
      throw new GitHubApiClientError(
        'GitHub API rate limit reached while loading repository pulse. Try again shortly.',
        429,
        resetAtIso,
        'RATE_LIMITED'
      );
    }

    let weeklyCommitActivity: GitHubWeeklyCommitBucket[] = [];
    let statsPending = activityResp.status === 202;

    if (activityResp.status === 200) {
      const parsedActivity = await readJsonResponseSafely<unknown>(activityResp);
      if (parsedActivity.ok && Array.isArray(parsedActivity.data)) {
        weeklyCommitActivity = mapGitHubCommitActivityToBuckets(parsedActivity.data);
      }
    }

    let recentCommits: GitHubCommitEvent[] = [];
    if (statsPending || weeklyCommitActivity.length === 0) {
      const commitsResp = await fetchFn(commitsEndpoint, {
        headers: { Accept: 'application/vnd.github+json' },
        signal,
      }).catch(() => null);

      if (commitsResp && (commitsResp.status === 403 || commitsResp.status === 429)) {
        const resetAtIso = markRateLimitCooldown(parseRateLimitResetIso(commitsResp));
        if (cached) {
          return {
            ...cached.value,
            staleCache: true,
            rateLimited: true,
            resetAtIso,
          };
        }
        throw new GitHubApiClientError(
          'GitHub API rate limit reached while loading repository pulse. Try again shortly.',
          429,
          resetAtIso,
          'RATE_LIMITED'
        );
      }

      if (commitsResp && commitsResp.ok) {
        const parsedCommits = await readJsonResponseSafely<unknown[]>(commitsResp);
        if (parsedCommits.ok && Array.isArray(parsedCommits.data)) {
          recentCommits = mapGitHubCommitsToEvents(parsedCommits.data, slug, 30);
        }
      }
    }

    const payload: GitHubRepoPulsePayload = {
      repo: slug,
      fetchedAt: new Date().toISOString(),
      pushedAt: recentCommits[0]?.committedAtIso || '',
      weeklyCommitActivity,
      recentCommits,
      statsPending,
      staleCache: false,
    };

    if (!statsPending && weeklyCommitActivity.length > 0) {
      writeClientObjectCache(cacheKey, payload.fetchedAt, payload);
    }
    return payload;
  } catch (err) {
    if (isAbortError(err)) throw err;
    if (cached && !(err instanceof GitHubApiClientError && err.status === 404)) {
      return { ...cached.value, staleCache: true };
    }
    throw err;
  } finally {
    cleanup();
  }
}

export async function translateRepoDescriptionsSafely(options: {
  targetLanguage: AppLanguage;
  items: { id: number | string; text: string }[];
  mode?: TranslationSpeedMode;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<TranslateDescriptionsResult> {
  const fetchFn = options.fetchImpl ?? fetch;
  try {
    const resp = await fetchFn(buildBackendApiUrl('/api/github/translate-descriptions'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetLanguage: options.targetLanguage,
        items: options.items,
        mode: options.mode ?? 'fast',
      }),
      signal: options.signal,
    });

    const parsed = await readJsonResponseSafely<{
      translations?: Record<string, string>;
      cachedCount?: number;
      translatedCount?: number;
      error?: string;
      errorCode?: string;
      partialError?: string;
      partialErrorCode?: string;
    }>(resp);

    if (parsed.isNonJsonHtml) {
      return {
        ok: false,
        status: resp.status,
        translations: {},
        errorCode: 'BACKEND_UNAVAILABLE',
        error: 'Translation API is not available on static deployments.',
      };
    }

    const translations = parsed.data?.translations ?? {};
    if (!resp.ok) {
      const errorMsg = parsed.data?.error || parsed.error || `Translation failed (${resp.status})`;
      const errorCode = classifyTranslationErrorCode(
        resp.status,
        errorMsg,
        parsed.data?.errorCode
      );
      return {
        ok: false,
        status: resp.status,
        translations,
        cachedCount: parsed.data?.cachedCount,
        translatedCount: parsed.data?.translatedCount,
        errorCode,
        error: errorMsg,
      };
    }

    return {
      ok: true,
      status: resp.status,
      translations,
      cachedCount: parsed.data?.cachedCount,
      translatedCount: parsed.data?.translatedCount,
      errorCode: parsed.data?.partialErrorCode,
      error: parsed.data?.partialError,
    };
  } catch (err) {
    if (isAbortError(err)) throw err;
    return {
      ok: false,
      status: 0,
      translations: {},
      errorCode: 'NETWORK_ERROR',
      error: err instanceof Error ? err.message : 'Translation request failed.',
    };
  }
}
