import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Eye,
  FolderKanban,
  Laptop,
  Lock,
  Monitor,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { User } from 'firebase/auth';
import { CONTENT_TYPE_LABELS, UI_STRINGS } from '../data/i18n';
import {
  aggregateVisitorStats,
  computeMemberDirectoryStats,
  computeProjectAdminStats,
  filterAndSortMembers,
  type MemberFilterOptions,
} from '../lib/adminAnalytics';
import { FIXED_ADMIN_EMAIL, isFixedAdminEmail } from '../lib/adminAuth';
import { formatCompactCount } from '../lib/catalogEngine';
import type {
  ActivePage,
  AppLanguage,
  CatalogProject,
  MemberRecord,
  OwnershipClaimRecord,
  ProjectReportRecord,
  VerificationStatus,
  VisitorSessionRecord,
} from '../types/vibeatlas';

type AdminSubTab = 'overview' | 'members' | 'projects' | 'visitors';

interface AdminDashboardPageProps {
  language: AppLanguage;
  user: User | null;
  isAdmin: boolean;
  members: ReadonlyArray<MemberRecord>;
  projects: ReadonlyArray<CatalogProject>;
  reports: ReadonlyArray<ProjectReportRecord>;
  claims: ReadonlyArray<OwnershipClaimRecord>;
  visitorSessions: ReadonlyArray<VisitorSessionRecord>;
  visitorLoading: boolean;
  onRefreshVisitors: () => void;
  onNavigate: (page: ActivePage) => void;
  onOpenDetail: (project: CatalogProject) => void;
  onEditProject: (project: CatalogProject) => void;
  onDeleteProject: (projectId: string) => Promise<void>;
  onUpdateProjectVerification: (
    projectId: string,
    status: VerificationStatus
  ) => Promise<void>;
  onUpdateMemberStatus: (
    memberUid: string,
    status: 'active' | 'suspended',
    reason: string
  ) => Promise<void>;
  onDeleteMember: (
    memberUid: string,
    options: { deleteOwnedProjects: boolean; ownedProjectIds: string[] }
  ) => Promise<void>;
  onUpdateReportStatus: (
    reportId: string,
    status: ProjectReportRecord['status']
  ) => Promise<void>;
  onResolveClaim: (
    claimId: string,
    projectId: string,
    status: 'approved' | 'rejected'
  ) => Promise<void>;
}

function formatDateTime(iso: string | undefined, lang: AppLanguage): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  const locale =
    lang === 'ko' ? 'ko-KR' : lang === 'zh' ? 'zh-CN' : lang === 'ja' ? 'ja-JP' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

export function AdminDashboardPage({
  language,
  user,
  isAdmin,
  members,
  projects,
  reports,
  claims,
  visitorSessions,
  visitorLoading,
  onRefreshVisitors,
  onNavigate,
  onOpenDetail,
  onEditProject,
  onDeleteProject,
  onUpdateProjectVerification,
  onUpdateMemberStatus,
  onDeleteMember,
  onUpdateReportStatus,
  onResolveClaim,
}: AdminDashboardPageProps) {
  const copy = UI_STRINGS[language].admin;
  const navCopy = UI_STRINGS[language].nav;

  const [subTab, setSubTab] = useState<AdminSubTab>('overview');
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Member directory filters & modals
  const [memberSearch, setMemberSearch] = useState('');
  const [memberStatusFilter, setMemberStatusFilter] =
    useState<MemberFilterOptions['status']>('all');
  const [memberRoleFilter, setMemberRoleFilter] = useState<MemberFilterOptions['role']>('all');
  const [memberSort, setMemberSort] = useState<MemberFilterOptions['sort']>('last_login');
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<MemberRecord | null>(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<MemberRecord | null>(null);
  const [deleteCascadeProjects, setDeleteCascadeProjects] = useState(false);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Project moderation filters
  const [projectSearch, setProjectSearch] = useState('');
  const [projectScopeFilter, setProjectScopeFilter] = useState<'all' | 'live' | 'seed'>('live');
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);
  const [busyProjectId, setBusyProjectId] = useState<string | null>(null);

  const memberStats = useMemo(() => computeMemberDirectoryStats(members), [members]);
  const projectStats = useMemo(
    () => computeProjectAdminStats(projects, reports, claims),
    [projects, reports, claims]
  );
  const visitorStats = useMemo(() => aggregateVisitorStats(visitorSessions), [visitorSessions]);

  const ownedProjectsByUid = useMemo(() => {
    const map = new Map<string, CatalogProject[]>();
    for (const p of projects) {
      if (p.isCuratedSeed || !p.ownerUid) continue;
      const arr = map.get(p.ownerUid) ?? [];
      arr.push(p);
      map.set(p.ownerUid, arr);
    }
    return map;
  }, [projects]);

  const filteredMembers = useMemo(
    () =>
      filterAndSortMembers(members, {
        q: memberSearch,
        status: memberStatusFilter,
        role: memberRoleFilter,
        sort: memberSort,
      }),
    [members, memberSearch, memberStatusFilter, memberRoleFilter, memberSort]
  );

  const selectedMember = useMemo(
    () => (selectedMemberUid ? members.find((m) => m.uid === selectedMemberUid) ?? null : null),
    [members, selectedMemberUid]
  );

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return projects.filter((p) => {
      if (projectScopeFilter === 'live' && p.isCuratedSeed) return false;
      if (projectScopeFilter === 'seed' && !p.isCuratedSeed) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.makerName.toLowerCase().includes(q) ||
        p.makerHandle.toLowerCase().includes(q)
      );
    });
  }, [projects, projectSearch, projectScopeFilter]);

  if (!isAdmin) {
    return (
      <section
        data-testid="admin-access-denied"
        className="mx-auto max-w-2xl px-4 py-16 sm:px-6"
      >
        <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center dark:border-rose-900/60 dark:bg-slate-900">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-400">
            <ShieldAlert className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            {copy.accessDeniedTitle}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{copy.accessDeniedBody}</p>
          <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
            <Lock className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>{copy.accessDeniedRequiredAccount}:</span>
            <code className="font-mono font-semibold text-slate-900 dark:text-white">
              {FIXED_ADMIN_EMAIL}
            </code>
          </div>
          {user?.email && (
            <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
          )}
          <div className="mt-6">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
            >
              {copy.backHomeButton}
            </button>
          </div>
        </div>
      </section>
    );
  }

  const openModerationCount = projectStats.openReportsCount + projectStats.pendingClaimsCount;

  const getPageLabel = (page: ActivePage): string => {
    if (page === 'home') return navCopy.home;
    if (page === 'projects') return navCopy.projects;
    if (page === 'discover') return navCopy.discover;
    if (page === 'stars') return navCopy.githubStars;
    if (page === 'maker') return navCopy.makers;
    if (page === 'submit') return navCopy.submit;
    return navCopy.admin;
  };

  const handleConfirmSuspend = async () => {
    if (!suspendTarget) return;
    setBusyUid(suspendTarget.uid);
    setActionError(null);
    setActionBanner(null);
    try {
      await onUpdateMemberStatus(
        suspendTarget.uid,
        'suspended',
        suspendReason.trim() || copy.members.suspendPresetPolicy
      );
      setSuspendTarget(null);
      setSuspendReason('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to suspend member');
    } finally {
      setBusyUid(null);
    }
  };

  const handleReactivateMember = async (member: MemberRecord) => {
    setBusyUid(member.uid);
    setActionError(null);
    setActionBanner(null);
    try {
      await onUpdateMemberStatus(member.uid, 'active', '');
      setActionBanner(copy.members.reactivateConfirmNotice);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to restore member');
    } finally {
      setBusyUid(null);
    }
  };

  const handleConfirmDeleteMember = async () => {
    if (!deleteTarget) return;
    setBusyUid(deleteTarget.uid);
    setActionError(null);
    setActionBanner(null);
    try {
      const ownedIds = (ownedProjectsByUid.get(deleteTarget.uid) ?? []).map((p) => p.id);
      await onDeleteMember(deleteTarget.uid, {
        deleteOwnedProjects: deleteCascadeProjects,
        ownedProjectIds: ownedIds,
      });
      if (selectedMemberUid === deleteTarget.uid) {
        setSelectedMemberUid(null);
      }
      setDeleteTarget(null);
      setDeleteCascadeProjects(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete member');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDeleteLiveProject = async (projectId: string) => {
    setBusyProjectId(projectId);
    setActionError(null);
    try {
      await onDeleteProject(projectId);
      setConfirmDeleteProjectId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete project');
    } finally {
      setBusyProjectId(null);
    }
  };

  const tabs: { id: AdminSubTab; label: string; badge?: number }[] = [
    { id: 'overview', label: copy.tabs.overview },
    { id: 'members', label: copy.tabs.members, badge: memberStats.totalMembers },
    {
      id: 'projects',
      label: copy.tabs.projects,
      badge: projectStats.registeredProjectsCount + openModerationCount,
    },
    { id: 'visitors', label: copy.tabs.visitors, badge: visitorStats.todayUniqueVisitors },
  ];

  const authTotal = Math.max(
    1,
    visitorStats.authenticatedSessionsCount + visitorStats.guestSessionsCount
  );
  const authPct = Math.round((visitorStats.authenticatedSessionsCount / authTotal) * 100);

  return (
    <section
      data-testid="admin-dashboard-page"
      className="mx-auto max-w-7xl px-4 py-8 sm:px-6"
    >
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 md:flex-row md:items-center md:justify-between dark:border-slate-800">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              {copy.pageTitle}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-200">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.badgeFixedAdmin} · {FIXED_ADMIN_EMAIL}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">{copy.pageSubtitle}</p>
        </div>

        <button
          type="button"
          onClick={onRefreshVisitors}
          disabled={visitorLoading}
          className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${visitorLoading ? 'animate-spin' : ''}`} />
          <span>{copy.refreshButton}</span>
        </button>
      </div>

      {/* Feedback Banner */}
      {(actionBanner || actionError) && (
        <div
          className={`mt-4 flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium ${
            actionError
              ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
          }`}
        >
          <span>{actionError || actionBanner}</span>
          <button
            type="button"
            onClick={() => {
              setActionBanner(null);
              setActionError(null);
            }}
            className="rounded p-1 hover:bg-black/5 dark:hover:bg-white/5"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label={copy.pageTitle}
        className="mt-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800"
      >
        {tabs.map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`admin-tab-${tab.id}`}
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.badge === 'number' && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                    active
                      ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* OVERVIEW TAB */}
      {subTab === 'overview' && (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{copy.kpi.totalMembers}</span>
                <Users className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {memberStats.totalMembers}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {copy.kpi.activeMembers}: {memberStats.activeMembers} · {copy.kpi.suspendedMembers}:{' '}
                <span className={memberStats.suspendedMembers > 0 ? 'font-semibold text-rose-600 dark:text-rose-400' : ''}>
                  {memberStats.suspendedMembers}
                </span>
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{copy.kpi.liveProjects}</span>
                <FolderKanban className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {projectStats.registeredProjectsCount}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {copy.kpi.curatedSeeds}: {projectStats.curatedSeedsCount}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{copy.kpi.todayVisitors}</span>
                <Activity className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {visitorStats.todayUniqueVisitors}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {copy.kpi.todayPageViews}: {visitorStats.todayPageViews}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{copy.kpi.last7dVisitors}</span>
                <Monitor className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {visitorStats.last7dUniqueVisitors}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {copy.kpi.avgViewsPerSession}: {visitorStats.avgViewsPerSession}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{copy.kpi.totalEngagement}</span>
                <CheckCircle2 className="h-4 w-4 text-slate-400" />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {formatCompactCount(projectStats.totalLikes + projectStats.totalBookmarks)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                {copy.kpi.newLast7Days}: {memberStats.newLast7Days}
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{copy.kpi.openModeration}</span>
                <AlertTriangle
                  className={`h-4 w-4 ${openModerationCount > 0 ? 'text-amber-500' : 'text-slate-400'}`}
                />
              </div>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {openModerationCount}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                Reports {projectStats.openReportsCount} · Claims {projectStats.pendingClaimsCount}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Visitor 14d Area Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {copy.overview.visitorTrendTitle}
                </h2>
                <div className="flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-blue-600" />
                    {copy.overview.visitorsLegend}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-indigo-400" />
                    {copy.overview.pageViewsLegend}
                  </span>
                </div>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={visitorStats.dailySeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#94a3b8" width={32} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '0.75rem',
                        borderColor: '#cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="pageViews"
                      name={copy.overview.pageViewsLegend}
                      stroke="#818cf8"
                      fill="#818cf8"
                      fillOpacity={0.15}
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="uniqueVisitors"
                      name={copy.overview.visitorsLegend}
                      stroke="#2563eb"
                      fill="#2563eb"
                      fillOpacity={0.22}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Project Submissions 14d Bar Chart */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {copy.overview.submissionsTrendTitle}
                </h2>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {projectStats.registeredProjectsCount} total
                </span>
              </div>
              <div className="h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={projectStats.monthlySubmissions}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#94a3b8" width={32} />
                    <Tooltip
                      contentStyle={{
                        borderRadius: '0.75rem',
                        borderColor: '#cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Bar
                      dataKey="count"
                      name={copy.overview.submissionsLegend}
                      fill="#0ea5e9"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Top Engaged Live Projects */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
                {copy.overview.topProjectsTitle}
              </h2>
              {projectStats.topEngagedProjects.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {copy.projects.emptyProjects}
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {projectStats.topEngagedProjects.map((proj) => (
                    <div
                      key={proj.id}
                      className="flex items-center justify-between gap-3 py-2.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenDetail(proj)}
                        className="group flex min-w-0 items-center gap-2 text-left font-medium text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-sky-400"
                      >
                        <span className="truncate">{proj.name}</span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-50 group-hover:opacity-100" />
                      </button>
                      <div className="flex shrink-0 items-center gap-3 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        <span>♥ {proj.likesCount}</span>
                        <span>★ {proj.githubStars}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Category Mix + Moderation Shortcut */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {copy.overview.categoryMixTitle}
                </h2>
                <button
                  type="button"
                  onClick={() => setSubTab('projects')}
                  className="text-xs font-medium text-blue-600 hover:underline dark:text-sky-400"
                >
                  {copy.tabs.projects} →
                </button>
              </div>
              {projectStats.byContentType.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {copy.overview.noModerationItems}
                </p>
              ) : (
                <div className="space-y-3">
                  {projectStats.byContentType.map((entry) => {
                    const max = Math.max(1, projectStats.registeredProjectsCount);
                    const pct = Math.round((entry.count / max) * 100);
                    return (
                      <div key={entry.type} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-700 dark:text-slate-200">
                            {CONTENT_TYPE_LABELS[language][entry.type] ?? entry.type}
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {entry.count} ({pct}%)
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-blue-600 dark:bg-sky-500"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MEMBERS TAB */}
      {subTab === 'members' && (
        <div className="mt-6 space-y-5" data-testid="admin-members-panel">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 md:flex-row md:items-center md:justify-between dark:border-slate-800 dark:bg-slate-900">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder={copy.members.searchPlaceholder}
                data-testid="admin-members-search"
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={memberStatusFilter}
                onChange={(e) =>
                  setMemberStatusFilter(e.target.value as MemberFilterOptions['status'])
                }
                aria-label={copy.members.colStatus}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="all">{copy.members.statusFilterAll}</option>
                <option value="active">{copy.members.statusFilterActive}</option>
                <option value="suspended">{copy.members.statusFilterSuspended}</option>
              </select>

              <select
                value={memberRoleFilter}
                onChange={(e) =>
                  setMemberRoleFilter(e.target.value as MemberFilterOptions['role'])
                }
                aria-label={copy.members.colRole}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="all">{copy.members.roleFilterAll}</option>
                <option value="admin">{copy.members.roleFilterAdmin}</option>
                <option value="member">{copy.members.roleFilterMember}</option>
              </select>

              <select
                value={memberSort}
                onChange={(e) => setMemberSort(e.target.value as MemberFilterOptions['sort'])}
                className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="last_login">{copy.members.sortLastLogin}</option>
                <option value="newest">{copy.members.sortNewest}</option>
                <option value="most_logins">{copy.members.sortMostLogins}</option>
                <option value="name">{copy.members.sortName}</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {filteredMembers.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {copy.members.emptyMessage}
              </div>
            ) : (
              <table className="w-full min-w-[780px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{copy.members.colMember}</th>
                    <th className="px-4 py-3">{copy.members.colRole}</th>
                    <th className="px-4 py-3">{copy.members.colStatus}</th>
                    <th className="px-4 py-3 text-right">{copy.members.colProjects}</th>
                    <th className="px-4 py-3 text-right">{copy.members.colLogins}</th>
                    <th className="px-4 py-3">{copy.members.colLastLogin}</th>
                    <th className="px-4 py-3 text-right">{copy.members.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredMembers.map((member) => {
                    const isSuperAdmin = isFixedAdminEmail(member.email);
                    const ownedCount = (ownedProjectsByUid.get(member.uid) ?? []).length;
                    const isSuspended = member.status === 'suspended';
                    const isBusy = busyUid === member.uid;
                    return (
                      <tr
                        key={member.uid}
                        data-testid={`admin-member-row-${member.uid}`}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {member.photoUrl ? (
                              <img
                                src={member.photoUrl}
                                alt={member.displayName}
                                className="h-8 w-8 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                              />
                            ) : (
                              <div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-slate-100 font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                {(member.displayName || member.email || 'M').slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-900 dark:text-white">
                                {member.displayName}
                              </p>
                              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {member.email || member.uid}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              member.role === 'admin' || isSuperAdmin
                                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-200'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {member.role === 'admin' || isSuperAdmin
                              ? copy.members.roleAdmin
                              : copy.members.roleMember}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                              isSuspended
                                ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-200'
                                : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-200'
                            }`}
                          >
                            {isSuspended
                              ? copy.members.statusSuspended
                              : member.status === 'deleted'
                                ? copy.members.statusDeleted
                                : copy.members.statusActive}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {ownedCount}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                          {member.loginCount}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {formatDateTime(member.lastLoginAtIso, language)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedMemberUid(member.uid)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                            >
                              <Eye className="h-3 w-3" />
                              <span>{copy.members.actionDetail}</span>
                            </button>

                            {isSuperAdmin ? (
                              <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                                <Lock className="h-3 w-3" />
                                {copy.members.protectedAdminLabel}
                              </span>
                            ) : (
                              <>
                                {isSuspended ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleReactivateMember(member)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                                  >
                                    <UserCheck className="h-3 w-3" />
                                    <span>{copy.members.actionReactivate}</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setSuspendTarget(member);
                                      setSuspendReason(member.suspensionReason || '');
                                    }}
                                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                                  >
                                    <Ban className="h-3 w-3" />
                                    <span>{copy.members.actionSuspend}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setDeleteTarget(member);
                                    setDeleteCascadeProjects(false);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                                >
                                  <Trash2 className="h-3 w-3" />
                                  <span>{copy.members.actionDelete}</span>
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* PROJECTS & MODERATION TAB */}
      {subTab === 'projects' && (
        <div className="mt-6 space-y-6" data-testid="admin-projects-panel">
          <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                placeholder={copy.projects.searchPlaceholder}
                className="h-9 w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2">
              {(['live', 'all', 'seed'] as const).map((scope) => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => setProjectScopeFilter(scope)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    projectScopeFilter === scope
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300'
                  }`}
                >
                  {scope === 'live'
                    ? copy.projects.filterLiveOnly
                    : scope === 'seed'
                      ? copy.projects.filterSeedsOnly
                      : copy.projects.filterAll}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {filteredProjects.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {copy.projects.emptyProjects}
              </div>
            ) : (
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">{copy.projects.colProject}</th>
                    <th className="px-4 py-3">{copy.projects.colMaker}</th>
                    <th className="px-4 py-3">{copy.projects.colType}</th>
                    <th className="px-4 py-3">{copy.projects.colVerification}</th>
                    <th className="px-4 py-3 text-right">{copy.projects.colEngagement}</th>
                    <th className="px-4 py-3">{copy.projects.colUpdated}</th>
                    <th className="px-4 py-3 text-right">{copy.projects.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredProjects.map((proj) => {
                    const isLive = !proj.isCuratedSeed;
                    const confirmingDelete = confirmDeleteProjectId === proj.id;
                    return (
                      <tr
                        key={proj.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {proj.name}
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                isLive
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {isLive ? copy.projects.liveBadge : copy.projects.seedBadge}
                            </span>
                          </div>
                          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            {proj.slug}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                          <p className="font-medium">{proj.makerName || '—'}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {proj.makerHandle || proj.ownerUid || ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {CONTENT_TYPE_LABELS[language][proj.contentType]}
                        </td>
                        <td className="px-4 py-3">
                          {isLive ? (
                            <select
                              value={proj.verificationStatus}
                              onChange={(e) =>
                                void onUpdateProjectVerification(
                                  proj.id,
                                  e.target.value as VerificationStatus
                                )
                              }
                              className="h-7 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                            >
                              <option value="verified">{copy.projects.verifyVerified}</option>
                              <option value="pending">{copy.projects.verifyPending}</option>
                              <option value="unverified">{copy.projects.verifyUnverified}</option>
                            </select>
                          ) : (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {proj.verificationStatus}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          ♥ {proj.likesCount} · 🔖 {proj.bookmarksCount} · ★ {proj.githubStars}
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                          {formatDateTime(proj.updatedAtIso || proj.createdAtIso, language)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenDetail(proj)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              <Eye className="h-3 w-3" />
                              <span>{copy.projects.actionView}</span>
                            </button>
                            {isLive && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => onEditProject(proj)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>{copy.projects.actionEdit}</span>
                                </button>
                                {confirmingDelete ? (
                                  <button
                                    type="button"
                                    disabled={busyProjectId === proj.id}
                                    onClick={() => void handleDeleteLiveProject(proj.id)}
                                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                                  >
                                    {copy.projects.deleteConfirmLabel}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteProjectId(proj.id)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    <span>{copy.projects.actionDelete}</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Moderation Queues */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Ownership Claims */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
                {copy.projects.claimsQueueTitle} ({claims.length})
              </h2>
              {claims.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {copy.projects.emptyClaims}
                </p>
              ) : (
                <div className="space-y-3">
                  {claims.map((claim) => (
                    <div
                      key={claim.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {claim.projectSlug || claim.projectId}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            claim.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                              : claim.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200'
                          }`}
                        >
                          {claim.status}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{claim.proofNote}</p>
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>
                          {claim.verificationMethod} · {claim.claimantUid.slice(0, 10)}…
                        </span>
                        {claim.status === 'pending' && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void onResolveClaim(claim.id, claim.projectId, 'approved')
                              }
                              className="rounded-md bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-700"
                            >
                              {copy.projects.approveClaim}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void onResolveClaim(claim.id, claim.projectId, 'rejected')
                              }
                              className="rounded-md border border-rose-300 bg-white px-2 py-1 font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
                            >
                              {copy.projects.rejectClaim}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Project Reports */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
                {copy.projects.reportsQueueTitle} ({reports.length})
              </h2>
              {reports.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {copy.projects.emptyReports}
                </p>
              ) : (
                <div className="space-y-3">
                  {reports.map((report) => (
                    <div
                      key={report.id}
                      className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {report.projectSlug || report.projectId} · {report.reason}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            report.status === 'resolved'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                              : report.status === 'reviewed'
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200'
                                : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200'
                          }`}
                        >
                          {report.status}
                        </span>
                      </div>
                      {report.details && (
                        <p className="mt-1 text-slate-600 dark:text-slate-300">{report.details}</p>
                      )}
                      <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                        <span>{formatDateTime(report.createdAtIso, language)}</span>
                        <div className="flex items-center gap-1.5">
                          {report.status !== 'reviewed' && (
                            <button
                              type="button"
                              onClick={() => void onUpdateReportStatus(report.id, 'reviewed')}
                              className="rounded-md border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              {copy.projects.markReviewed}
                            </button>
                          )}
                          {report.status !== 'resolved' ? (
                            <button
                              type="button"
                              onClick={() => void onUpdateReportStatus(report.id, 'resolved')}
                              className="rounded-md bg-emerald-600 px-2 py-1 font-semibold text-white hover:bg-emerald-700"
                            >
                              {copy.projects.markResolved}
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void onUpdateReportStatus(report.id, 'open')}
                              className="rounded-md border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              {copy.projects.reopenReport}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VISITORS TAB */}
      {subTab === 'visitors' && (
        <div className="mt-6 space-y-6" data-testid="admin-visitors-panel">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">{copy.kpi.todayVisitors}</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {visitorStats.todayUniqueVisitors}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">{copy.kpi.todayPageViews}</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {visitorStats.todayPageViews}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">{copy.kpi.last7dVisitors}</p>
              <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {visitorStats.last7dUniqueVisitors}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <p className="text-xs text-slate-500 dark:text-slate-400">{copy.visitors.authSplitTitle}</p>
              <p className="mt-2 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
                {visitorStats.authenticatedSessionsCount} / {visitorStats.guestSessionsCount}
              </p>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400"
                  style={{ width: `${authPct}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {copy.visitors.authLabel} {authPct}% · {copy.visitors.guestLabel} {100 - authPct}%
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="mb-4 text-sm font-semibold text-slate-900 dark:text-white">
              {copy.visitors.dailyTrendTitle}
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={visitorStats.dailySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#94a3b8" width={36} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '0.75rem',
                      borderColor: '#cbd5e1',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="pageViews"
                    name={copy.overview.pageViewsLegend}
                    stroke="#6366f1"
                    fill="#6366f1"
                    fillOpacity={0.14}
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="uniqueVisitors"
                    name={copy.overview.visitorsLegend}
                    stroke="#0284c7"
                    fill="#0284c7"
                    fillOpacity={0.22}
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
            {/* By Page */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
                {copy.visitors.pageBreakdownTitle}
              </h3>
              <div className="space-y-2.5">
                {visitorStats.byPage.map((row) => {
                  const total = Math.max(1, visitorStats.totalPageViews);
                  const pct = Math.round((row.hits / total) * 100);
                  return (
                    <div key={row.page} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {getPageLabel(row.page)}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.hits} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-sky-500"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* By Device */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
                {copy.visitors.deviceBreakdownTitle}
              </h3>
              <div className="space-y-2.5">
                {visitorStats.byDevice.map((row) => {
                  const total = Math.max(1, visitorStats.totalSessionsRecorded);
                  const pct = Math.round((row.count / total) * 100);
                  const Icon =
                    row.deviceType === 'mobile'
                      ? Smartphone
                      : row.deviceType === 'tablet'
                        ? Tablet
                        : Laptop;
                  const label =
                    row.deviceType === 'mobile'
                      ? copy.visitors.deviceMobile
                      : row.deviceType === 'tablet'
                        ? copy.visitors.deviceTablet
                        : copy.visitors.deviceDesktop;
                  return (
                    <div key={row.deviceType} className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-200">
                          <Icon className="h-3.5 w-3.5 text-slate-400" />
                          {label}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-indigo-500"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* By Language */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
                {copy.visitors.languageBreakdownTitle}
              </h3>
              <div className="space-y-2.5">
                {visitorStats.byLanguage.map((row) => {
                  const total = Math.max(1, visitorStats.totalSessionsRecorded);
                  const pct = Math.round((row.count / total) * 100);
                  return (
                    <div key={row.language} className="space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span className="font-mono font-semibold uppercase text-slate-700 dark:text-slate-200">
                          {row.language}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {row.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.max(4, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Recent Visitor Sessions */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                {copy.visitors.recentSessionsTitle}
              </h3>
            </div>
            {visitorStats.recentSessions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {copy.visitors.emptySessions}
              </div>
            ) : (
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5">{copy.visitors.colSession}</th>
                    <th className="px-4 py-2.5">{copy.visitors.colVisitorType}</th>
                    <th className="px-4 py-2.5">{copy.visitors.colDeviceLang}</th>
                    <th className="px-4 py-2.5">{copy.visitors.colLastPage}</th>
                    <th className="px-4 py-2.5 text-right">{copy.visitors.colPageViews}</th>
                    <th className="px-4 py-2.5">{copy.visitors.colReferrer}</th>
                    <th className="px-4 py-2.5">{copy.visitors.colLastSeen}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visitorStats.recentSessions.slice(0, 30).map((s) => (
                    <tr key={s.sessionId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                        {s.sessionId.slice(0, 18)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            s.isAuthenticated
                              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-200'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {s.isAuthenticated ? copy.visitors.authLabel : copy.visitors.guestLabel}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                        {s.deviceType} · {s.language.toUpperCase()}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 dark:text-slate-200">
                        {s.visitedPages.map((pg) => getPageLabel(pg)).join(' → ')}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {s.pageViews}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                        {s.referrerHost || copy.visitors.directReferrer}
                      </td>
                      <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                        {formatDateTime(s.updatedAtIso || s.createdAtIso, language)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* MEMBER DETAIL MODAL */}
      {selectedMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.members.detailTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div className="flex items-center gap-3">
                {selectedMember.photoUrl ? (
                  <img
                    src={selectedMember.photoUrl}
                    alt={selectedMember.displayName}
                    className="h-11 w-11 rounded-full border border-slate-200 object-cover dark:border-slate-700"
                  />
                ) : (
                  <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-base font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {(selectedMember.displayName || 'M').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {selectedMember.displayName}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedMember.email} {selectedMember.handle ? `· @${selectedMember.handle}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMemberUid(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <dt className="text-slate-500 dark:text-slate-400">{copy.members.detailUid}</dt>
                <dd className="mt-1 break-all font-mono text-slate-900 dark:text-slate-100">
                  {selectedMember.uid}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <dt className="text-slate-500 dark:text-slate-400">{copy.members.detailProvider}</dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {selectedMember.provider} · {selectedMember.role}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <dt className="text-slate-500 dark:text-slate-400">{copy.members.detailJoined}</dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {formatDateTime(selectedMember.createdAtIso, language)}
                </dd>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
                <dt className="text-slate-500 dark:text-slate-400">
                  {copy.members.detailLastLogin} / {copy.members.detailLoginCount}
                </dt>
                <dd className="mt-1 font-medium text-slate-900 dark:text-slate-100">
                  {formatDateTime(selectedMember.lastLoginAtIso, language)} ·{' '}
                  <span className="font-mono tabular-nums">{selectedMember.loginCount}</span>
                </dd>
              </div>
            </dl>

            {selectedMember.status === 'suspended' && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs dark:border-rose-900/60 dark:bg-rose-950/40">
                <p className="font-semibold text-rose-800 dark:text-rose-200">
                  {copy.members.detailSuspensionInfo}
                </p>
                <p className="mt-1 text-rose-700 dark:text-rose-300">
                  {copy.members.detailReason}: {selectedMember.suspensionReason || '—'}
                </p>
                <p className="mt-0.5 text-[11px] text-rose-600 dark:text-rose-400">
                  {copy.members.detailSuspendedBy}: {selectedMember.suspendedBy || FIXED_ADMIN_EMAIL} ·{' '}
                  {formatDateTime(selectedMember.suspendedAtIso, language)}
                </p>
              </div>
            )}

            <div className="mt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {copy.members.detailOwnedProjects} (
                {(ownedProjectsByUid.get(selectedMember.uid) ?? []).length})
              </h3>
              {(ownedProjectsByUid.get(selectedMember.uid) ?? []).length === 0 ? (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {copy.members.detailNoOwnedProjects}
                </p>
              ) : (
                <div className="mt-2 space-y-2">
                  {(ownedProjectsByUid.get(selectedMember.uid) ?? []).map((proj) => (
                    <div
                      key={proj.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMemberUid(null);
                          onOpenDetail(proj);
                        }}
                        className="font-semibold text-blue-600 hover:underline dark:text-sky-400"
                      >
                        {proj.name}
                      </button>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {proj.verificationStatus} · ♥ {proj.likesCount}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-5 text-xs text-slate-500 dark:text-slate-400">
              {copy.members.detailUserReportsClaims}: Reports{' '}
              {reports.filter((r) => r.reporterUid === selectedMember.uid).length} · Claims{' '}
              {claims.filter((c) => c.claimantUid === selectedMember.uid).length}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
              {!isFixedAdminEmail(selectedMember.email) && (
                <>
                  {selectedMember.status === 'suspended' ? (
                    <button
                      type="button"
                      onClick={() => void handleReactivateMember(selectedMember)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      {copy.members.actionReactivate}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSuspendTarget(selectedMember);
                        setSuspendReason(selectedMember.suspensionReason || '');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      {copy.members.actionSuspend}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteTarget(selectedMember);
                      setDeleteCascadeProjects(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-700 dark:bg-rose-950/60 dark:text-rose-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {copy.members.actionDelete}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSelectedMemberUid(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copy.members.closeButton}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SUSPEND MEMBER MODAL */}
      {suspendTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.members.suspendModalTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {copy.members.suspendModalTitle}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              {suspendTarget.displayName} ({suspendTarget.email})
            </p>
            <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              {copy.members.suspendModalSubtitle}
            </p>

            <div className="mt-4">
              <label
                htmlFor="suspend-reason-input"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                {copy.members.suspendReasonLabel}
              </label>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {[
                  copy.members.suspendPresetSpam,
                  copy.members.suspendPresetAbuse,
                  copy.members.suspendPresetPolicy,
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSuspendReason(preset)}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                id="suspend-reason-input"
                rows={3}
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                placeholder={copy.members.suspendReasonPlaceholder}
                className="mt-2.5 w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setSuspendTarget(null);
                  setSuspendReason('');
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                {copy.members.cancelButton}
              </button>
              <button
                type="button"
                disabled={busyUid === suspendTarget.uid}
                onClick={() => void handleConfirmSuspend()}
                className="rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {copy.members.suspendConfirmButton}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE MEMBER MODAL */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={copy.members.deleteModalTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 dark:border-rose-900/60 dark:bg-slate-900">
            <h2 className="font-display text-lg font-bold text-rose-700 dark:text-rose-400">
              {copy.members.deleteModalTitle}
            </h2>
            <p className="mt-1 text-xs font-medium text-slate-800 dark:text-slate-200">
              {deleteTarget.displayName} ({deleteTarget.email})
            </p>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
              {copy.members.deleteModalWarning}
            </p>

            <label className="mt-4 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
              <input
                type="checkbox"
                checked={deleteCascadeProjects}
                onChange={(e) => setDeleteCascadeProjects(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>
                {copy.members.deleteCascadeProjectsLabel} (
                {(ownedProjectsByUid.get(deleteTarget.uid) ?? []).length})
              </span>
            </label>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteCascadeProjects(false);
                }}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                {copy.members.cancelButton}
              </button>
              <button
                type="button"
                disabled={busyUid === deleteTarget.uid}
                onClick={() => void handleConfirmDeleteMember()}
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {copy.members.deleteConfirmButton}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
