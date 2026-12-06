export type AppLanguage = 'ko' | 'en' | 'zh' | 'ja';

export type ContentType =
  | 'web_app'
  | 'mobile_app'
  | 'ai_tool'
  | 'mcp_server'
  | 'ai_skill'
  | 'ai_agent'
  | 'template'
  | 'open_source';

export type ProjectCategory =
  | 'AI Agent'
  | 'MCP Server'
  | 'Web Tool'
  | 'Mobile App'
  | 'CLI Tool'
  | 'Framework'
  | 'AI Skills'
  | 'Developer Tools'
  | 'Workflow'
  | 'Korean Builders'
  | 'Templates'
  | 'Backend'
  | 'SDK';

export type MobileTargetPlatform = 'ios' | 'android' | 'pwa';

export type MobileDevicePreset = 'iphone_16' | 'pixel_9';

export type MobileDemoOrientation = 'portrait' | 'landscape';

export interface MobileAppConfig {
  platforms: MobileTargetPlatform[];
  mobileDemoUrl: string;
  iosAppStoreUrl: string;
  androidPlayStoreUrl: string;
  mobilePackageUrl: string;
  bundleId: string;
  minOsVersion: string;
  devicePreset: MobileDevicePreset;
  orientation: MobileDemoOrientation;
}

export type DevelopmentPlatform =
  | 'lovable'
  | 'cursor'
  | 'windsurf'
  | 'bolt'
  | 'v0'
  | 'claude_code'
  | 'replit'
  | 'custom';

export type HostingProvider =
  | 'vercel'
  | 'cloudflare'
  | 'aws'
  | 'fly_io'
  | 'gcp'
  | 'netlify'
  | 'self_hosted'
  | 'unknown';

export type BackendTech =
  | 'supabase'
  | 'firebase'
  | 'postgresql'
  | 'nodejs'
  | 'python_fastapi'
  | 'sqlite'
  | 'serverless'
  | 'none'
  | 'unknown';

export type PricingModel = 'free' | 'open_source' | 'freemium' | 'paid' | 'enterprise';

export type VerificationStatus = 'verified' | 'pending' | 'unverified';

export type ProvenanceSource = 'github_sync' | 'maker_submitted' | 'editorial_curated';

export type FreshnessState = 'fresh' | 'stale' | 'unknown';

export type SortOption =
  | 'relevance'
  | 'trending_24h'
  | 'trending_7d'
  | 'trending_30d'
  | 'most_starred'
  | 'most_liked'
  | 'most_bookmarked'
  | 'recently_added'
  | 'recently_updated';

export type ViewMode = 'grid' | 'list';

export type ActivePage = 'home' | 'projects' | 'discover' | 'stars' | 'maker' | 'submit' | 'admin';

export interface DailySignalPoint {
  date: string;
  githubStarsDelta: number;
  internalLikes: number;
  internalBookmarks: number;
}

export type RoadmapMilestoneStatus = 'completed' | 'in_progress' | 'planned';

export type RoadmapMilestonePriority = 'high' | 'medium' | 'low';

export type RoadmapSubMilestoneStatus = 'pending' | 'completed';

export type RoadmapSubMilestoneKind = 'subtask' | 'deliverable';

export interface RoadmapSubMilestone {
  id: string;
  title: string;
  titleKo?: string;
  kind?: RoadmapSubMilestoneKind;
  deliverableSpec?: string;
  status: RoadmapSubMilestoneStatus;
  dependsOn?: string[];
  createdAt?: string;
  source?: 'curated' | 'maker';
}

export interface ProjectRoadmapMilestone {
  id: string;
  title: string;
  titleKo?: string;
  summary: string;
  summaryKo?: string;
  details?: string;
  detailsKo?: string;
  notes?: string;
  notesKo?: string;
  updateNote?: string;
  updateNoteKo?: string;
  achievements?: string[];
  achievementsKo?: string[];
  subMilestones?: RoadmapSubMilestone[];
  updatedAt?: string;
  status: RoadmapMilestoneStatus;
  priority?: RoadmapMilestonePriority;
  quarter: string;
  category?: string;
  targetDate?: string;
  linkUrl?: string;
  source?: 'curated' | 'maker' | 'derived';
}

export interface CatalogProject {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  taglineKo: string;
  description: string;
  descriptionKo: string;
  contentType: ContentType;
  categories: string[];
  techStack: string[];
  developmentPlatform: DevelopmentPlatform;
  hostingProvider: HostingProvider;
  backendTech: BackendTech;
  country: string;
  language: 'ko' | 'en' | 'bilingual' | 'other';
  license: string;
  pricingModel: PricingModel;
  verificationStatus: VerificationStatus;
  provenanceSource: ProvenanceSource;
  liveDemoUrl: string;
  websiteUrl: string;
  githubRepo: string;
  githubUrl: string;
  thumbnailUrl: string;
  makerName: string;
  makerHandle: string;
  ownerUid: string;
  githubStars: number;
  githubForks: number;
  likesCount: number;
  bookmarksCount: number;
  lastSyncedAt: string;
  createdAtIso: string;
  updatedAtIso: string;
  mobileConfig?: MobileAppConfig;
  isCuratedSeed?: boolean;
  isCurated?: boolean;
  isVibeCoded?: boolean;
  isFeatured?: boolean;
  leaderboardRank?: number;
  historicalSignals?: DailySignalPoint[];
  roadmap?: ProjectRoadmapMilestone[];
}

export interface SearchFilters {
  q: string;
  type: ContentType | 'all';
  category: ProjectCategory | 'all';
  tags: string[];
  platform: DevelopmentPlatform | 'all';
  hosting: HostingProvider | 'all';
  backend: BackendTech | 'all';
  country: string;
  lang: 'all' | 'ko' | 'en' | 'bilingual' | 'other';
  license: string;
  pricing: PricingModel | 'all';
  verified: VerificationStatus | 'all';
  minStars: number;
  updatedWithinDays: number;
  sort: SortOption;
  view: ViewMode;
  page: number;
}

export interface SearchSuggestion {
  id: string;
  slug: string;
  name: string;
  subtitle: string;
  contentType: ContentType;
}

export interface ProjectReportRecord {
  id: string;
  projectId: string;
  projectSlug: string;
  reporterUid: string;
  reason: 'broken_link' | 'stale_metadata' | 'spam' | 'misattribution' | 'security_concern';
  details: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAtIso: string;
}

export interface OwnershipClaimRecord {
  id: string;
  projectId: string;
  projectSlug: string;
  claimantUid: string;
  verificationMethod: 'github_repo' | 'domain_dns' | 'demo_meta';
  proofNote: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAtIso: string;
}

export type CommunityActivityType = 'like' | 'bookmark' | 'report';

export interface ProjectActivityRecord {
  id: string;
  projectId: string;
  projectSlug: string;
  actorUid: string;
  actorName: string;
  actorHandle: string;
  type: CommunityActivityType;
  reportReason: '' | ProjectReportRecord['reason'];
  createdAtIso: string;
  source: 'firestore' | 'local';
}

export interface ProjectCommentRecord {
  id: string;
  projectId: string;
  projectSlug: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  body: string;
  likesCount: number;
  createdAtIso: string;
  updatedAtIso: string;
  source: 'firestore' | 'local';
}

export interface GitHubRepoMetadata {
  fullName: string;
  name: string;
  description: string;
  homepage: string;
  htmlUrl: string;
  stars: number;
  forks: number;
  openIssues?: number;
  watchers?: number;
  contributorsCount?: number | null;
  defaultBranch?: string;
  archived?: boolean;
  license: string;
  language: string;
  languages?: Record<string, number> | null;
  topics: string[];
  ownerLogin: string;
  pushedAt: string;
  fetchedAt: string;
  staleCache?: boolean;
  rateLimited?: boolean;
  resetAtIso?: string | null;
}

export type GitHubTopRepoPreset =
  | 'all'
  | 'web_apps'
  | 'ai_agents'
  | 'typescript'
  | 'python'
  | 'rust'
  | 'go';

export interface GitHubRankedRepo {
  rank: number;
  id: number;
  fullName: string;
  name: string;
  ownerLogin: string;
  ownerAvatarUrl: string;
  description: string;
  htmlUrl: string;
  homepage: string;
  stars: number;
  forks: number;
  openIssues: number;
  language: string;
  license: string;
  topics: string[];
  pushedAt: string;
}

export type DailyStarRateSource = 'snapshot_24h' | 'daily_velocity_rate';

export interface GitHubAiTrendingRepo {
  rank: number;
  id: number;
  fullName: string;
  name: string;
  ownerLogin: string;
  ownerAvatarUrl: string;
  description: string;
  htmlUrl: string;
  homepage: string;
  stars: number;
  forks: number;
  openIssues: number;
  language: string;
  license: string;
  topics: string[];
  createdAt: string;
  pushedAt: string;
  dailyStars: number;
  dailyRateSource: DailyStarRateSource;
}

export type MilestoneSource =
  | 'github_release'
  | 'github_commit'
  | 'creator_log'
  | 'catalog_event';

export type CreatorMilestoneKind = 'release' | 'launch' | 'feature' | 'update' | 'fix';

export interface GitHubReleaseEvent {
  id: string;
  tagName: string;
  name: string;
  bodySummary: string;
  htmlUrl: string;
  publishedAtIso: string;
  prerelease: boolean;
  authorLogin: string;
}

export interface GitHubCommitEvent {
  sha: string;
  shortSha: string;
  messageHeadline: string;
  authorLogin: string;
  authorName: string;
  htmlUrl: string;
  committedAtIso: string;
}

export type GitHubPullRequestState = 'open' | 'merged' | 'closed';

export interface GitHubPullRequestEvent {
  id: string;
  number: number;
  title: string;
  state: GitHubPullRequestState;
  draft: boolean;
  authorLogin: string;
  htmlUrl: string;
  updatedAtIso: string;
  createdAtIso: string;
  mergedAtIso: string;
}

export interface GitHubMilestonesPayload {
  repo: string;
  fetchedAt: string;
  releases: GitHubReleaseEvent[];
  commits: GitHubCommitEvent[];
  staleCache?: boolean;
  rateLimited?: boolean;
  resetAtIso?: string | null;
}

export interface GitHubRecentActivityPayload {
  repo: string;
  fetchedAt: string;
  commits: GitHubCommitEvent[];
  pullRequests: GitHubPullRequestEvent[];
  staleCache?: boolean;
  rateLimited?: boolean;
  resetAtIso?: string | null;
}

export interface GitHubWeeklyCommitBucket {
  weekStartSec: number;
  total: number;
  days: [number, number, number, number, number, number, number];
}

export interface GitHubRepoPulsePayload {
  repo: string;
  fetchedAt: string;
  pushedAt: string;
  weeklyCommitActivity: GitHubWeeklyCommitBucket[];
  recentCommits: GitHubCommitEvent[];
  statsPending?: boolean;
  staleCache?: boolean;
  rateLimited?: boolean;
  resetAtIso?: string | null;
}

export interface ProjectMilestoneRecord {
  id: string;
  projectId: string;
  projectSlug: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  kind: CreatorMilestoneKind;
  versionTag: string;
  title: string;
  summary: string;
  details?: string;
  notes?: string;
  externalUrl: string;
  occurredAtIso: string;
  createdAtIso: string;
  source: 'firestore' | 'local';
}

export type TimelineFilterMode = 'all' | 'releases' | 'commits' | 'creator_logs';
export type TimelineSortOrder = 'newest' | 'oldest';

export interface TimelineEntry {
  id: string;
  source: MilestoneSource;
  kind: CreatorMilestoneKind | 'commit' | 'launch' | 'sync' | 'verified';
  title: string;
  summary: string;
  details?: string;
  notes?: string;
  versionTag: string;
  actorLabel: string;
  externalUrl: string;
  timestampIso: string;
  timestampMs: number;
  prerelease?: boolean;
  shortSha?: string;
  creatorRecord?: ProjectMilestoneRecord;
}

export type MemberStatus = 'active' | 'suspended' | 'deleted';

export type MemberRole = 'admin' | 'member';

export interface MemberRecord {
  uid: string;
  email: string;
  displayName: string;
  handle: string;
  photoUrl: string;
  provider: 'google.com' | 'password' | 'other';
  role: MemberRole;
  status: MemberStatus;
  suspensionReason: string;
  suspendedBy: string;
  suspendedAtIso: string;
  loginCount: number;
  lastPage: ActivePage;
  createdAtIso: string;
  lastLoginAtIso: string;
  updatedAtIso: string;
}

export type VisitorDeviceType = 'desktop' | 'mobile' | 'tablet';

export interface VisitorSessionRecord {
  sessionId: string;
  dateKey: string;
  uid: string;
  isAuthenticated: boolean;
  deviceType: VisitorDeviceType;
  language: AppLanguage;
  lastPage: ActivePage;
  visitedPages: ActivePage[];
  pageViews: number;
  referrerHost: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface DailyVisitorPoint {
  dateKey: string;
  label: string;
  uniqueVisitors: number;
  pageViews: number;
  authenticatedVisitors: number;
  guestVisitors: number;
}

