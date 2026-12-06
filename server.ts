import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { computeDailyStarMetric } from './src/lib/githubTrendingBubbles.ts';
import {
  chunkTranslationItems,
  classifyTranslationErrorCode,
  executeTranslationWithFallback,
  extractTranslationErrorDetails,
  isRetryableTranslationError,
  parseTranslationBatchResponse,
  type TranslationSpeedMode,
} from './src/lib/repoDescriptionTranslator.ts';
import { parseGitHubContributorsCount } from './src/lib/githubMaintenance.ts';
import { parseGitHubLanguagesMap } from './src/lib/languageDistribution.ts';
import { mapGitHubPullRequestsToEvents } from './src/lib/recentGithubActivity.ts';
import {
  decodeBase64ImagePayload,
  extensionForProjectImageMime,
  isValidUploadedProjectImageFilename,
  mimeForUploadedImageFilename,
} from './src/lib/projectImageUpload.ts';
import { parseGitHubRepoSlug } from './src/lib/validation.ts';
import type {
  ActivePage,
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
  VisitorDeviceType,
  VisitorSessionRecord,
} from './src/types/vibeatlas.ts';
import { mapGitHubCommitActivityToBuckets } from './src/lib/githubApiClient.ts';
import { FIXED_ADMIN_EMAIL } from './src/lib/adminAuth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const CACHE_TTL_MS = 15 * 60 * 1000;
const DEFAULT_GH_RATE_LIMIT_COOLDOWN_MS = 60_000;

interface CacheEntry {
  expiresAt: number;
  data: GitHubRepoMetadata;
}

interface TopStarredCacheEntry {
  expiresAt: number;
  fetchedAt: string;
  items: GitHubRankedRepo[];
}

interface MilestonesCacheEntry {
  expiresAt: number;
  data: GitHubMilestonesPayload;
}

interface RecentActivityCacheEntry {
  expiresAt: number;
  data: GitHubRecentActivityPayload;
}

interface RepoPulseCacheEntry {
  expiresAt: number;
  data: GitHubRepoPulsePayload;
}

const githubCache = new Map<string, CacheEntry>();
const githubMilestonesCache = new Map<string, MilestonesCacheEntry>();
const githubRecentActivityCache = new Map<string, RecentActivityCacheEntry>();
const githubPulseCache = new Map<string, RepoPulseCacheEntry>();
const topStarredCache = new Map<GitHubTopRepoPreset, TopStarredCacheEntry>();
const TOP_STARRED_CACHE_DIR = path.resolve(__dirname, '.cache');
const PROJECT_IMAGE_UPLOADS_DIR = path.resolve(TOP_STARRED_CACHE_DIR, 'uploads', 'projects');
const MAX_STORED_UPLOAD_IMAGES = 300;
const VISITOR_ANALYTICS_PATH = path.join(TOP_STARRED_CACHE_DIR, 'visitor-analytics.json');
const FIREBASE_CONFIG_PATH = path.resolve(__dirname, 'firebase-applet-config.json');

const VALID_ACTIVE_PAGES: ReadonlySet<ActivePage> = new Set([
  'home',
  'projects',
  'discover',
  'stars',
  'maker',
  'submit',
  'admin',
]);
const VALID_DEVICE_TYPES: ReadonlySet<VisitorDeviceType> = new Set(['desktop', 'mobile', 'tablet']);

let visitorSessionsMem: Map<string, VisitorSessionRecord> | null = null;

function readFirebaseWebApiKey(): string {
  try {
    if (!fs.existsSync(FIREBASE_CONFIG_PATH)) return '';
    const parsed = JSON.parse(fs.readFileSync(FIREBASE_CONFIG_PATH, 'utf8')) as { apiKey?: string };
    return typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
  } catch {
    return '';
  }
}

function loadVisitorSessionsMap(): Map<string, VisitorSessionRecord> {
  if (visitorSessionsMem) return visitorSessionsMem;
  const map = new Map<string, VisitorSessionRecord>();
  try {
    if (fs.existsSync(VISITOR_ANALYTICS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(VISITOR_ANALYTICS_PATH, 'utf8')) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && typeof (item as VisitorSessionRecord).sessionId === 'string') {
            const rec = item as VisitorSessionRecord;
            map.set(rec.sessionId, rec);
          }
        }
      }
    }
  } catch {
    // Start fresh if analytics disk store is unreadable
  }
  visitorSessionsMem = map;
  return map;
}

function persistVisitorSessionsMap(map: Map<string, VisitorSessionRecord>): void {
  try {
    fs.mkdirSync(TOP_STARRED_CACHE_DIR, { recursive: true });
    const sorted = Array.from(map.values())
      .sort((a, b) => (Date.parse(b.updatedAtIso) || 0) - (Date.parse(a.updatedAtIso) || 0))
      .slice(0, 5000);
    fs.writeFileSync(VISITOR_ANALYTICS_PATH, JSON.stringify(sorted), 'utf8');
  } catch {
    // Non-fatal disk persistence failure
  }
}

async function verifyAdminIdToken(idToken: string): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  const apiKey = readFirebaseWebApiKey();
  if (!apiKey) {
    return { ok: false, status: 500, error: 'Firebase API key unavailable for token verification.' };
  }
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!resp.ok) {
      return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
    }
    const payload = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const userObj = payload.users?.[0];
    if (!userObj || !userObj.emailVerified || !userObj.email) {
      return { ok: false, status: 403, error: 'Verified admin account required.' };
    }
    if (userObj.email.trim().toLowerCase() !== FIXED_ADMIN_EMAIL) {
      return { ok: false, status: 403, error: 'Forbidden: administrator privileges required.' };
    }
    return { ok: true, email: userObj.email };
  } catch {
    return { ok: false, status: 502, error: 'Failed to verify administrator token.' };
  }
}

let serverRateLimitUntilMs = 0;
let serverRateLimitResetIso: string | null = null;

function parseGitHubResetAtIso(resp: globalThis.Response): string | null {
  const resetHeader = resp.headers.get('x-ratelimit-reset');
  const resetEpoch = resetHeader ? Number(resetHeader) : NaN;
  return Number.isFinite(resetEpoch) && resetEpoch > 0
    ? new Date(resetEpoch * 1000).toISOString()
    : null;
}

function recordServerGitHubRateLimit(resp: globalThis.Response): string {
  const now = Date.now();
  const headerIso = parseGitHubResetAtIso(resp);
  const parsedMs = headerIso ? Date.parse(headerIso) : NaN;
  const boundedUntil =
    Number.isFinite(parsedMs) && parsedMs > now
      ? Math.min(parsedMs, now + CACHE_TTL_MS)
      : now + DEFAULT_GH_RATE_LIMIT_COOLDOWN_MS;
  serverRateLimitUntilMs = Math.max(serverRateLimitUntilMs, boundedUntil);
  serverRateLimitResetIso = headerIso || new Date(serverRateLimitUntilMs).toISOString();
  return serverRateLimitResetIso;
}

function getServerGitHubRateLimitState(): { active: boolean; resetAtIso: string | null } {
  if (serverRateLimitUntilMs > Date.now()) {
    return {
      active: true,
      resetAtIso: serverRateLimitResetIso || new Date(serverRateLimitUntilMs).toISOString(),
    };
  }
  return { active: false, resetAtIso: null };
}

const TOP_STARRED_PRESET_QUERIES: Record<GitHubTopRepoPreset, string> = {
  all: 'stars:>50000',
  web_apps: 'topic:webapp stars:>500',
  ai_agents: 'topic:ai stars:>3000',
  typescript: 'language:TypeScript stars:>10000',
  python: 'language:Python stars:>15000',
  rust: 'language:Rust stars:>5000',
  go: 'language:Go stars:>10000',
};

function isValidTopRepoPreset(val: string): val is GitHubTopRepoPreset {
  return Object.prototype.hasOwnProperty.call(TOP_STARRED_PRESET_QUERIES, val);
}

function getDiskCachePath(preset: GitHubTopRepoPreset): string {
  return path.join(TOP_STARRED_CACHE_DIR, `top-starred-${preset}.json`);
}

function readTopStarredCache(preset: GitHubTopRepoPreset): TopStarredCacheEntry | undefined {
  const mem = topStarredCache.get(preset);
  if (mem && mem.items.length > 0) return mem;
  try {
    const filePath = getDiskCachePath(preset);
    if (!fs.existsSync(filePath)) return undefined;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<TopStarredCacheEntry>;
    if (
      typeof parsed.expiresAt === 'number' &&
      typeof parsed.fetchedAt === 'string' &&
      Array.isArray(parsed.items) &&
      parsed.items.length > 0
    ) {
      const entry: TopStarredCacheEntry = {
        expiresAt: parsed.expiresAt,
        fetchedAt: parsed.fetchedAt,
        items: parsed.items as GitHubRankedRepo[],
      };
      topStarredCache.set(preset, entry);
      return entry;
    }
  } catch {
    // Ignore corrupt cache files and re-fetch live
  }
  return undefined;
}

function writeTopStarredCache(preset: GitHubTopRepoPreset, entry: TopStarredCacheEntry): void {
  topStarredCache.set(preset, entry);
  try {
    fs.mkdirSync(TOP_STARRED_CACHE_DIR, { recursive: true });
    fs.writeFileSync(getDiskCachePath(preset), JSON.stringify(entry), 'utf8');
  } catch {
    // Non-fatal if filesystem cache write fails
  }
}

interface AiTrendingCacheEntry {
  expiresAt: number;
  fetchedAt: string;
  items: GitHubAiTrendingRepo[];
}

const AI_TRENDING_CACHE_PATH = path.join(TOP_STARRED_CACHE_DIR, 'ai-trending.json');
const AI_TRENDING_HISTORY_PATH = path.join(TOP_STARRED_CACHE_DIR, 'ai-trending-history.json');
let aiTrendingMemCache: AiTrendingCacheEntry | undefined;

function readAiTrendingCache(): AiTrendingCacheEntry | undefined {
  if (aiTrendingMemCache && aiTrendingMemCache.items.length > 0) return aiTrendingMemCache;
  try {
    if (!fs.existsSync(AI_TRENDING_CACHE_PATH)) return undefined;
    const parsed = JSON.parse(fs.readFileSync(AI_TRENDING_CACHE_PATH, 'utf8')) as Partial<AiTrendingCacheEntry>;
    if (
      typeof parsed.expiresAt === 'number' &&
      typeof parsed.fetchedAt === 'string' &&
      Array.isArray(parsed.items) &&
      parsed.items.length > 0
    ) {
      aiTrendingMemCache = {
        expiresAt: parsed.expiresAt,
        fetchedAt: parsed.fetchedAt,
        items: parsed.items as GitHubAiTrendingRepo[],
      };
      return aiTrendingMemCache;
    }
  } catch {
    // Ignore corrupt cache file
  }
  return undefined;
}

function writeAiTrendingCache(entry: AiTrendingCacheEntry): void {
  aiTrendingMemCache = entry;
  try {
    fs.mkdirSync(TOP_STARRED_CACHE_DIR, { recursive: true });
    fs.writeFileSync(AI_TRENDING_CACHE_PATH, JSON.stringify(entry), 'utf8');
  } catch {
    // Non-fatal if cache write fails
  }
}

function readAiTrendingHistory(): Record<string, Record<string, number>> {
  try {
    if (!fs.existsSync(AI_TRENDING_HISTORY_PATH)) return {};
    const parsed = JSON.parse(fs.readFileSync(AI_TRENDING_HISTORY_PATH, 'utf8')) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, Record<string, number>>;
    }
  } catch {
    // Ignore corrupt history file
  }
  return {};
}

function writeAiTrendingHistory(history: Record<string, Record<string, number>>): void {
  try {
    fs.mkdirSync(TOP_STARRED_CACHE_DIR, { recursive: true });
    fs.writeFileSync(AI_TRENDING_HISTORY_PATH, JSON.stringify(history), 'utf8');
  } catch {
    // Non-fatal if write fails
  }
}

function deriveFallbackAiTrendingFromTopStarred(): AiTrendingCacheEntry | undefined {
  const aiCache = readTopStarredCache('ai_agents');
  if (!aiCache || aiCache.items.length === 0) return undefined;
  const history = readAiTrendingHistory();
  const nowMs = Date.now();
  const cutoffMs = nowMs - 30 * 86_400_000;

  const activeItems = aiCache.items
    .filter((repo) => {
      if (!repo.pushedAt) return true;
      const pushedMs = Date.parse(repo.pushedAt);
      return Number.isNaN(pushedMs) || pushedMs >= cutoffMs;
    })
    .slice(0, 40)
    .map((repo) => {
      const snapMap = history[repo.fullName.toLowerCase()];
      const metric = computeDailyStarMetric({
        stars: repo.stars,
        snapshots: snapMap,
        nowMs,
      });
      return {
        ...repo,
        createdAt: '',
        dailyStars: metric.dailyStars,
        dailyRateSource: metric.dailyRateSource,
      } satisfies GitHubAiTrendingRepo;
    })
    .sort((a, b) => b.dailyStars - a.dailyStars || b.stars - a.stars)
    .map((repo, idx) => ({ ...repo, rank: idx + 1 }));

  if (activeItems.length === 0) return undefined;
  return {
    expiresAt: aiCache.expiresAt,
    fetchedAt: aiCache.fetchedAt,
    items: activeItems,
  };
}

const VALID_APP_LANGUAGES: ReadonlySet<AppLanguage> = new Set(['ko', 'en', 'zh', 'ja']);
const TARGET_LANGUAGE_NAMES: Record<AppLanguage, string> = {
  ko: 'Korean (한국어)',
  en: 'English',
  zh: 'Simplified Chinese (简体中文)',
  ja: 'Japanese (日本語)',
};
const TRANSLATION_DISK_CACHE_PATH = path.join(TOP_STARRED_CACHE_DIR, 'github-desc-translations.json');
const MAX_TRANSLATION_CACHE_ENTRIES = 5000;
const TRANSLATION_MODELS_FAST = ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] as const;
const TRANSLATION_MODELS_STANDARD = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
const TRANSLATION_MODEL_COOLDOWN_MS = 60_000;
const TRANSLATION_ATTEMPT_TIMEOUT_MS = 16_000;
const TRANSLATION_FAST_ATTEMPT_TIMEOUT_MS = 10_000;
let translationDiskLoaded = false;
const translationCache = new Map<string, string>();
const modelCooldownUntil = new Map<string, number>();
let geminiClient: GoogleGenAI | null = null;

function getPrioritizedTranslationModels(mode: TranslationSpeedMode = 'fast'): string[] {
  const priorityList = mode === 'fast' ? TRANSLATION_MODELS_FAST : TRANSLATION_MODELS_STANDARD;
  const now = Date.now();
  const healthy: string[] = [];
  const cooledDown: string[] = [];
  for (const model of priorityList) {
    const until = modelCooldownUntil.get(model) ?? 0;
    if (until > now) {
      cooledDown.push(model);
    } else {
      healthy.push(model);
    }
  }
  return [...healthy, ...cooledDown];
}

function isValidAppLanguage(val: unknown): val is AppLanguage {
  return typeof val === 'string' && VALID_APP_LANGUAGES.has(val as AppLanguage);
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return geminiClient;
}

function buildTranslationCacheKey(targetLanguage: AppLanguage, sourceText: string): string {
  const digest = createHash('sha256').update(sourceText.trim()).digest('hex').slice(0, 16);
  return `${targetLanguage}:${digest}`;
}

function loadTranslationDiskCacheOnce(): void {
  if (translationDiskLoaded) return;
  translationDiskLoaded = true;
  try {
    if (!fs.existsSync(TRANSLATION_DISK_CACHE_PATH)) return;
    const raw = JSON.parse(fs.readFileSync(TRANSLATION_DISK_CACHE_PATH, 'utf8')) as Record<string, unknown>;
    if (raw && typeof raw === 'object') {
      for (const [key, val] of Object.entries(raw)) {
        if (typeof val === 'string' && val.trim()) {
          translationCache.set(key, val);
        }
      }
    }
  } catch {
    // Ignore corrupt disk translation cache
  }
}

function persistTranslationDiskCache(): void {
  try {
    fs.mkdirSync(TOP_STARRED_CACHE_DIR, { recursive: true });
    const entries = Array.from(translationCache.entries());
    const trimmed =
      entries.length > MAX_TRANSLATION_CACHE_ENTRIES
        ? entries.slice(entries.length - MAX_TRANSLATION_CACHE_ENTRIES)
        : entries;
    fs.writeFileSync(TRANSLATION_DISK_CACHE_PATH, JSON.stringify(Object.fromEntries(trimmed)), 'utf8');
  } catch {
    // Non-fatal if cache write fails
  }
}

async function fetchGitHubRepoFromApi(
  slug: string,
  forceRefresh = false,
  includeContributors = true,
  includeLanguages = true
): Promise<{
  ok: true;
  data: GitHubRepoMetadata;
} | {
  ok: false;
  status: number;
  error: string;
  resetAtIso?: string | null;
}> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug)) {
    return { ok: false, status: 400, error: 'Invalid GitHub repository format (expected owner/repo).' };
  }

  const cached = githubCache.get(slug.toLowerCase());
  if (
    !forceRefresh &&
    cached &&
    cached.expiresAt > Date.now() &&
    typeof cached.data.openIssues === 'number' &&
    (!includeContributors || cached.data.contributorsCount !== undefined) &&
    (!includeLanguages || cached.data.languages !== undefined)
  ) {
    return { ok: true, data: cached.data };
  }

  const cooldown = getServerGitHubRateLimitState();
  if (cooldown.active) {
    if (cached) {
      return {
        ok: true,
        data: {
          ...cached.data,
          staleCache: true,
          rateLimited: true,
          resetAtIso: cooldown.resetAtIso,
        },
      };
    }
    return {
      ok: false,
      status: 429,
      error: 'GitHub API rate limit reached. Try again later or configure GITHUB_TOKEN on the server.',
      resetAtIso: cooldown.resetAtIso,
    };
  }

  const [owner, repo] = slug.split('/');
  const endpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  const contributorsEndpoint = `${endpoint}/contributors?per_page=1`;
  const languagesEndpoint = `${endpoint}/languages`;

  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'VibeAtlas-Directory-Sync',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const ghToken = process.env.GITHUB_TOKEN?.trim();
  if (ghToken) {
    headers.Authorization = `Bearer ${ghToken}`;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const [resp, contributorsResp, languagesResp] = await Promise.all([
      fetch(endpoint, { headers, signal: controller.signal }),
      includeContributors
        ? fetch(contributorsEndpoint, { headers, signal: controller.signal }).catch(() => null)
        : Promise.resolve(null),
      includeLanguages
        ? fetch(languagesEndpoint, { headers, signal: controller.signal }).catch(() => null)
        : Promise.resolve(null),
    ]);
    clearTimeout(timeout);

    if (resp.status === 404) {
      return { ok: false, status: 404, error: `GitHub repository "${slug}" was not found.` };
    }
    if (resp.status === 403 || resp.status === 429) {
      const resetAtIso = recordServerGitHubRateLimit(resp);
      if (cached) {
        return {
          ok: true,
          data: {
            ...cached.data,
            staleCache: true,
            rateLimited: true,
            resetAtIso,
          },
        };
      }
      return {
        ok: false,
        status: 429,
        error: 'GitHub API rate limit reached. Try again later or configure GITHUB_TOKEN on the server.',
        resetAtIso,
      };
    }
    if (!resp.ok) {
      if (cached) {
        return { ok: true, data: { ...cached.data, staleCache: true } };
      }
      return { ok: false, status: resp.status, error: `GitHub API returned status ${resp.status}.` };
    }

    const raw = (await resp.json()) as Record<string, unknown>;
    const licenseObj = raw.license as Record<string, unknown> | null | undefined;
    const ownerObj = raw.owner as Record<string, unknown> | null | undefined;

    let contributorsCount: number | null | undefined = cached?.data.contributorsCount;
    if (includeContributors) {
      let parsedContributors: number | null = null;
      if (contributorsResp) {
        const linkHeader = contributorsResp.headers.get('link');
        let contributorsJson: unknown = null;
        if (contributorsResp.ok && contributorsResp.status !== 204 && !/rel=["']last["']/i.test(linkHeader || '')) {
          contributorsJson = await contributorsResp.json().catch(() => null);
        }
        parsedContributors = parseGitHubContributorsCount({
          status: contributorsResp.status,
          linkHeader,
          bodyJson: contributorsJson,
        });
      }
      if (parsedContributors !== null) {
        contributorsCount = parsedContributors;
      } else if (typeof cached?.data.contributorsCount === 'number') {
        contributorsCount = cached.data.contributorsCount;
      } else {
        contributorsCount = null;
      }
    }

    let languages: Record<string, number> | null | undefined = cached?.data.languages;
    if (includeLanguages) {
      let parsedLanguages: Record<string, number> | null = null;
      if (languagesResp && languagesResp.ok) {
        const languagesJson = await languagesResp.json().catch(() => null);
        parsedLanguages = parseGitHubLanguagesMap(languagesJson);
      }
      if (parsedLanguages !== null) {
        languages = parsedLanguages;
      } else if (cached?.data.languages && typeof cached.data.languages === 'object') {
        languages = cached.data.languages;
      } else {
        languages = null;
      }
    }

    const metadata: GitHubRepoMetadata = {
      fullName: String(raw.full_name || slug),
      name: String(raw.name || repo),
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
      ...(contributorsCount !== undefined ? { contributorsCount } : {}),
      defaultBranch: typeof raw.default_branch === 'string' ? raw.default_branch : '',
      archived: Boolean(raw.archived),
      license:
        licenseObj && typeof licenseObj.spdx_id === 'string' && licenseObj.spdx_id !== 'NOASSERTION'
          ? licenseObj.spdx_id
          : 'Unknown',
      language: typeof raw.language === 'string' ? raw.language : '',
      ...(languages !== undefined ? { languages } : {}),
      topics: Array.isArray(raw.topics) ? raw.topics.slice(0, 8).map(String) : [],
      ownerLogin: ownerObj && typeof ownerObj.login === 'string' ? ownerObj.login : owner,
      pushedAt: typeof raw.pushed_at === 'string' ? raw.pushed_at : new Date().toISOString(),
      fetchedAt: new Date().toISOString(),
    };

    githubCache.set(slug.toLowerCase(), {
      expiresAt: Date.now() + CACHE_TTL_MS,
      data: metadata,
    });

    return { ok: true, data: metadata };
  } catch (err) {
    if (cached) {
      return { ok: true, data: { ...cached.data, staleCache: true } };
    }
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Failed to reach GitHub API.',
    };
  }
}

function mapRawCommits(rawCommits: unknown[], slug: string, limit = 10): GitHubCommitEvent[] {
  return rawCommits
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .slice(0, Math.max(1, limit))
    .map((item) => {
      const sha = String(item.sha || '');
      const commitObj = item.commit as Record<string, unknown> | null | undefined;
      const commitAuthorObj = commitObj?.author as Record<string, unknown> | null | undefined;
      const ghAuthorObj = item.author as Record<string, unknown> | null | undefined;
      const rawMessage =
        commitObj && typeof commitObj.message === 'string' ? commitObj.message : '';
      const firstLine = rawMessage.split('\n')[0]?.trim() || 'Repository commit';
      const dateIso =
        commitAuthorObj && typeof commitAuthorObj.date === 'string' ? commitAuthorObj.date : '';
      const authorName =
        commitAuthorObj && typeof commitAuthorObj.name === 'string'
          ? commitAuthorObj.name
          : 'Contributor';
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

function pruneProjectImageUploadsIfNeeded(): void {
  try {
    if (!fs.existsSync(PROJECT_IMAGE_UPLOADS_DIR)) return;
    const entries = fs
      .readdirSync(PROJECT_IMAGE_UPLOADS_DIR)
      .filter((name) => isValidUploadedProjectImageFilename(name))
      .map((name) => {
        const resolved = path.resolve(PROJECT_IMAGE_UPLOADS_DIR, name);
        const stat = fs.statSync(resolved);
        return { resolved, mtimeMs: stat.mtimeMs };
      });
    if (entries.length <= MAX_STORED_UPLOAD_IMAGES) return;
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    const excess = entries.length - MAX_STORED_UPLOAD_IMAGES;
    for (let i = 0; i < excess; i++) {
      const target = entries[i]?.resolved;
      if (target && target.startsWith(PROJECT_IMAGE_UPLOADS_DIR + path.sep)) {
        fs.unlinkSync(target);
      }
    }
  } catch {
    // Non-fatal cache pruning error
  }
}

async function createApp() {
  const app = express();

  app.post('/api/uploads/project-image', express.json({ limit: '6mb' }), (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const declaredMime = typeof body.mimeType === 'string' ? body.mimeType.trim() : undefined;
    const rawData = typeof body.dataBase64 === 'string' ? body.dataBase64 : '';

    const decoded = decodeBase64ImagePayload(rawData, declaredMime);
    if (!decoded.ok) {
      res.status(400).json({ error: decoded.error });
      return;
    }

    const digest = createHash('sha256').update(decoded.bytes).digest('hex').slice(0, 24);
    const ext = extensionForProjectImageMime(decoded.mimeType);
    const filename = `proj-${digest}.${ext}`;

    if (!isValidUploadedProjectImageFilename(filename)) {
      res.status(400).json({ error: 'Generated filename failed validation.' });
      return;
    }

    const targetPath = path.resolve(PROJECT_IMAGE_UPLOADS_DIR, filename);
    if (!targetPath.startsWith(PROJECT_IMAGE_UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }

    try {
      fs.mkdirSync(PROJECT_IMAGE_UPLOADS_DIR, { recursive: true });
      if (!fs.existsSync(targetPath)) {
        fs.writeFileSync(targetPath, Buffer.from(decoded.bytes));
        pruneProjectImageUploadsIfNeeded();
      }
      res.json({
        url: `/uploads/projects/${filename}`,
        mimeType: decoded.mimeType,
        byteSize: decoded.bytes.byteLength,
      });
    } catch {
      res.status(500).json({ error: 'Failed to store uploaded project image.' });
    }
  });

  app.get('/uploads/projects/:filename', (req: Request, res: Response) => {
    const rawName = typeof req.params.filename === 'string' ? req.params.filename : '';
    if (!isValidUploadedProjectImageFilename(rawName)) {
      res.status(404).end();
      return;
    }
    const targetPath = path.resolve(PROJECT_IMAGE_UPLOADS_DIR, rawName);
    if (!targetPath.startsWith(PROJECT_IMAGE_UPLOADS_DIR + path.sep)) {
      res.status(403).end();
      return;
    }
    const mime = mimeForUploadedImageFilename(rawName);
    if (!mime || !fs.existsSync(targetPath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', mime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    fs.createReadStream(targetPath).pipe(res);
  });

  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      app: 'W-Vibe',
      hasGithubToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
    });
  });

  app.get('/api/github/repo', async (req: Request, res: Response) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo : '';
    const slug = parseGitHubRepoSlug(rawRepo);
    if (!slug) {
      res.status(400).json({ error: 'Provide a valid GitHub repository (owner/repo or https://github.com/owner/repo).' });
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    const includeContributors = req.query.includeContributors !== '0';
    const includeLanguages = req.query.includeLanguages !== '0';
    const result = await fetchGitHubRepoFromApi(
      slug,
      forceRefresh,
      includeContributors,
      includeLanguages
    );
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        resetAtIso: result.resetAtIso ?? null,
      });
      return;
    }
    res.json({
      repo: result.data,
      staleCache: Boolean(result.data.staleCache),
      rateLimited: Boolean(result.data.rateLimited),
      resetAtIso: result.data.resetAtIso ?? null,
    });
  });

  app.get('/api/github/milestones', async (req: Request, res: Response) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo : '';
    const slug = parseGitHubRepoSlug(rawRepo);
    if (!slug) {
      res.status(400).json({
        error: 'Provide a valid GitHub repository (owner/repo or https://github.com/owner/repo).',
      });
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    const cacheKey = slug.toLowerCase();
    const cached = githubMilestonesCache.get(cacheKey);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    const cooldown = getServerGitHubRateLimitState();
    if (cooldown.active) {
      if (cached) {
        res.json({
          ...cached.data,
          staleCache: true,
          rateLimited: true,
          resetAtIso: cooldown.resetAtIso,
        });
        return;
      }
      res.status(429).json({
        error:
          'GitHub API rate limit reached while fetching repository milestones. Try again shortly.',
        resetAtIso: cooldown.resetAtIso,
      });
      return;
    }

    const [owner, repo] = slug.split('/');
    const releasesEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/releases?per_page=8`;
    const commitsEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=10`;

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VibeAtlas-Directory-Sync',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const ghToken = process.env.GITHUB_TOKEN?.trim();
    if (ghToken) {
      headers.Authorization = `Bearer ${ghToken}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8500);

    try {
      const [releasesResp, commitsResp] = await Promise.all([
        fetch(releasesEndpoint, { headers, signal: controller.signal }),
        fetch(commitsEndpoint, { headers, signal: controller.signal }),
      ]);
      clearTimeout(timeout);

      const rateLimited =
        releasesResp.status === 403 ||
        releasesResp.status === 429 ||
        commitsResp.status === 403 ||
        commitsResp.status === 429;

      if (rateLimited) {
        const limitedResp =
          commitsResp.status === 403 || commitsResp.status === 429 ? commitsResp : releasesResp;
        const resetAtIso = recordServerGitHubRateLimit(limitedResp);
        if (cached) {
          res.json({ ...cached.data, staleCache: true, rateLimited: true, resetAtIso });
          return;
        }
        res.status(429).json({
          error:
            'GitHub API rate limit reached while fetching repository milestones. Try again shortly.',
          resetAtIso,
        });
        return;
      }

      if (commitsResp.status === 404 && releasesResp.status === 404) {
        res.status(404).json({ error: `GitHub repository "${slug}" was not found.` });
        return;
      }

      let releases: GitHubReleaseEvent[] = [];
      if (releasesResp.ok) {
        const rawReleases = (await releasesResp.json()) as unknown[];
        if (Array.isArray(rawReleases)) {
          releases = rawReleases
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
                authorLogin:
                  authorObj && typeof authorObj.login === 'string' ? authorObj.login : '',
              };
            })
            .filter((rel) => Boolean(rel.publishedAtIso));
        }
      }

      let commits: GitHubCommitEvent[] = [];
      if (commitsResp.ok) {
        const rawCommits = (await commitsResp.json()) as unknown[];
        if (Array.isArray(rawCommits)) {
          commits = mapRawCommits(rawCommits, slug);
        }
      }

      const payload: GitHubMilestonesPayload = {
        repo: slug,
        fetchedAt: new Date().toISOString(),
        releases,
        commits,
        staleCache: false,
      };

      githubMilestonesCache.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        data: payload,
      });

      res.json(payload);
    } catch (err) {
      clearTimeout(timeout);
      if (cached) {
        res.json({ ...cached.data, staleCache: true });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch GitHub repository activity.',
      });
    }
  });

  app.get('/api/github/recent-activity', async (req: Request, res: Response) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo : '';
    const slug = parseGitHubRepoSlug(rawRepo);
    if (!slug) {
      res.status(400).json({
        error: 'Provide a valid GitHub repository (owner/repo or https://github.com/owner/repo).',
      });
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    const cacheKey = slug.toLowerCase();
    const cached = githubRecentActivityCache.get(cacheKey);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    const cooldown = getServerGitHubRateLimitState();
    if (cooldown.active) {
      if (cached) {
        res.json({
          ...cached.data,
          staleCache: true,
          rateLimited: true,
          resetAtIso: cooldown.resetAtIso,
        });
        return;
      }
      res.status(429).json({
        error: 'GitHub API rate limit reached while fetching recent commits & pull requests.',
        resetAtIso: cooldown.resetAtIso,
      });
      return;
    }

    const [owner, repo] = slug.split('/');
    const cachedMilestones = githubMilestonesCache.get(cacheKey);
    const hasFreshCommitsFromMilestones = Boolean(
      !forceRefresh &&
        cachedMilestones &&
        cachedMilestones.expiresAt > Date.now() &&
        cachedMilestones.data.commits.length > 0
    );

    const commitsEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=8`;
    const pullsEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?state=all&sort=updated&direction=desc&per_page=8`;

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VibeAtlas-Directory-Sync',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const ghToken = process.env.GITHUB_TOKEN?.trim();
    if (ghToken) {
      headers.Authorization = `Bearer ${ghToken}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8500);

    try {
      const [commitsResp, pullsResp] = await Promise.all([
        hasFreshCommitsFromMilestones
          ? Promise.resolve(null)
          : fetch(commitsEndpoint, { headers, signal: controller.signal }),
        fetch(pullsEndpoint, { headers, signal: controller.signal }),
      ]);
      clearTimeout(timeout);

      const commitsRateLimited = Boolean(
        commitsResp && (commitsResp.status === 403 || commitsResp.status === 429)
      );
      const pullsRateLimited = pullsResp.status === 403 || pullsResp.status === 429;

      if ((commitsRateLimited || hasFreshCommitsFromMilestones) && pullsRateLimited) {
        const limitedResp = pullsRateLimited ? pullsResp : commitsResp!;
        const resetAtIso = recordServerGitHubRateLimit(limitedResp);
        if (cached) {
          res.json({ ...cached.data, staleCache: true, rateLimited: true, resetAtIso });
          return;
        }
        res.status(429).json({
          error: 'GitHub API rate limit reached while fetching recent commits & pull requests.',
          resetAtIso,
        });
        return;
      }

      if ((!commitsResp || commitsResp.status === 404) && pullsResp.status === 404) {
        res.status(404).json({ error: `GitHub repository "${slug}" was not found.` });
        return;
      }

      let commits: GitHubCommitEvent[] = hasFreshCommitsFromMilestones
        ? cachedMilestones!.data.commits.slice(0, 8)
        : [];
      if (commitsResp && commitsResp.ok) {
        const rawCommits = (await commitsResp.json()) as unknown[];
        if (Array.isArray(rawCommits)) {
          commits = mapRawCommits(rawCommits, slug);
        }
      }

      let pullRequests: GitHubPullRequestEvent[] = [];
      if (pullsResp.ok) {
        const rawPulls = (await pullsResp.json()) as unknown[];
        if (Array.isArray(rawPulls)) {
          pullRequests = mapGitHubPullRequestsToEvents(rawPulls, slug);
        }
      }

      const partialRateLimited = commitsRateLimited || pullsRateLimited;
      const resetAtIso = partialRateLimited
        ? recordServerGitHubRateLimit(commitsRateLimited && commitsResp ? commitsResp : pullsResp)
        : null;

      if (commits.length === 0 && pullRequests.length === 0 && cached) {
        res.json({
          ...cached.data,
          staleCache: true,
          rateLimited: partialRateLimited,
          resetAtIso,
        });
        return;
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
        githubRecentActivityCache.set(cacheKey, {
          expiresAt: Date.now() + CACHE_TTL_MS,
          data: payload,
        });
      }

      res.json(payload);
    } catch (err) {
      clearTimeout(timeout);
      if (cached) {
        res.json({ ...cached.data, staleCache: true });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch recent GitHub activity.',
      });
    }
  });

  app.get('/api/github/pulse', async (req: Request, res: Response) => {
    const rawRepo = typeof req.query.repo === 'string' ? req.query.repo : '';
    const slug = parseGitHubRepoSlug(rawRepo);
    if (!slug) {
      res.status(400).json({
        error: 'Provide a valid GitHub repository (owner/repo or https://github.com/owner/repo).',
      });
      return;
    }

    const forceRefresh = req.query.refresh === '1';
    const cacheKey = slug.toLowerCase();
    const cached = githubPulseCache.get(cacheKey);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      res.json(cached.data);
      return;
    }

    const cooldown = getServerGitHubRateLimitState();
    if (cooldown.active) {
      if (cached) {
        res.json({
          ...cached.data,
          staleCache: true,
          rateLimited: true,
          resetAtIso: cooldown.resetAtIso,
        });
        return;
      }
      res.status(429).json({
        error: 'GitHub API rate limit reached while loading repository pulse.',
        resetAtIso: cooldown.resetAtIso,
      });
      return;
    }

    const [owner, repo] = slug.split('/');
    const activityEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/stats/commit_activity`;
    const commitsEndpoint = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits?per_page=30`;

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VibeAtlas-Directory-Sync',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const ghToken = process.env.GITHUB_TOKEN?.trim();
    if (ghToken) {
      headers.Authorization = `Bearer ${ghToken}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8500);

    try {
      const activityResp = await fetch(activityEndpoint, { headers, signal: controller.signal });

      if (activityResp.status === 404) {
        clearTimeout(timeout);
        res.status(404).json({ error: `GitHub repository "${slug}" was not found.` });
        return;
      }

      if (activityResp.status === 403 || activityResp.status === 429) {
        clearTimeout(timeout);
        const resetAtIso = recordServerGitHubRateLimit(activityResp);
        if (cached) {
          res.json({ ...cached.data, staleCache: true, rateLimited: true, resetAtIso });
          return;
        }
        res.status(429).json({
          error: 'GitHub API rate limit reached while loading repository pulse.',
          resetAtIso,
        });
        return;
      }

      let weeklyCommitActivity: GitHubWeeklyCommitBucket[] = [];
      const statsPending = activityResp.status === 202;

      if (activityResp.status === 200) {
        const rawActivity = await activityResp.json().catch(() => null);
        weeklyCommitActivity = mapGitHubCommitActivityToBuckets(rawActivity);
      }

      const cachedRecent = githubRecentActivityCache.get(cacheKey);
      let recentCommits: GitHubCommitEvent[] =
        cachedRecent && cachedRecent.expiresAt > Date.now()
          ? cachedRecent.data.commits
          : [];

      if ((statsPending || weeklyCommitActivity.length === 0) && recentCommits.length === 0) {
        const commitsResp = await fetch(commitsEndpoint, {
          headers,
          signal: controller.signal,
        }).catch(() => null);

        if (commitsResp && (commitsResp.status === 403 || commitsResp.status === 429)) {
          clearTimeout(timeout);
          const resetAtIso = recordServerGitHubRateLimit(commitsResp);
          if (cached) {
            res.json({ ...cached.data, staleCache: true, rateLimited: true, resetAtIso });
            return;
          }
          res.status(429).json({
            error: 'GitHub API rate limit reached while loading repository pulse.',
            resetAtIso,
          });
          return;
        }

        if (commitsResp && commitsResp.ok) {
          const rawCommits = (await commitsResp.json().catch(() => null)) as unknown;
          if (Array.isArray(rawCommits)) {
            recentCommits = mapRawCommits(rawCommits, slug, 30);
          }
        }
      }

      clearTimeout(timeout);

      const cachedRepo = githubCache.get(cacheKey);
      const pushedAt =
        cachedRepo?.data.pushedAt || recentCommits[0]?.committedAtIso || '';

      const payload: GitHubRepoPulsePayload = {
        repo: slug,
        fetchedAt: new Date().toISOString(),
        pushedAt,
        weeklyCommitActivity,
        recentCommits,
        statsPending,
        staleCache: false,
      };

      githubPulseCache.set(cacheKey, {
        expiresAt: Date.now() + (statsPending ? 45_000 : CACHE_TTL_MS),
        data: payload,
      });

      res.json(payload);
    } catch (err) {
      clearTimeout(timeout);
      if (cached) {
        res.json({ ...cached.data, staleCache: true });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch GitHub repository pulse.',
      });
    }
  });

  app.post('/api/github/sync-batch', async (req: Request, res: Response) => {
    const rawRepos: unknown[] = Array.isArray(req.body?.repos) ? (req.body.repos as unknown[]) : [];
    const slugs: string[] = rawRepos
      .slice(0, 12)
      .map((item: unknown) => (typeof item === 'string' ? parseGitHubRepoSlug(item) : null))
      .filter((item): item is string => Boolean(item));

    if (slugs.length === 0) {
      res.status(400).json({ error: 'Provide at least one valid owner/repo slug.' });
      return;
    }

    const results: Record<string, GitHubRepoMetadata> = {};
    const errors: Record<string, string> = {};

    await Promise.all(
      slugs.map(async (slug: string) => {
        const result = await fetchGitHubRepoFromApi(slug, false, false, false);
        if (result.ok) {
          results[slug] = result.data;
        } else {
          errors[slug] = result.error;
        }
      })
    );

    res.json({ results, errors });
  });

  app.get('/api/github/top-starred', async (req: Request, res: Response) => {
    const rawPreset = typeof req.query.preset === 'string' ? req.query.preset.trim() : 'all';
    const preset: GitHubTopRepoPreset = isValidTopRepoPreset(rawPreset) ? rawPreset : 'all';
    const forceRefresh = req.query.refresh === '1';

    const cached = readTopStarredCache(preset);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      res.json({
        preset,
        fetchedAt: cached.fetchedAt,
        staleCache: false,
        items: cached.items,
      });
      return;
    }

    const cooldown = getServerGitHubRateLimitState();
    if (cooldown.active) {
      if (cached && cached.items.length > 0) {
        res.json({
          preset,
          fetchedAt: cached.fetchedAt,
          staleCache: true,
          rateLimited: true,
          resetAtIso: cooldown.resetAtIso,
          items: cached.items,
        });
        return;
      }
      res.status(429).json({
        error:
          'GitHub Search API rate limit reached. Try again shortly or configure GITHUB_TOKEN on the server.',
        resetAtIso: cooldown.resetAtIso,
      });
      return;
    }

    const query = TOP_STARRED_PRESET_QUERIES[preset];
    const endpoint = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=100&page=1`;

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VibeAtlas-Directory-Sync',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const ghToken = process.env.GITHUB_TOKEN?.trim();
    if (ghToken) {
      headers.Authorization = `Bearer ${ghToken}`;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const resp = await fetch(endpoint, { headers, signal: controller.signal });
      clearTimeout(timeout);

      if (resp.status === 403 || resp.status === 429) {
        const resetAtIso = recordServerGitHubRateLimit(resp);
        if (cached && cached.items.length > 0) {
          res.json({
            preset,
            fetchedAt: cached.fetchedAt,
            staleCache: true,
            rateLimited: true,
            resetAtIso,
            items: cached.items,
          });
          return;
        }
        res.status(429).json({
          error:
            'GitHub Search API rate limit reached. Try again shortly or configure GITHUB_TOKEN on the server.',
          resetAtIso,
        });
        return;
      }

      if (!resp.ok) {
        if (cached && cached.items.length > 0) {
          res.json({
            preset,
            fetchedAt: cached.fetchedAt,
            staleCache: true,
            items: cached.items,
          });
          return;
        }
        res.status(resp.status).json({
          error: `GitHub Search API returned status ${resp.status}.`,
        });
        return;
      }

      const raw = (await resp.json()) as { items?: unknown[] };
      const rawItems = Array.isArray(raw.items) ? raw.items : [];
      const items: GitHubRankedRepo[] = rawItems.slice(0, 100).map((entry, idx) => {
        const repo = entry as Record<string, unknown>;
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
            typeof repo.html_url === 'string'
              ? repo.html_url
              : `https://github.com/${fullName}`,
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
      });

      const fetchedAt = new Date().toISOString();
      writeTopStarredCache(preset, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        fetchedAt,
        items,
      });

      res.json({
        preset,
        fetchedAt,
        staleCache: false,
        items,
      });
    } catch (err) {
      if (cached && cached.items.length > 0) {
        res.json({
          preset,
          fetchedAt: cached.fetchedAt,
          staleCache: true,
          items: cached.items,
        });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to reach GitHub Search API.',
      });
    }
  });

  app.get('/api/github/ai-trending', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    const cached = readAiTrendingCache();

    if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
      res.json({
        fetchedAt: cached.fetchedAt,
        staleCache: false,
        items: cached.items,
      });
      return;
    }

    const sinceDate = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10);
    const risingSinceDate = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
    const activeQuery = `topic:ai pushed:>=${sinceDate} stars:>500`;
    const risingQuery = `topic:ai created:>=${risingSinceDate} stars:>250`;
    const activeEndpoint = `https://api.github.com/search/repositories?q=${encodeURIComponent(activeQuery)}&sort=stars&order=desc&per_page=60&page=1`;
    const risingEndpoint = `https://api.github.com/search/repositories?q=${encodeURIComponent(risingQuery)}&sort=stars&order=desc&per_page=30&page=1`;

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'VibeAtlas-Directory-Sync',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    const ghToken = process.env.GITHUB_TOKEN?.trim();
    if (ghToken) {
      headers.Authorization = `Bearer ${ghToken}`;
    }

    const serveFallback = (status: number, errorMessage: string, resetAtIso: string | null = null) => {
      if (cached && cached.items.length > 0) {
        res.json({
          fetchedAt: cached.fetchedAt,
          staleCache: true,
          rateLimited: status === 429,
          resetAtIso,
          items: cached.items,
        });
        return;
      }
      const derived = deriveFallbackAiTrendingFromTopStarred();
      if (derived) {
        res.json({
          fetchedAt: derived.fetchedAt,
          staleCache: true,
          rateLimited: status === 429,
          resetAtIso,
          items: derived.items,
        });
        return;
      }
      res.status(status).json({ error: errorMessage, resetAtIso });
    };

    const cooldown = getServerGitHubRateLimitState();
    if (cooldown.active) {
      serveFallback(
        429,
        'GitHub Search API rate limit reached. Try again shortly or configure GITHUB_TOKEN on the server.',
        cooldown.resetAtIso
      );
      return;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      const [activeResp, risingResp] = await Promise.all([
        fetch(activeEndpoint, { headers, signal: controller.signal }),
        fetch(risingEndpoint, { headers, signal: controller.signal }).catch(() => null),
      ]);
      clearTimeout(timeout);

      if (activeResp.status === 403 || activeResp.status === 429) {
        const resetAtIso = recordServerGitHubRateLimit(activeResp);
        serveFallback(
          429,
          'GitHub Search API rate limit reached. Try again shortly or configure GITHUB_TOKEN on the server.',
          resetAtIso
        );
        return;
      }

      if (!activeResp.ok) {
        serveFallback(activeResp.status, `GitHub Search API returned status ${activeResp.status}.`);
        return;
      }

      const activeRaw = (await activeResp.json()) as { items?: unknown[] };
      const activeItems = Array.isArray(activeRaw.items) ? activeRaw.items : [];
      let risingItems: unknown[] = [];
      if (risingResp && risingResp.ok) {
        const risingRaw = (await risingResp.json()) as { items?: unknown[] };
        if (Array.isArray(risingRaw.items)) {
          risingItems = risingRaw.items;
        }
      }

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

      const history = readAiTrendingHistory();
      const todayUtc = new Date().toISOString().slice(0, 10);
      const nowMs = Date.now();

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
            if (!history[historyKey]) history[historyKey] = {};
            history[historyKey]![todayUtc] = stars;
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
              typeof repo.html_url === 'string'
                ? repo.html_url
                : `https://github.com/${fullName}`,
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

      if (items.length === 0) {
        serveFallback(502, 'GitHub Search API returned no active AI repositories.');
        return;
      }

      writeAiTrendingHistory(history);
      const fetchedAt = new Date().toISOString();
      writeAiTrendingCache({
        expiresAt: Date.now() + CACHE_TTL_MS,
        fetchedAt,
        items,
      });

      res.json({
        fetchedAt,
        staleCache: false,
        items,
      });
    } catch (err) {
      serveFallback(502, err instanceof Error ? err.message : 'Failed to reach GitHub Search API.');
    }
  });

  app.post('/api/github/translate-descriptions', async (req: Request, res: Response) => {
    const targetLanguage = req.body?.targetLanguage;
    if (!isValidAppLanguage(targetLanguage)) {
      res.status(400).json({ error: 'Invalid targetLanguage. Expected ko, en, zh, or ja.' });
      return;
    }

    const mode: TranslationSpeedMode = req.body?.mode === 'standard' ? 'standard' : 'fast';
    const rawItems: unknown[] = Array.isArray(req.body?.items) ? (req.body.items as unknown[]) : [];
    const normalizedItems: { id: string; text: string; cacheKey: string }[] = [];
    for (const entry of rawItems.slice(0, 100)) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      const idRaw = rec.id;
      const textRaw = typeof rec.text === 'string' ? rec.text.trim().slice(0, 500) : '';
      if ((typeof idRaw === 'number' || typeof idRaw === 'string') && textRaw) {
        normalizedItems.push({
          id: String(idRaw),
          text: textRaw,
          cacheKey: buildTranslationCacheKey(targetLanguage, textRaw),
        });
      }
    }

    if (normalizedItems.length === 0) {
      res.json({ translations: {}, cachedCount: 0, translatedCount: 0, fastMode: mode === 'fast' });
      return;
    }

    loadTranslationDiskCacheOnce();
    const translations: Record<string, string> = {};
    const uncached: { id: string; text: string; cacheKey: string }[] = [];
    let cachedCount = 0;

    for (const item of normalizedItems) {
      const hit = translationCache.get(item.cacheKey);
      if (hit) {
        translations[item.id] = hit;
        cachedCount += 1;
      } else {
        uncached.push(item);
      }
    }

    if (uncached.length === 0) {
      res.json({ translations, cachedCount, translatedCount: 0, fastMode: mode === 'fast' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Translation service API key is not configured on the server (Settings > Secrets).',
        errorCode: 'MISSING_API_KEY',
        translations,
        cachedCount,
        translatedCount: 0,
      });
      return;
    }

    const isFast = mode === 'fast';
    const chunkSize = isFast ? 20 : 15;
    const concurrency = isFast ? 3 : 2;
    const attemptTimeoutMs = isFast
      ? TRANSLATION_FAST_ATTEMPT_TIMEOUT_MS
      : TRANSLATION_ATTEMPT_TIMEOUT_MS;
    const retryDelayMs = isFast ? 150 : 350;

    const chunks = chunkTranslationItems(uncached, chunkSize);
    let translatedCount = 0;
    let lastModelUsed = '';
    let firstFailure: { status: number; message: string; errorCode: string } | null = null;
    const targetName = TARGET_LANGUAGE_NAMES[targetLanguage];

    const translateChunk = async (chunk: typeof uncached) => {
      const promptPayload = chunk.map((item) => ({ id: item.id, text: item.text }));
      const models = getPrioritizedTranslationModels(mode);

      const { value: parsedRows, modelUsed } = await executeTranslationWithFallback({
        models,
        maxRetriesPerModel: 1,
        baseDelayMs: retryDelayMs,
        runAttempt: async (model) => {
          const timeoutController = new AbortController();
          const timer = setTimeout(() => timeoutController.abort(), attemptTimeoutMs);
          try {
            const response = await ai.models.generateContent({
              model,
              contents:
                `Translate each GitHub repository description into natural, concise ${targetName}. ` +
                `Preserve technical terms, project names, frameworks, and acronyms accurately.\n\n` +
                JSON.stringify(promptPayload),
              config: {
                abortSignal: timeoutController.signal,
                systemInstruction:
                  'You translate GitHub repository descriptions cleanly into the requested target language while keeping technical terms accurate. Output only structured JSON matching the schema.',
                thinkingConfig: {
                  thinkingLevel:
                    model === 'gemini-4-hydrogen' ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
                },
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      translatedText: { type: Type.STRING },
                    },
                    required: ['id', 'translatedText'],
                  },
                },
              },
            });

            const rows = parseTranslationBatchResponse(response.text);
            if (rows.length === 0 && promptPayload.length > 0) {
              throw new Error('Model returned empty structured translation payload.');
            }
            modelCooldownUntil.delete(model);
            return rows;
          } catch (attemptErr) {
            if (isRetryableTranslationError(attemptErr)) {
              modelCooldownUntil.set(model, Date.now() + TRANSLATION_MODEL_COOLDOWN_MS);
            }
            throw attemptErr;
          } finally {
            clearTimeout(timer);
          }
        },
      });

      lastModelUsed = modelUsed;
      const itemById = new Map(chunk.map((c) => [c.id, c]));
      for (const row of parsedRows) {
        const sourceItem = itemById.get(row.id);
        if (sourceItem && row.translatedText) {
          translations[row.id] = row.translatedText;
          translationCache.set(sourceItem.cacheKey, row.translatedText);
          translatedCount += 1;
        }
      }
    };

    try {
      for (let i = 0; i < chunks.length; i += concurrency) {
        const group = chunks.slice(i, i + concurrency);
        const settled = await Promise.allSettled(group.map((chunk) => translateChunk(chunk)));
        for (const outcome of settled) {
          if (outcome.status === 'rejected' && !firstFailure) {
            const details = extractTranslationErrorDetails(outcome.reason);
            firstFailure = {
              ...details,
              errorCode: classifyTranslationErrorCode(details.status, details.message),
            };
          }
        }
        if (
          firstFailure &&
          (firstFailure.errorCode === 'API_KEY_INVALID' ||
            firstFailure.status === 400 ||
            firstFailure.status === 401 ||
            firstFailure.status === 403)
        ) {
          break;
        }
      }

      if (translatedCount > 0) {
        persistTranslationDiskCache();
      }

      if (firstFailure && translatedCount === 0 && cachedCount === 0) {
        res.status(firstFailure.status).json({
          error: firstFailure.message,
          errorCode: firstFailure.errorCode,
          translations,
          cachedCount,
          translatedCount,
        });
        return;
      }

      res.json({
        translations,
        cachedCount,
        translatedCount,
        fastMode: isFast,
        modelUsed: lastModelUsed || undefined,
        partialError: firstFailure ? firstFailure.message : undefined,
        partialErrorCode: firstFailure ? firstFailure.errorCode : undefined,
      });
    } catch (err) {
      if (translatedCount > 0) {
        persistTranslationDiskCache();
      }
      const { status, message } = extractTranslationErrorDetails(err);
      res.status(status).json({
        error: message,
        errorCode: classifyTranslationErrorCode(status, message),
        translations,
        cachedCount,
        translatedCount,
      });
    }
  });

  app.post('/api/analytics/visit', (req: Request, res: Response) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
    const dateKey = typeof body.dateKey === 'string' ? body.dateKey.trim() : '';
    const pageRaw = typeof body.page === 'string' ? body.page.trim() : 'home';
    const deviceRaw = typeof body.deviceType === 'string' ? body.deviceType.trim() : 'desktop';
    const langRaw = typeof body.language === 'string' ? body.language.trim() : 'ko';
    const isAuthenticated = Boolean(body.isAuthenticated);
    const uid = typeof body.uid === 'string' ? body.uid.trim().slice(0, 128) : '';
    const referrerHost = typeof body.referrerHost === 'string' ? body.referrerHost.trim().slice(0, 120) : '';

    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(sessionId) || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
      res.status(400).json({ error: 'Invalid visitor session payload.' });
      return;
    }

    const page: ActivePage = VALID_ACTIVE_PAGES.has(pageRaw as ActivePage)
      ? (pageRaw as ActivePage)
      : 'home';
    const deviceType: VisitorDeviceType = VALID_DEVICE_TYPES.has(deviceRaw as VisitorDeviceType)
      ? (deviceRaw as VisitorDeviceType)
      : 'desktop';
    const language: AppLanguage = isValidAppLanguage(langRaw) ? langRaw : 'ko';

    const nowIso = new Date().toISOString();
    const map = loadVisitorSessionsMap();
    const existing = map.get(sessionId);

    if (existing) {
      const visitedPages = Array.from(new Set([...existing.visitedPages, page])).slice(0, 10);
      map.set(sessionId, {
        ...existing,
        uid: uid || existing.uid,
        isAuthenticated: existing.isAuthenticated || isAuthenticated,
        deviceType,
        language,
        lastPage: page,
        visitedPages,
        pageViews: Math.min(1000, (existing.pageViews || 1) + 1),
        updatedAtIso: nowIso,
      });
    } else {
      map.set(sessionId, {
        sessionId,
        dateKey,
        uid,
        isAuthenticated,
        deviceType,
        language,
        lastPage: page,
        visitedPages: [page],
        pageViews: 1,
        referrerHost,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
    }

    persistVisitorSessionsMap(map);
    res.json({ ok: true });
  });

  app.get('/api/analytics/summary', async (req: Request, res: Response) => {
    const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Missing bearer token.' });
      return;
    }

    const verified = await verifyAdminIdToken(token);
    if (!verified.ok) {
      res.status(verified.status).json({ error: verified.error });
      return;
    }

    const map = loadVisitorSessionsMap();
    const sessions = Array.from(map.values()).sort(
      (a, b) => (Date.parse(b.updatedAtIso) || 0) - (Date.parse(a.updatedAtIso) || 0)
    );
    res.json({ sessions });
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        cors: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VibeAtlas listening on http://localhost:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start VibeAtlas server:', err);
  process.exit(1);
});
