import type { AppLanguage, CatalogProject } from '../types/vibeatlas';
import { formatCompactCount } from './catalogEngine';
import { sanitizeExternalUrl } from './validation';

export type PromoShowcaseFilter = 'all' | 'live_submitted' | 'demo_ready';
export type PromoCopyTone = 'community' | 'social';

export interface PromotedSubmissionEntry {
  project: CatalogProject;
  isLiveUserSubmission: boolean;
  isMakerSubmitted: boolean;
  hasLiveDemo: boolean;
  hasWebsite: boolean;
  hasGithubRepo: boolean;
  hasBilingualCopy: boolean;
  launchDateShort: string;
  engagementTotal: number;
}

export interface PromotedSubmissionsSummary {
  entries: PromotedSubmissionEntry[];
  totalLiveSubmissions: number;
  totalMakerSubmitted: number;
  totalDemoReady: number;
}

function parseIsoMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function formatDateShort(iso: string): string {
  const ms = parseIsoMs(iso);
  if (!ms) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

export function buildPromotedSubmissionEntry(project: CatalogProject): PromotedSubmissionEntry {
  const isLiveUserSubmission = project.isCuratedSeed === false;
  const isMakerSubmitted =
    isLiveUserSubmission || project.provenanceSource === 'maker_submitted';
  const hasLiveDemo = Boolean(
    sanitizeExternalUrl(project.liveDemoUrl) ||
      sanitizeExternalUrl(project.mobileConfig?.mobileDemoUrl || '') ||
      sanitizeExternalUrl(project.mobileConfig?.iosAppStoreUrl || '') ||
      sanitizeExternalUrl(project.mobileConfig?.androidPlayStoreUrl || '') ||
      sanitizeExternalUrl(project.mobileConfig?.mobilePackageUrl || '')
  );
  const hasWebsite = Boolean(sanitizeExternalUrl(project.websiteUrl));
  const hasGithubRepo = Boolean(project.githubRepo.trim() || sanitizeExternalUrl(project.githubUrl));
  const hasBilingualCopy = Boolean(project.tagline.trim() && project.taglineKo.trim());

  return {
    project,
    isLiveUserSubmission,
    isMakerSubmitted,
    hasLiveDemo,
    hasWebsite,
    hasGithubRepo,
    hasBilingualCopy,
    launchDateShort: formatDateShort(project.createdAtIso),
    engagementTotal: Math.max(0, project.likesCount) + Math.max(0, project.bookmarksCount),
  };
}

export function selectPromotedSubmissions(
  projects: ReadonlyArray<CatalogProject>,
  options: {
    filter?: PromoShowcaseFilter;
    limit?: number;
  } = {}
): PromotedSubmissionsSummary {
  const filter = options.filter ?? 'all';
  const limit = Math.max(1, options.limit ?? 4);

  const allEntries = projects.map(buildPromotedSubmissionEntry);
  const totalLiveSubmissions = allEntries.filter((e) => e.isLiveUserSubmission).length;
  const totalMakerSubmitted = allEntries.filter((e) => e.isMakerSubmitted).length;
  const totalDemoReady = allEntries.filter((e) => e.hasLiveDemo).length;

  let filtered = allEntries;
  if (filter === 'live_submitted') {
    filtered = allEntries.filter((e) => e.isMakerSubmitted);
  } else if (filter === 'demo_ready') {
    filtered = allEntries.filter((e) => e.hasLiveDemo);
  }

  const ranked = [...filtered].sort((a, b) => {
    if (a.isLiveUserSubmission !== b.isLiveUserSubmission) {
      return a.isLiveUserSubmission ? -1 : 1;
    }
    if (a.isMakerSubmitted !== b.isMakerSubmitted) {
      return a.isMakerSubmitted ? -1 : 1;
    }
    const createdDiff =
      parseIsoMs(b.project.createdAtIso) - parseIsoMs(a.project.createdAtIso);
    if (createdDiff !== 0) return createdDiff;
    if (b.engagementTotal !== a.engagementTotal) {
      return b.engagementTotal - a.engagementTotal;
    }
    return a.project.name.localeCompare(b.project.name);
  });

  return {
    entries: ranked.slice(0, limit),
    totalLiveSubmissions,
    totalMakerSubmitted,
    totalDemoReady,
  };
}

export function buildProjectShareUrl(baseUrl: string, slug: string): string {
  const cleanSlug = slug.trim();
  let parsed: URL;
  try {
    parsed = new URL(baseUrl);
  } catch {
    parsed = new URL('https://vibeatlas.app');
  }
  parsed.search = '';
  parsed.hash = '';
  if (cleanSlug) {
    parsed.searchParams.set('project', cleanSlug);
  }
  return parsed.toString();
}

export function buildPromotionCopy(
  project: CatalogProject,
  language: AppLanguage,
  shareUrl: string,
  tone: PromoCopyTone = 'community'
): string {
  const tagline =
    language === 'ko' && project.taglineKo.trim()
      ? project.taglineKo.trim()
      : project.tagline.trim();
  const stackLine = project.techStack.slice(0, 4).join(' · ');
  const makerLabel = project.makerHandle.trim()
    ? `${project.makerName} (${project.makerHandle.trim()})`
    : project.makerName;
  const safeDemo =
    sanitizeExternalUrl(project.mobileConfig?.mobileDemoUrl || '') ||
    sanitizeExternalUrl(project.liveDemoUrl);
  const safeIos = sanitizeExternalUrl(project.mobileConfig?.iosAppStoreUrl || '');
  const safeAndroid = sanitizeExternalUrl(project.mobileConfig?.androidPlayStoreUrl || '');
  const mobilePlatforms = project.mobileConfig?.platforms?.length
    ? project.mobileConfig.platforms.map((p) => p.toUpperCase()).join(' / ')
    : '';

  if (language === 'ko') {
    if (tone === 'social') {
      const stackPart = stackLine ? `\n스택: ${stackLine}` : '';
      const mobilePart = mobilePlatforms ? `\n모바일 지원: ${mobilePlatforms}` : '';
      return `${project.name} — ${tagline}${stackPart}${mobilePart}\n만든이: ${makerLabel}\n지금 W-Vibe에서 확인하기: ${shareUrl}`;
    }
    const lines = [
      `[프로젝트 소개] ${project.name}`,
      tagline,
      mobilePlatforms ? `• 지원 모바일 OS: ${mobilePlatforms}` : '',
      stackLine ? `• 주요 스택: ${stackLine}` : '',
      `• 메이커: ${makerLabel}`,
      safeDemo ? `• 라이브 데모: ${safeDemo}` : '',
      safeIos ? `• App Store / TestFlight: ${safeIos}` : '',
      safeAndroid ? `• Google Play: ${safeAndroid}` : '',
      `• 상세 정보 & 피드백: ${shareUrl}`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (language === 'zh') {
    if (tone === 'social') {
      const stackPart = stackLine ? `\n技术栈：${stackLine}` : '';
      const mobilePart = mobilePlatforms ? `\n支持平台：${mobilePlatforms}` : '';
      return `${project.name} — ${tagline}${stackPart}${mobilePart}\n创作者：${makerLabel}\n在 W-Vibe 查看详情：${shareUrl}`;
    }
    const lines = [
      `[项目推介] ${project.name}`,
      tagline,
      mobilePlatforms ? `• 支持平台：${mobilePlatforms}` : '',
      stackLine ? `• 核心技术栈：${stackLine}` : '',
      `• 创作者：${makerLabel}`,
      safeDemo ? `• 在线演示：${safeDemo}` : '',
      safeIos ? `• App Store / TestFlight：${safeIos}` : '',
      safeAndroid ? `• Google Play：${safeAndroid}` : '',
      `• 详情与社区评价：${shareUrl}`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  if (language === 'ja') {
    if (tone === 'social') {
      const stackPart = stackLine ? `\nスタック: ${stackLine}` : '';
      const mobilePart = mobilePlatforms ? `\n対応OS: ${mobilePlatforms}` : '';
      return `${project.name} — ${tagline}${stackPart}${mobilePart}\nメイカー: ${makerLabel}\nW-Vibe で詳細を見る: ${shareUrl}`;
    }
    const lines = [
      `[プロジェクト紹介] ${project.name}`,
      tagline,
      mobilePlatforms ? `• 対応モバイルOS: ${mobilePlatforms}` : '',
      stackLine ? `• 主な技術スタック: ${stackLine}` : '',
      `• メイカー: ${makerLabel}`,
      safeDemo ? `• ライブデモ: ${safeDemo}` : '',
      safeIos ? `• App Store / TestFlight: ${safeIos}` : '',
      safeAndroid ? `• Google Play: ${safeAndroid}` : '',
      `• 詳細とフィードバック: ${shareUrl}`,
    ].filter(Boolean);
    return lines.join('\n');
  }

  // English default
  if (tone === 'social') {
    const stackPart = stackLine ? `\nStack: ${stackLine}` : '';
    const mobilePart = mobilePlatforms ? `\nMobile: ${mobilePlatforms}` : '';
    return `${project.name} — ${tagline}${stackPart}${mobilePart}\nBy ${makerLabel}\nExplore on W-Vibe: ${shareUrl}`;
  }
  const lines = [
    `[Launch Showcase] ${project.name}`,
    tagline,
    mobilePlatforms ? `• Mobile Platforms: ${mobilePlatforms}` : '',
    stackLine ? `• Stack: ${stackLine}` : '',
    `• Maker: ${makerLabel}`,
    safeDemo ? `• Live Demo: ${safeDemo}` : '',
    safeIos ? `• App Store / TestFlight: ${safeIos}` : '',
    safeAndroid ? `• Google Play: ${safeAndroid}` : '',
    `• Full Profile & Health Score: ${shareUrl}`,
  ].filter(Boolean);
  return lines.join('\n');
}

const X_TCO_URL_LENGTH = 23;
const TWEET_MAX_CHARS = 280;

function toHashtagToken(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^\p{L}\p{N}_]/gu, '')
    .slice(0, 22);
  if (!cleaned || /^\d+$/.test(cleaned)) return '';
  return `#${cleaned}`;
}

export function countTweetCharacters(text: string): number {
  const normalized = text.replace(/\r\n/g, '\n');
  const urlPattern = /https?:\/\/\S+/gi;
  let delta = 0;
  for (const match of normalized.matchAll(urlPattern)) {
    delta += X_TCO_URL_LENGTH - match[0].length;
  }
  return Math.max(0, normalized.length + delta);
}

export function buildTweetIntentUrl(tweetText: string): string {
  return `https://twitter.com/intent/tweet?text=${encodeURIComponent(tweetText)}`;
}

export function buildQuickTweetTemplate(
  project: Pick<
    CatalogProject,
    | 'name'
    | 'tagline'
    | 'taglineKo'
    | 'categories'
    | 'techStack'
    | 'githubRepo'
    | 'githubStars'
    | 'lastSyncedAt'
    | 'makerHandle'
  >,
  language: AppLanguage,
  shareUrl: string
): string {
  const rawTagline =
    language === 'ko' && project.taglineKo?.trim()
      ? project.taglineKo.trim()
      : project.tagline.trim();

  const rawTagSources = [...(project.categories ?? []), ...(project.techStack ?? [])];
  const hashtags: string[] = [];
  const seen = new Set<string>();
  for (const src of rawTagSources) {
    const tag = toHashtagToken(src);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    hashtags.push(tag);
    if (hashtags.length >= 2) break;
  }
  if (!seen.has('#wvibe') && hashtags.length < 3) {
    hashtags.push('#WVibe');
  }

  const handle = project.makerHandle?.trim();
  const safeHandle = handle && /^@[A-Za-z0-9_.-]{1,30}$/.test(handle) ? handle : '';
  const hasStars = Boolean(project.githubRepo && project.lastSyncedAt && project.githubStars > 0);
  const starBadge = hasStars ? ` (★ ${formatCompactCount(project.githubStars)})` : '';

  const introByLang: Record<AppLanguage, string> = {
    ko: `${project.name}${starBadge}${safeHandle ? ` by ${safeHandle}` : ''}`,
    en: `Check out ${project.name}${starBadge}${safeHandle ? ` by ${safeHandle}` : ''}`,
    zh: `推荐项目：${project.name}${starBadge}${safeHandle ? ` by ${safeHandle}` : ''}`,
    ja: `注目プロジェクト: ${project.name}${starBadge}${safeHandle ? ` by ${safeHandle}` : ''}`,
  };

  const header = introByLang[language];
  const tagsLine = hashtags.join(' ');
  const footer = [tagsLine, shareUrl].filter(Boolean).join(' ');

  const assemble = (summaryText: string): string => {
    const body = summaryText ? `${header}\n${summaryText}` : header;
    return `${body}\n${footer}`;
  };

  let candidate = assemble(rawTagline);
  if (countTweetCharacters(candidate) <= TWEET_MAX_CHARS) {
    return candidate;
  }

  // Trim tagline cleanly so the entire post stays within X's 280-char limit
  const baseWithoutTagline = assemble('');
  const budget = TWEET_MAX_CHARS - countTweetCharacters(baseWithoutTagline) - 4; // room for '\n' + '...'
  if (budget > 12 && rawTagline) {
    const clipped = rawTagline.slice(0, budget).trimEnd();
    candidate = assemble(`${clipped}...`);
    if (countTweetCharacters(candidate) <= TWEET_MAX_CHARS) {
      return candidate;
    }
  }

  // Fallback without hashtags if project name + URL is still tight
  const compact = `${header}\n${shareUrl}`;
  if (countTweetCharacters(compact) <= TWEET_MAX_CHARS) {
    return compact;
  }
  return `${project.name.slice(0, 120)}\n${shareUrl}`;
}

