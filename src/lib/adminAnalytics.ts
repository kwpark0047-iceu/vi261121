import type {
  ActivePage,
  AppLanguage,
  CatalogProject,
  ContentType,
  DailyVisitorPoint,
  DevelopmentPlatform,
  MemberRecord,
  MemberRole,
  MemberStatus,
  OwnershipClaimRecord,
  ProjectReportRecord,
  VisitorDeviceType,
  VisitorSessionRecord,
} from '../types/vibeatlas';

export interface MemberDirectoryStats {
  totalMembers: number;
  activeMembers: number;
  suspendedMembers: number;
  deletedMembers: number;
  adminCount: number;
  newLast7Days: number;
  activeLast24Hours: number;
}

export interface MemberFilterOptions {
  q?: string;
  status?: MemberStatus | 'all';
  role?: MemberRole | 'all';
  sort?: 'last_login' | 'newest' | 'most_logins' | 'name';
}

export function computeMemberDirectoryStats(
  members: ReadonlyArray<MemberRecord>,
  nowMs = Date.now()
): MemberDirectoryStats {
  const sevenDaysAgo = nowMs - 7 * 86_400_000;
  const oneDayAgo = nowMs - 86_400_000;

  let activeMembers = 0;
  let suspendedMembers = 0;
  let deletedMembers = 0;
  let adminCount = 0;
  let newLast7Days = 0;
  let activeLast24Hours = 0;

  for (const m of members) {
    if (m.status === 'active') activeMembers += 1;
    else if (m.status === 'suspended') suspendedMembers += 1;
    else if (m.status === 'deleted') deletedMembers += 1;

    if (m.role === 'admin') adminCount += 1;

    const createdMs = Date.parse(m.createdAtIso);
    if (Number.isFinite(createdMs) && createdMs >= sevenDaysAgo) {
      newLast7Days += 1;
    }

    const lastLoginMs = Date.parse(m.lastLoginAtIso);
    if (Number.isFinite(lastLoginMs) && lastLoginMs >= oneDayAgo) {
      activeLast24Hours += 1;
    }
  }

  return {
    totalMembers: members.length,
    activeMembers,
    suspendedMembers,
    deletedMembers,
    adminCount,
    newLast7Days,
    activeLast24Hours,
  };
}

export function filterAndSortMembers(
  members: ReadonlyArray<MemberRecord>,
  options: MemberFilterOptions = {}
): MemberRecord[] {
  const q = (options.q || '').trim().toLowerCase();
  const statusFilter = options.status ?? 'all';
  const roleFilter = options.role ?? 'all';
  const sortMode = options.sort ?? 'last_login';

  const filtered = members.filter((m) => {
    if (statusFilter !== 'all' && m.status !== statusFilter) return false;
    if (roleFilter !== 'all' && m.role !== roleFilter) return false;
    if (!q) return true;
    return (
      m.displayName.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.handle.toLowerCase().includes(q) ||
      m.uid.toLowerCase().includes(q)
    );
  });

  return [...filtered].sort((a, b) => {
    if (sortMode === 'name') {
      return a.displayName.localeCompare(b.displayName);
    }
    if (sortMode === 'most_logins') {
      return b.loginCount - a.loginCount || Date.parse(b.lastLoginAtIso) - Date.parse(a.lastLoginAtIso);
    }
    if (sortMode === 'newest') {
      return (Date.parse(b.createdAtIso) || 0) - (Date.parse(a.createdAtIso) || 0);
    }
    return (Date.parse(b.lastLoginAtIso) || 0) - (Date.parse(a.lastLoginAtIso) || 0);
  });
}

export interface ProjectAdminStats {
  totalCatalogProjects: number;
  registeredProjectsCount: number;
  curatedSeedsCount: number;
  verifiedCount: number;
  pendingCount: number;
  unverifiedCount: number;
  totalLikes: number;
  totalBookmarks: number;
  totalGithubStars: number;
  demoReadyCount: number;
  openReportsCount: number;
  reviewedReportsCount: number;
  pendingClaimsCount: number;
  byContentType: { type: ContentType; count: number; likes: number; bookmarks: number }[];
  byPlatform: { platform: DevelopmentPlatform; count: number }[];
  topEngagedProjects: CatalogProject[];
  monthlySubmissions: { dateKey: string; count: number; label: string }[];
}

export function computeProjectAdminStats(
  projects: ReadonlyArray<CatalogProject>,
  reports: ReadonlyArray<ProjectReportRecord>,
  claims: ReadonlyArray<OwnershipClaimRecord>,
  nowMs = Date.now(),
  daysWindow = 14
): ProjectAdminStats {
  const registered = projects.filter((p) => !p.isCuratedSeed);
  const curated = projects.filter((p) => p.isCuratedSeed);

  let verifiedCount = 0;
  let pendingCount = 0;
  let unverifiedCount = 0;
  let totalLikes = 0;
  let totalBookmarks = 0;
  let totalGithubStars = 0;
  let demoReadyCount = 0;

  const typeMap = new Map<ContentType, { count: number; likes: number; bookmarks: number }>();
  const platformMap = new Map<DevelopmentPlatform, number>();

  for (const p of registered) {
    if (p.verificationStatus === 'verified') verifiedCount += 1;
    else if (p.verificationStatus === 'pending') pendingCount += 1;
    else unverifiedCount += 1;

    totalLikes += p.likesCount || 0;
    totalBookmarks += p.bookmarksCount || 0;
    totalGithubStars += p.githubStars || 0;
    if (p.liveDemoUrl || p.mobileConfig?.mobileDemoUrl) demoReadyCount += 1;

    const prevType = typeMap.get(p.contentType) ?? { count: 0, likes: 0, bookmarks: 0 };
    typeMap.set(p.contentType, {
      count: prevType.count + 1,
      likes: prevType.likes + (p.likesCount || 0),
      bookmarks: prevType.bookmarks + (p.bookmarksCount || 0),
    });

    platformMap.set(p.developmentPlatform, (platformMap.get(p.developmentPlatform) ?? 0) + 1);
  }

  const byContentType = Array.from(typeMap.entries())
    .map(([type, stats]) => ({ type, ...stats }))
    .sort((a, b) => b.count - a.count);

  const byPlatform = Array.from(platformMap.entries())
    .map(([platform, count]) => ({ platform, count }))
    .sort((a, b) => b.count - a.count);

  const topEngagedProjects = [...registered]
    .sort(
      (a, b) =>
        b.likesCount * 2 + b.bookmarksCount * 3 - (a.likesCount * 2 + a.bookmarksCount * 3) ||
        b.githubStars - a.githubStars
    )
    .slice(0, 8);

  const dailyCounts = new Map<string, number>();
  for (const p of registered) {
    const dk = (p.createdAtIso || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dk)) {
      dailyCounts.set(dk, (dailyCounts.get(dk) ?? 0) + 1);
    }
  }

  const monthlySubmissions: { dateKey: string; count: number; label: string }[] = [];
  for (let offset = daysWindow - 1; offset >= 0; offset -= 1) {
    const dt = new Date(nowMs - offset * 86_400_000);
    const dk = dt.toISOString().slice(0, 10);
    monthlySubmissions.push({
      dateKey: dk,
      label: dk.slice(5),
      count: dailyCounts.get(dk) ?? 0,
    });
  }

  const openReportsCount = reports.filter((r) => r.status === 'open').length;
  const reviewedReportsCount = reports.filter((r) => r.status === 'reviewed').length;
  const pendingClaimsCount = claims.filter((c) => c.status === 'pending').length;

  return {
    totalCatalogProjects: projects.length,
    registeredProjectsCount: registered.length,
    curatedSeedsCount: curated.length,
    verifiedCount,
    pendingCount,
    unverifiedCount,
    totalLikes,
    totalBookmarks,
    totalGithubStars,
    demoReadyCount,
    openReportsCount,
    reviewedReportsCount,
    pendingClaimsCount,
    byContentType,
    byPlatform,
    topEngagedProjects,
    monthlySubmissions,
  };
}

export interface AggregatedVisitorStats {
  todayDateKey: string;
  todayUniqueVisitors: number;
  todayPageViews: number;
  last7dUniqueVisitors: number;
  last7dPageViews: number;
  totalSessionsRecorded: number;
  totalPageViews: number;
  avgViewsPerSession: number;
  authenticatedSessionsCount: number;
  guestSessionsCount: number;
  dailySeries: DailyVisitorPoint[];
  byPage: { page: ActivePage; hits: number }[];
  byDevice: { deviceType: VisitorDeviceType; count: number }[];
  byLanguage: { language: AppLanguage; count: number }[];
  recentSessions: VisitorSessionRecord[];
}

export function mergeVisitorSessions(
  ...sources: ReadonlyArray<ReadonlyArray<VisitorSessionRecord>>
): VisitorSessionRecord[] {
  const byId = new Map<string, VisitorSessionRecord>();
  for (const list of sources) {
    for (const item of list) {
      if (!item || !item.sessionId) continue;
      const existing = byId.get(item.sessionId);
      if (!existing) {
        byId.set(item.sessionId, item);
        continue;
      }
      const existingMs = Date.parse(existing.updatedAtIso) || 0;
      const itemMs = Date.parse(item.updatedAtIso) || 0;
      const mergedPages = Array.from(new Set([...existing.visitedPages, ...item.visitedPages]));
      const newer = itemMs >= existingMs ? item : existing;
      byId.set(item.sessionId, {
        ...newer,
        isAuthenticated: existing.isAuthenticated || item.isAuthenticated,
        uid: newer.uid || existing.uid || item.uid,
        pageViews: Math.max(existing.pageViews, item.pageViews),
        visitedPages: mergedPages,
      });
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => (Date.parse(b.updatedAtIso) || 0) - (Date.parse(a.updatedAtIso) || 0)
  );
}

export function aggregateVisitorStats(
  sessions: ReadonlyArray<VisitorSessionRecord>,
  daysWindow = 14,
  nowMs = Date.now()
): AggregatedVisitorStats {
  const todayDateKey = new Date(nowMs).toISOString().slice(0, 10);
  const sevenDaysKeys = new Set<string>();
  const windowKeys: string[] = [];

  for (let offset = daysWindow - 1; offset >= 0; offset -= 1) {
    const dk = new Date(nowMs - offset * 86_400_000).toISOString().slice(0, 10);
    windowKeys.push(dk);
  }
  for (let offset = 6; offset >= 0; offset -= 1) {
    sevenDaysKeys.add(new Date(nowMs - offset * 86_400_000).toISOString().slice(0, 10));
  }

  let todayUniqueVisitors = 0;
  let todayPageViews = 0;
  let last7dUniqueVisitors = 0;
  let last7dPageViews = 0;
  let totalPageViews = 0;
  let authenticatedSessionsCount = 0;
  let guestSessionsCount = 0;

  const dailyBuckets = new Map<
    string,
    { uniqueVisitors: number; pageViews: number; authenticatedVisitors: number; guestVisitors: number }
  >();
  const pageHits = new Map<ActivePage, number>();
  const deviceCounts = new Map<VisitorDeviceType, number>();
  const langCounts = new Map<AppLanguage, number>();

  for (const s of sessions) {
    const views = Math.max(1, Number(s.pageViews) || 1);
    totalPageViews += views;
    if (s.isAuthenticated) authenticatedSessionsCount += 1;
    else guestSessionsCount += 1;

    if (s.dateKey === todayDateKey) {
      todayUniqueVisitors += 1;
      todayPageViews += views;
    }
    if (sevenDaysKeys.has(s.dateKey)) {
      last7dUniqueVisitors += 1;
      last7dPageViews += views;
    }

    const bucket = dailyBuckets.get(s.dateKey) ?? {
      uniqueVisitors: 0,
      pageViews: 0,
      authenticatedVisitors: 0,
      guestVisitors: 0,
    };
    bucket.uniqueVisitors += 1;
    bucket.pageViews += views;
    if (s.isAuthenticated) bucket.authenticatedVisitors += 1;
    else bucket.guestVisitors += 1;
    dailyBuckets.set(s.dateKey, bucket);

    if (s.visitedPages.length > 0) {
      for (const pg of s.visitedPages) {
        pageHits.set(pg, (pageHits.get(pg) ?? 0) + 1);
      }
      if (views > s.visitedPages.length) {
        pageHits.set(s.lastPage, (pageHits.get(s.lastPage) ?? 0) + (views - s.visitedPages.length));
      }
    } else {
      pageHits.set(s.lastPage, (pageHits.get(s.lastPage) ?? 0) + views);
    }

    deviceCounts.set(s.deviceType, (deviceCounts.get(s.deviceType) ?? 0) + 1);
    langCounts.set(s.language, (langCounts.get(s.language) ?? 0) + 1);
  }

  const dailySeries: DailyVisitorPoint[] = windowKeys.map((dk) => {
    const b = dailyBuckets.get(dk);
    return {
      dateKey: dk,
      label: dk.slice(5),
      uniqueVisitors: b?.uniqueVisitors ?? 0,
      pageViews: b?.pageViews ?? 0,
      authenticatedVisitors: b?.authenticatedVisitors ?? 0,
      guestVisitors: b?.guestVisitors ?? 0,
    };
  });

  const byPage = Array.from(pageHits.entries())
    .map(([page, hits]) => ({ page, hits }))
    .sort((a, b) => b.hits - a.hits);

  const byDevice = Array.from(deviceCounts.entries())
    .map(([deviceType, count]) => ({ deviceType, count }))
    .sort((a, b) => b.count - a.count);

  const byLanguage = Array.from(langCounts.entries())
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count);

  const recentSessions = [...sessions]
    .sort((a, b) => (Date.parse(b.updatedAtIso) || 0) - (Date.parse(a.updatedAtIso) || 0))
    .slice(0, 50);

  return {
    todayDateKey,
    todayUniqueVisitors,
    todayPageViews,
    last7dUniqueVisitors,
    last7dPageViews,
    totalSessionsRecorded: sessions.length,
    totalPageViews,
    avgViewsPerSession:
      sessions.length > 0 ? Math.round((totalPageViews / sessions.length) * 10) / 10 : 0,
    authenticatedSessionsCount,
    guestSessionsCount,
    dailySeries,
    byPage,
    byDevice,
    byLanguage,
    recentSessions,
  };
}
