import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MotionConfig } from 'motion/react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { CURATED_SEED_PROJECTS } from './data/seedCatalog';
import { UI_STRINGS } from './data/i18n';
import {
  playUiSound,
  readSoundPreference,
  saveSoundPreference,
} from './lib/soundEffects';
import {
  canAttemptRedirectFallback,
  parseAuthError,
  type ParsedAuthError,
} from './lib/authErrors';
import { activeFirebaseProjectId, auth, googleAuthProvider } from './lib/firebase';
import {
  adminDeleteMember,
  adminResolveClaim,
  adminUpdateMemberStatus,
  adminUpdateProjectVerification,
  adminUpdateReportStatus,
  createFirestoreProject,
  createProjectCommentInFirestore,
  deleteFirestoreProject,
  deleteProjectCommentInFirestore,
  submitOwnershipClaimToFirestore,
  submitReportToFirestore,
  subscribeNewsletterInFirestore,
  subscribeToAllClaims,
  subscribeToAllMembers,
  subscribeToAllReports,
  subscribeToCurrentMemberRecord,
  subscribeToFirestoreProjects,
  subscribeToGlobalProjectActivities,
  subscribeToProjectComments,
  subscribeToUserBookmarks,
  subscribeToUserClaims,
  subscribeToUserCommentLikes,
  subscribeToUserLikes,
  subscribeToUserReports,
  subscribeToVisitorSessions,
  syncSignedInUserProfile,
  syncVisitorSessionToFirestore,
  toggleCommentLikeInFirestore,
  toggleFirestoreBookmark,
  toggleFirestoreLike,
  updateProjectGitHubStats,
  updateProjectInFirestore,
} from './lib/firestoreRepo';
import { canMemberPerformAction, isAdminUser, isMemberSuspended } from './lib/adminAuth';
import { mergeVisitorSessions } from './lib/adminAnalytics';
import {
  buildVisitorVisitPayload,
  fetchServerVisitorAnalytics,
  loadLocalVisitorSessions,
  postVisitorHitToServer,
  recordVisitorSessionLocally,
} from './lib/visitorTracker';
import {
  computeAuthenticatedEngagementSets,
  resolveEngagementAuthGuard,
} from './lib/engagementAuth';
import {
  canUserEditProject,
  type FirestoreProjectUpdatePayload,
} from './lib/projectEdit';
import {
  loadLocalProjectActivities,
  LOCAL_ACTIVITY_STORAGE_KEY,
  recordLocalProjectActivity,
  removeLocalProjectActivity,
} from './lib/communityActivity';
import { recordStarSnapshot, STAR_SNAPSHOTS_STORAGE_KEY } from './lib/starHistory';
import {
  mapWebAppReposToCatalogProjects,
  mergeWebAppTop100WithCatalog,
} from './lib/webAppsTop100';
import {
  fetchGitHubRepoMetadata,
  fetchTopStarredRepos,
  translateRepoDescriptionsSafely,
} from './lib/githubApiClient';
import {
  chunkTranslationItems,
  hydrateRepoTranslationsFromCache,
  needsDescriptionTranslation,
  saveRepoTranslationsToCache,
} from './lib/repoDescriptionTranslator';
import { DEFAULT_SEARCH_FILTERS, parseUrlState, serializeUrlState } from './lib/urlSync';
import { computeAuthenticatedCommentLikeSet } from './lib/projectComments';
import type {
  ActivePage,
  AppLanguage,
  CatalogProject,
  GitHubRankedRepo,
  GitHubRepoMetadata,
  MemberRecord,
  OwnershipClaimRecord,
  ProjectActivityRecord,
  ProjectCommentRecord,
  ProjectReportRecord,
  SearchFilters,
  VisitorSessionRecord,
} from './types/vibeatlas';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopNav } from './components/TopNav';
import { WorkspaceBar } from './components/WorkspaceBar';
import { HomePage } from './components/HomePage';
import { SubmittedProjectsPage } from './components/SubmittedProjectsPage';
import { DiscoverPage } from './components/DiscoverPage';
import { GitHubStarsPage } from './components/GitHubStarsPage';
import { SubmitProjectPage } from './components/SubmitProjectPage';
import { MakerDashboardPage } from './components/MakerDashboardPage';
import { AdminDashboardPage } from './components/AdminDashboardPage';
import { ProjectDetailModal } from './components/ProjectDetailModal';
import { EditProjectModal } from './components/EditProjectModal';
import { AuthErrorBanner } from './components/AuthErrorBanner';
import {
  AuthRequiredModal,
  type AuthRequiredPromptState,
} from './components/AuthRequiredModal';
import {
  CelebrationFireworksOverlay,
  type SubmissionCelebrationEvent,
} from './components/CelebrationFireworksOverlay';

const STORAGE_LANG_KEY = 'vibeatlas_lang_v1';
const STORAGE_THEME_KEY = 'vibeatlas_theme_v1';
const STORAGE_GH_CACHE_KEY = 'vibeatlas_gh_cache_v1';

function readGithubSessionCache(): Record<string, GitHubRepoMetadata> {
  try {
    const raw = sessionStorage.getItem(STORAGE_GH_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, GitHubRepoMetadata>) : {};
  } catch {
    return {};
  }
}

export default function App() {
  const initialRoute = useMemo(() => parseUrlState(window.location.search), []);

  const [language, setLanguage] = useState<AppLanguage>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LANG_KEY);
      if (saved === 'ko' || saved === 'en' || saved === 'zh' || saved === 'ja') {
        return saved;
      }
      return 'ko';
    } catch {
      return 'ko';
    }
  });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => readSoundPreference());

  const [activePage, setActivePage] = useState<ActivePage>(initialRoute.tab);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(initialRoute.projectSlug);
  const [filters, setFilters] = useState<SearchFilters>(initialRoute.filters);

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<ParsedAuthError | null>(null);

  const [firestoreProjects, setFirestoreProjects] = useState<CatalogProject[]>([]);
  const [githubSyncedMap, setGithubSyncedMap] = useState<Record<string, GitHubRepoMetadata>>(() =>
    readGithubSessionCache()
  );
  const [syncingProjectId, setSyncingProjectId] = useState<string | null>(null);
  const [editingProjectId, setEditingProjectId] = useState<string | null>(null);
  const [editSuccessMessage, setEditSuccessMessage] = useState<string | null>(null);
  const [snapshotRevision, setSnapshotRevision] = useState<number>(0);
  const [isLoadingCatalog] = useState<boolean>(false);
  const [celebrationEvent, setCelebrationEvent] = useState<SubmissionCelebrationEvent | null>(null);

  const [authGatePrompt, setAuthGatePrompt] = useState<AuthRequiredPromptState | null>(null);
  const [firestoreLikes, setFirestoreLikes] = useState<Set<string>>(new Set());
  const [firestoreBookmarks, setFirestoreBookmarks] = useState<Set<string>>(new Set());
  const [firestoreCommentLikes, setFirestoreCommentLikes] = useState<Set<string>>(new Set());
  const [optimisticLikes, setOptimisticLikes] = useState<Map<string, boolean>>(() => new Map());
  const [optimisticBookmarks, setOptimisticBookmarks] = useState<Map<string, boolean>>(
    () => new Map()
  );
  const [optimisticCommentLikes, setOptimisticCommentLikes] = useState<Map<string, boolean>>(
    () => new Map()
  );
  const [firestoreComments, setFirestoreComments] = useState<ProjectCommentRecord[]>([]);
  const [userReports, setUserReports] = useState<ProjectReportRecord[]>([]);
  const [userClaims, setUserClaims] = useState<OwnershipClaimRecord[]>([]);
  const [firestoreActivities, setFirestoreActivities] = useState<ProjectActivityRecord[]>([]);
  const [localActivities, setLocalActivities] = useState<ProjectActivityRecord[]>(() =>
    loadLocalProjectActivities()
  );
  const [webAppTop100Repos, setWebAppTop100Repos] = useState<GitHubRankedRepo[]>([]);
  const [webAppFetchedAt, setWebAppFetchedAt] = useState<string>('');
  const [webAppsLoading, setWebAppsLoading] = useState<boolean>(false);
  const [webAppsError, setWebAppsError] = useState<string | null>(null);
  const [webAppsFetched, setWebAppsFetched] = useState<boolean>(false);
  const [webAppTranslationsByLang, setWebAppTranslationsByLang] = useState<
    Partial<Record<AppLanguage, Record<number, string>>>
  >({});

  const [currentMemberRecord, setCurrentMemberRecord] = useState<MemberRecord | null>(null);
  const [allMembers, setAllMembers] = useState<MemberRecord[]>([]);
  const [allReports, setAllReports] = useState<ProjectReportRecord[]>([]);
  const [allClaims, setAllClaims] = useState<OwnershipClaimRecord[]>([]);
  const [firestoreVisitorSessions, setFirestoreVisitorSessions] = useState<VisitorSessionRecord[]>([]);
  const [serverVisitorSessions, setServerVisitorSessions] = useState<VisitorSessionRecord[]>([]);
  const [localVisitorSessions, setLocalVisitorSessions] = useState<VisitorSessionRecord[]>(() =>
    loadLocalVisitorSessions()
  );
  const [visitorLoading, setVisitorLoading] = useState<boolean>(false);

  const isAdmin = useMemo(
    () => isAdminUser(user, currentMemberRecord),
    [user, currentMemberRecord]
  );
  const memberSuspended = useMemo(
    () => !isAdmin && isMemberSuspended(currentMemberRecord),
    [isAdmin, currentMemberRecord]
  );
  const mergedVisitorSessions = useMemo(
    () =>
      mergeVisitorSessions(
        serverVisitorSessions,
        firestoreVisitorSessions,
        localVisitorSessions
      ),
    [serverVisitorSessions, firestoreVisitorSessions, localVisitorSessions]
  );

  // Theme & Language sync
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [darkMode]);

  useEffect(() => {
    saveSoundPreference(soundEnabled);
  }, [soundEnabled]);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      saveSoundPreference(next);
      if (next) {
        playUiSound('chime', { force: true });
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : language;
    try {
      localStorage.setItem(STORAGE_LANG_KEY, language);
    } catch {
      // ignore storage failure
    }
  }, [language]);

  useEffect(() => {
    try {
      sessionStorage.setItem(STORAGE_GH_CACHE_KEY, JSON.stringify(githubSyncedMap));
    } catch {
      // ignore storage failure
    }
  }, [githubSyncedMap]);

  useEffect(() => {
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === STAR_SNAPSHOTS_STORAGE_KEY) {
        setSnapshotRevision((v) => v + 1);
      }
      if (!ev.key || ev.key === LOCAL_ACTIVITY_STORAGE_KEY) {
        setLocalActivities(loadLocalProjectActivities());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Bidirectional URL synchronization
  useEffect(() => {
    const nextSearch = serializeUrlState({
      tab: activePage,
      projectSlug: selectedSlug,
      filters,
    });
    const nextUrl = `${window.location.pathname}${nextSearch}`;
    if (window.location.search !== nextSearch) {
      window.history.replaceState(null, '', nextUrl);
    }
  }, [activePage, selectedSlug, filters]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseUrlState(window.location.search);
      setActivePage(parsed.tab);
      setSelectedSlug(parsed.projectSlug);
      setFilters(parsed.filters);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Firebase Auth & Firestore subscriptions
  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      setAuthError(parseAuthError(err, { projectId: activeFirebaseProjectId }));
    });
    const unsubAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      if (currentUser) {
        setAuthError(null);
        void syncSignedInUserProfile(currentUser).catch((err) => {
          console.error('Failed syncing user profile:', err);
        });
      }
    });
    return () => unsubAuth();
  }, []);

  useEffect(() => {
    const unsubProjects = subscribeToFirestoreProjects(
      (list) => setFirestoreProjects(list),
      (err) => console.error('Firestore projects listener error:', err)
    );
    const unsubGlobalActivities = subscribeToGlobalProjectActivities(
      40,
      (list) => setFirestoreActivities(list),
      (err) => console.error('Firestore global activities listener error:', err)
    );
    const unsubComments = subscribeToProjectComments(
      (list) => setFirestoreComments(list),
      (err) => console.error('Firestore comments listener error:', err)
    );
    return () => {
      unsubProjects();
      unsubGlobalActivities();
      unsubComments();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setCurrentMemberRecord(null);
      setFirestoreLikes(new Set());
      setFirestoreBookmarks(new Set());
      setFirestoreCommentLikes(new Set());
      setOptimisticLikes(new Map());
      setOptimisticBookmarks(new Map());
      setOptimisticCommentLikes(new Map());
      setUserReports([]);
      setUserClaims([]);
      return;
    }
    setAuthGatePrompt(null);
    const unsubMember = subscribeToCurrentMemberRecord(user.uid, setCurrentMemberRecord);
    const unsubLikes = subscribeToUserLikes(user.uid, (nextLikes) => {
      setFirestoreLikes(nextLikes);
      setOptimisticLikes((prev) => {
        if (prev.size === 0) return prev;
        const next = new Map(prev);
        for (const [id, expected] of prev.entries()) {
          if (nextLikes.has(id) === expected) next.delete(id);
        }
        return next.size === prev.size ? prev : next;
      });
    });
    const unsubBookmarks = subscribeToUserBookmarks(user.uid, (nextBookmarks) => {
      setFirestoreBookmarks(nextBookmarks);
      setOptimisticBookmarks((prev) => {
        if (prev.size === 0) return prev;
        const next = new Map(prev);
        for (const [id, expected] of prev.entries()) {
          if (nextBookmarks.has(id) === expected) next.delete(id);
        }
        return next.size === prev.size ? prev : next;
      });
    });
    const unsubCommentLikes = subscribeToUserCommentLikes(user.uid, (nextCommentLikes) => {
      setFirestoreCommentLikes(nextCommentLikes);
      setOptimisticCommentLikes((prev) => {
        if (prev.size === 0) return prev;
        const next = new Map(prev);
        for (const [id, expected] of prev.entries()) {
          if (nextCommentLikes.has(id) === expected) next.delete(id);
        }
        return next.size === prev.size ? prev : next;
      });
    });
    const unsubReports = subscribeToUserReports(user.uid, setUserReports);
    const unsubClaims = subscribeToUserClaims(user.uid, setUserClaims);
    return () => {
      unsubMember();
      unsubLikes();
      unsubBookmarks();
      unsubCommentLikes();
      unsubReports();
      unsubClaims();
    };
  }, [user]);

  const lastTrackedVisitKeyRef = useRef<string>('');
  useEffect(() => {
    const uid = user?.uid || 'guest';
    const trackKey = `${activePage}::${uid}`;
    if (lastTrackedVisitKeyRef.current === trackKey) return;
    lastTrackedVisitKeyRef.current = trackKey;

    const payload = buildVisitorVisitPayload({
      page: activePage,
      language,
      uid: user?.uid,
    });
    setLocalVisitorSessions(recordVisitorSessionLocally(payload));
    void postVisitorHitToServer(payload);
    if (user && user.uid && user.emailVerified !== false) {
      void syncVisitorSessionToFirestore(user, payload);
    }
  }, [activePage, language, user]);

  const loadAdminServerAnalytics = useCallback(async () => {
    if (!user || !isAdmin) return;
    setVisitorLoading(true);
    try {
      const idToken = await user.getIdToken();
      const sessions = await fetchServerVisitorAnalytics(idToken);
      setServerVisitorSessions(sessions);
    } catch {
      // fallback to firestore + local analytics
    } finally {
      setVisitorLoading(false);
    }
  }, [user, isAdmin]);

  useEffect(() => {
    if (!user || !isAdmin) {
      setAllMembers([]);
      setAllReports([]);
      setAllClaims([]);
      setFirestoreVisitorSessions([]);
      setServerVisitorSessions([]);
      return;
    }
    const unsubMembers = subscribeToAllMembers(setAllMembers, (err) =>
      console.error('Admin members listener error:', err)
    );
    const unsubAllReports = subscribeToAllReports(setAllReports, (err) =>
      console.error('Admin reports listener error:', err)
    );
    const unsubAllClaims = subscribeToAllClaims(setAllClaims, (err) =>
      console.error('Admin claims listener error:', err)
    );
    const unsubVisitorSessions = subscribeToVisitorSessions(setFirestoreVisitorSessions, (err) =>
      console.error('Admin visitor sessions listener error:', err)
    );
    void loadAdminServerAnalytics();
    return () => {
      unsubMembers();
      unsubAllReports();
      unsubAllClaims();
      unsubVisitorSessions();
    };
  }, [user, isAdmin, loadAdminServerAnalytics]);

  useEffect(() => {
    if (isAdmin && activePage === 'admin') {
      void loadAdminServerAnalytics();
    }
  }, [isAdmin, activePage, loadAdminServerAnalytics]);

  const { likedIds: effectiveLikes, bookmarkedIds: effectiveBookmarks } = useMemo(
    () =>
      computeAuthenticatedEngagementSets({
        user,
        firestoreLikes,
        firestoreBookmarks,
        optimisticLikes,
        optimisticBookmarks,
      }),
    [user, firestoreLikes, firestoreBookmarks, optimisticLikes, optimisticBookmarks]
  );

  const effectiveLikedCommentIds = useMemo(
    () =>
      computeAuthenticatedCommentLikeSet({
        user,
        firestoreLikedCommentIds: firestoreCommentLikes,
        optimisticCommentLikes,
      }),
    [user, firestoreCommentLikes, optimisticCommentLikes]
  );

  const allProjects = useMemo<CatalogProject[]>(() => {
    const mergedBySlug = new Map<string, CatalogProject>();
    for (const seed of CURATED_SEED_PROJECTS) {
      const gh = seed.githubRepo ? githubSyncedMap[seed.githubRepo] : undefined;
      const resolvedLicense =
        gh && gh.license && gh.license !== 'Unknown' ? gh.license : seed.license;
      mergedBySlug.set(seed.slug, {
        ...seed,
        githubStars: gh ? gh.stars : seed.githubStars,
        githubForks: gh ? gh.forks : seed.githubForks,
        license: resolvedLicense,
        lastSyncedAt: gh ? gh.fetchedAt : seed.lastSyncedAt,
        likesCount: seed.likesCount + (user && effectiveLikes.has(seed.id) ? 1 : 0),
        bookmarksCount: seed.bookmarksCount + (user && effectiveBookmarks.has(seed.id) ? 1 : 0),
      });
    }
    for (const fsProj of firestoreProjects) {
      const gh = fsProj.githubRepo ? githubSyncedMap[fsProj.githubRepo] : undefined;
      const resolvedLicense =
        gh && gh.license && gh.license !== 'Unknown' ? gh.license : fsProj.license;
      mergedBySlug.set(fsProj.slug, {
        ...fsProj,
        githubStars: gh ? gh.stars : fsProj.githubStars,
        githubForks: gh ? gh.forks : fsProj.githubForks,
        license: resolvedLicense,
        lastSyncedAt: gh ? gh.fetchedAt : fsProj.lastSyncedAt,
      });
    }
    return Array.from(mergedBySlug.values());
  }, [firestoreProjects, githubSyncedMap, user, effectiveLikes, effectiveBookmarks]);

  const loadWebAppTop100 = useCallback(async (forceRefresh = false) => {
    setWebAppsLoading(true);
    setWebAppsError(null);
    try {
      const data = await fetchTopStarredRepos('web_apps', { forceRefresh });
      setWebAppTop100Repos(Array.isArray(data.items) ? data.items : []);
      setWebAppFetchedAt(data.fetchedAt || new Date().toISOString());
    } catch (err) {
      setWebAppsError(err instanceof Error ? err.message : 'Failed to load Web Apps Top 100');
    } finally {
      setWebAppsFetched(true);
      setWebAppsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (
      activePage === 'discover' &&
      filters.type === 'web_app' &&
      !webAppsFetched &&
      !webAppsLoading
    ) {
      void loadWebAppTop100(false);
    }
  }, [activePage, filters.type, webAppsFetched, webAppsLoading, loadWebAppTop100]);

  useEffect(() => {
    if (
      activePage !== 'discover' ||
      filters.type !== 'web_app' ||
      language === 'en' ||
      webAppTop100Repos.length === 0
    ) {
      return;
    }
    const cached = hydrateRepoTranslationsFromCache(webAppTop100Repos, language);
    const existing = { ...cached, ...(webAppTranslationsByLang[language] ?? {}) };
    if (Object.keys(cached).length > 0 && !webAppTranslationsByLang[language]) {
      setWebAppTranslationsByLang((prev) => ({ ...prev, [language]: existing }));
    }
    const pending = webAppTop100Repos
      .filter(
        (repo) =>
          repo.description &&
          needsDescriptionTranslation(repo.description, language) &&
          !existing[repo.id]
      )
      .map((repo) => ({ id: repo.id, text: repo.description }));
    if (pending.length === 0) return;

    let cancelled = false;
    const controller = new AbortController();
    const run = async () => {
      const batches = chunkTranslationItems(pending, 20);
      for (const batch of batches) {
        if (cancelled) break;
        const sourceById = new Map(batch.map((b) => [b.id, b.text]));
        try {
          const outcome = await translateRepoDescriptionsSafely({
            targetLanguage: language,
            items: batch,
            mode: 'fast',
            signal: controller.signal,
          });
          if (!outcome.ok) {
            if (
              outcome.errorCode === 'BACKEND_UNAVAILABLE' ||
              outcome.errorCode === 'MISSING_API_KEY' ||
              outcome.errorCode === 'API_KEY_INVALID' ||
              outcome.status === 400 ||
              outcome.status === 401 ||
              outcome.status === 403
            ) {
              break;
            }
            continue;
          }
          if (!cancelled && outcome.translations) {
            const entries: Array<[number, string]> = [];
            const cacheEntries: Array<{ sourceText: string; translatedText: string }> = [];
            for (const [k, v] of Object.entries(outcome.translations)) {
              const num = Number(k);
              if (Number.isFinite(num) && typeof v === 'string' && v.trim()) {
                const trimmed = v.trim();
                entries.push([num, trimmed]);
                const sourceText = sourceById.get(num);
                if (sourceText) cacheEntries.push({ sourceText, translatedText: trimmed });
              }
            }
            if (entries.length > 0) {
              saveRepoTranslationsToCache(cacheEntries, language);
              setWebAppTranslationsByLang((prev) => {
                const langMap = { ...(prev[language] ?? {}) };
                for (const [num, txt] of entries) langMap[num] = txt;
                return { ...prev, [language]: langMap };
              });
            }
          }
        } catch {
          // Non-fatal fallback to original English description
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activePage, filters.type, language, webAppTop100Repos, webAppTranslationsByLang]);

  const webAppTop100Projects = useMemo<CatalogProject[]>(() => {
    if (webAppTop100Repos.length === 0) return [];
    const activeLangTranslations =
      language === 'en' ? undefined : webAppTranslationsByLang[language];
    const mapped = mapWebAppReposToCatalogProjects(
      webAppTop100Repos,
      webAppFetchedAt,
      activeLangTranslations
    );
    return mapped.map((proj) => {
      const koMap = webAppTranslationsByLang.ko;
      const activeText = activeLangTranslations?.[Number(proj.id.replace('gh-webapp-', ''))];
      const koText = koMap?.[Number(proj.id.replace('gh-webapp-', ''))];
      const localized = activeText || koText || '';
      return {
        ...proj,
        taglineKo: localized || proj.taglineKo,
        descriptionKo: localized || proj.descriptionKo,
        tagline:
          language !== 'en' && activeText ? activeText : proj.tagline,
        description:
          language !== 'en' && activeText ? activeText : proj.description,
        likesCount: proj.likesCount + (user && effectiveLikes.has(proj.id) ? 1 : 0),
        bookmarksCount: proj.bookmarksCount + (user && effectiveBookmarks.has(proj.id) ? 1 : 0),
      };
    });
  }, [
    webAppTop100Repos,
    webAppFetchedAt,
    webAppTranslationsByLang,
    language,
    user,
    effectiveLikes,
    effectiveBookmarks,
  ]);

  const discoverProjects = useMemo(
    () =>
      filters.type === 'web_app'
        ? mergeWebAppTop100WithCatalog(allProjects, webAppTop100Projects)
        : allProjects,
    [filters.type, allProjects, webAppTop100Projects]
  );

  const selectedProject = useMemo(
    () =>
      selectedSlug
        ? allProjects.find((p) => p.slug === selectedSlug) ??
          webAppTop100Projects.find((p) => p.slug === selectedSlug) ??
          null
        : null,
    [selectedSlug, allProjects, webAppTop100Projects]
  );

  const handleSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(parseAuthError(err, { projectId: activeFirebaseProjectId }));
    }
  }, []);

  const handleRetryRedirectSignIn = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(parseAuthError(err, { projectId: activeFirebaseProjectId }));
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOut(auth);
  }, []);

  const handleToggleLike = useCallback(
    async (project: CatalogProject) => {
      const guard = resolveEngagementAuthGuard(user, 'like');
      if (!guard.allowed || !user) {
        playUiSound('tap');
        setAuthGatePrompt({ action: 'like', projectName: project.name });
        return;
      }
      if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
        playUiSound('tap');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const currentlyLiked = effectiveLikes.has(project.id);
      const nextLiked = !currentlyLiked;
      playUiSound(currentlyLiked ? 'tap' : 'pop');

      setOptimisticLikes((prev) => {
        const next = new Map(prev);
        next.set(project.id, nextLiked);
        return next;
      });

      const actorUid = user.uid;
      if (currentlyLiked) {
        setLocalActivities(
          removeLocalProjectActivity({ projectId: project.id, type: 'like', actorUid })
        );
      } else {
        setLocalActivities(
          recordLocalProjectActivity({
            id: `local_like_${project.id}_${actorUid}`,
            projectId: project.id,
            projectSlug: project.slug,
            actorUid,
            actorName: user.displayName || '',
            actorHandle: '',
            type: 'like',
            reportReason: '',
            createdAtIso: new Date().toISOString(),
          })
        );
      }

      try {
        await toggleFirestoreLike(user, project, currentlyLiked);
      } catch (err) {
        console.error('Failed syncing like to Firestore:', err);
        setOptimisticLikes((prev) => {
          const next = new Map(prev);
          next.delete(project.id);
          return next;
        });
      }
    },
    [effectiveLikes, user, currentMemberRecord]
  );

  const handleToggleBookmark = useCallback(
    async (project: CatalogProject) => {
      const guard = resolveEngagementAuthGuard(user, 'bookmark');
      if (!guard.allowed || !user) {
        playUiSound('tap');
        setAuthGatePrompt({ action: 'bookmark', projectName: project.name });
        return;
      }
      if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
        playUiSound('tap');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const currentlyBookmarked = effectiveBookmarks.has(project.id);
      const nextBookmarked = !currentlyBookmarked;
      playUiSound(currentlyBookmarked ? 'tap' : 'bookmark');

      setOptimisticBookmarks((prev) => {
        const next = new Map(prev);
        next.set(project.id, nextBookmarked);
        return next;
      });

      const actorUid = user.uid;
      if (currentlyBookmarked) {
        setLocalActivities(
          removeLocalProjectActivity({ projectId: project.id, type: 'bookmark', actorUid })
        );
      } else {
        setLocalActivities(
          recordLocalProjectActivity({
            id: `local_bookmark_${project.id}_${actorUid}`,
            projectId: project.id,
            projectSlug: project.slug,
            actorUid,
            actorName: user.displayName || '',
            actorHandle: '',
            type: 'bookmark',
            reportReason: '',
            createdAtIso: new Date().toISOString(),
          })
        );
      }

      try {
        await toggleFirestoreBookmark(user, project, currentlyBookmarked);
      } catch (err) {
        console.error('Failed syncing bookmark to Firestore:', err);
        setOptimisticBookmarks((prev) => {
          const next = new Map(prev);
          next.delete(project.id);
          return next;
        });
      }
    },
    [effectiveBookmarks, user, currentMemberRecord]
  );

  const handleCreateComment = useCallback(
    async (project: Pick<CatalogProject, 'id' | 'slug' | 'name'>, body: string) => {
      const guard = resolveEngagementAuthGuard(user, 'comment');
      if (!guard.allowed || !user) {
        playUiSound('tap');
        setAuthGatePrompt({ action: 'comment', projectName: project.name });
        return;
      }
      if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
        throw new Error(UI_STRINGS[language].authGate.suspendedTitle);
      }
      await createProjectCommentInFirestore(user, project, body);
    },
    [user, currentMemberRecord, language]
  );

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      if (!user) return;
      if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
        throw new Error(UI_STRINGS[language].authGate.suspendedTitle);
      }
      await deleteProjectCommentInFirestore(commentId);
    },
    [user, currentMemberRecord, language]
  );

  const handleToggleCommentLike = useCallback(
    async (comment: ProjectCommentRecord) => {
      const guard = resolveEngagementAuthGuard(user, 'comment_like');
      if (!guard.allowed || !user) {
        playUiSound('tap');
        const targetProj = allProjects.find((p) => p.id === comment.projectId);
        setAuthGatePrompt({
          action: 'comment_like',
          projectName: targetProj?.name,
        });
        return;
      }
      if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
        playUiSound('tap');
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      const currentlyLiked = effectiveLikedCommentIds.has(comment.id);
      const nextLiked = !currentlyLiked;
      playUiSound(currentlyLiked ? 'tap' : 'pop');

      setOptimisticCommentLikes((prev) => {
        const next = new Map(prev);
        next.set(comment.id, nextLiked);
        return next;
      });

      try {
        await toggleCommentLikeInFirestore(user, comment, currentlyLiked);
      } catch (err) {
        console.error('Failed syncing comment like to Firestore:', err);
        setOptimisticCommentLikes((prev) => {
          const next = new Map(prev);
          next.delete(comment.id);
          return next;
        });
      }
    },
    [user, currentMemberRecord, effectiveLikedCommentIds, allProjects]
  );

  const autoSyncedReposRef = useRef<Set<string>>(new Set());
  const [autoSyncingRepo, setAutoSyncingRepo] = useState<string | null>(null);

  const handleSyncSingleGithub = useCallback(
    async (project: CatalogProject) => {
      if (!project.githubRepo) return;
      setSyncingProjectId(project.id);
      try {
        const repo = await fetchGitHubRepoMetadata(project.githubRepo, { forceRefresh: true });
        recordStarSnapshot(project.githubRepo, repo.fetchedAt, repo.stars);
        setSnapshotRevision((v) => v + 1);
        setGithubSyncedMap((prev) => ({ ...prev, [project.githubRepo]: repo }));
        if (!project.isCuratedSeed && user && project.ownerUid === user.uid) {
          await updateProjectGitHubStats(project.id, repo.stars, repo.forks, repo.license);
        }
      } catch {
        // Non-fatal sync failure
      } finally {
        setSyncingProjectId(null);
      }
    },
    [user]
  );

  useEffect(() => {
    const repoSlug = selectedProject?.githubRepo?.trim();
    if (!repoSlug) return;
    const existingMeta = githubSyncedMap[repoSlug];
    if (
      existingMeta &&
      typeof existingMeta.openIssues === 'number' &&
      existingMeta.contributorsCount !== undefined &&
      existingMeta.languages !== undefined
    ) {
      return;
    }
    if (autoSyncedReposRef.current.has(repoSlug)) return;

    autoSyncedReposRef.current.add(repoSlug);
    const controller = new AbortController();
    setAutoSyncingRepo(repoSlug);

    void fetchGitHubRepoMetadata(repoSlug, { signal: controller.signal })
      .then((repo) => {
        if (controller.signal.aborted) return;
        recordStarSnapshot(repoSlug, repo.fetchedAt, repo.stars);
        setSnapshotRevision((v) => v + 1);
        setGithubSyncedMap((prev) => ({ ...prev, [repoSlug]: repo }));
      })
      .catch(() => {
        // Non-fatal auto-sync fallback (rate limit or offline)
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setAutoSyncingRepo((curr) => (curr === repoSlug ? null : curr));
        }
      });

    return () => {
      controller.abort();
      setAutoSyncingRepo((curr) => (curr === repoSlug ? null : curr));
    };
  }, [selectedProject?.githubRepo, githubSyncedMap]);

  const handleUpdateFilters = useCallback((patch: Partial<SearchFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleResetFilters = useCallback(() => {
    setFilters(DEFAULT_SEARCH_FILTERS);
  }, []);

  const handleSearchAndDiscover = useCallback((patch: Partial<SearchFilters>) => {
    setFilters({ ...DEFAULT_SEARCH_FILTERS, ...patch });
    setActivePage('discover');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleCreateProject = useCallback(
    async (
      payload: Omit<
        CatalogProject,
        'id' | 'ownerUid' | 'likesCount' | 'bookmarksCount' | 'createdAtIso' | 'updatedAtIso'
      >
    ) => {
      if (!user) throw new Error('Sign in required');
      if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
        throw new Error(UI_STRINGS[language].authGate.suspendedTitle);
      }
      await createFirestoreProject(user, payload);
      playUiSound('sparkle');
      setCelebrationEvent({
        id: Date.now(),
        projectName: payload.name,
      });
      setActivePage('projects');
      setSelectedSlug(payload.slug);
    },
    [user, currentMemberRecord, language]
  );

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const handleDevCelebrate = (ev: Event) => {
      const detail = (ev as CustomEvent<{ projectName?: string }>).detail;
      const projectName =
        typeof detail?.projectName === 'string' && detail.projectName.trim()
          ? detail.projectName.trim()
          : 'W-Vibe Launch Showcase';
      setCelebrationEvent({ id: Date.now(), projectName });
    };
    window.addEventListener('vibeatlas:celebrate-preview', handleDevCelebrate);
    return () => window.removeEventListener('vibeatlas:celebrate-preview', handleDevCelebrate);
  }, []);

  const editingProject = useMemo(
    () => (editingProjectId ? allProjects.find((p) => p.id === editingProjectId) ?? null : null),
    [allProjects, editingProjectId]
  );

  const editingPermission = useMemo(
    () => canUserEditProject(editingProject, user),
    [editingProject, user]
  );

  useEffect(() => {
    if (!editSuccessMessage) return;
    const timer = window.setTimeout(() => setEditSuccessMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [editSuccessMessage]);

  const handleOpenEditProject = useCallback(
    (project: CatalogProject) => {
      if (!canMemberPerformAction(user, currentMemberRecord).allowed) return;
      const permission = canUserEditProject(project, user);
      if (!permission.allowed) return;
      setEditSuccessMessage(null);
      setEditingProjectId(project.id);
    },
    [user, currentMemberRecord]
  );

  const handleSaveProjectUpdate = useCallback(
    async (project: CatalogProject, payload: FirestoreProjectUpdatePayload) => {
      if (!user) throw new Error('Sign in required');
      if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
        throw new Error(UI_STRINGS[language].authGate.suspendedTitle);
      }
      const permission = canUserEditProject(project, user);
      if (!permission.allowed) throw new Error('Unauthorized project edit');
      await updateProjectInFirestore(project.id, payload);
      playUiSound('sparkle');
      setEditSuccessMessage(
        `${UI_STRINGS[language].maker.editSuccessNotice} (${payload.name})`
      );
    },
    [user, currentMemberRecord, language]
  );

  const openDetailWithSound = useCallback((project: CatalogProject) => {
    playUiSound('chime');
    setSelectedSlug(project.slug);
  }, []);

  const footerCopy = UI_STRINGS[language].footer;

  return (
    <ErrorBoundary>
      <MotionConfig reducedMotion="user">
        <div
          id="top"
          className="flex min-h-screen flex-col bg-[#F7F9FC] text-slate-900 dark:bg-slate-950 dark:text-slate-100"
        >
          <TopNav
            language={language}
            activePage={activePage}
            projects={allProjects}
            isAdmin={isAdmin}
            onNavigate={(page) => {
              setActivePage(page);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSelectProject={openDetailWithSound}
            onSelectTag={(tag) => {
              setSelectedSlug(null);
              setFilters({ ...DEFAULT_SEARCH_FILTERS, tags: [tag], page: 1 });
              setActivePage('discover');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onSubmitSearch={(searchQuery) => {
              setSelectedSlug(null);
              handleSearchAndDiscover({ q: searchQuery, page: 1 });
            }}
          />

          <WorkspaceBar
            language={language}
            onLanguageChange={setLanguage}
            darkMode={darkMode}
            onToggleDarkMode={() => setDarkMode((prev) => !prev)}
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            user={user}
            authLoading={authLoading}
            bookmarkCount={effectiveBookmarks.size}
            onSignIn={() => void handleSignIn()}
            onSignOut={() => void handleSignOut()}
            onNavigate={setActivePage}
          />

          {memberSuspended && (
            <div
              role="alert"
              data-testid="member-suspended-banner"
              className="border-b border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900 sm:px-6 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <div className="mx-auto flex max-w-7xl flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <strong className="font-semibold">
                    {UI_STRINGS[language].authGate.suspendedTitle}
                  </strong>{' '}
                  <span className="text-rose-800 dark:text-rose-300">
                    {UI_STRINGS[language].authGate.suspendedBody}
                  </span>
                </div>
                {currentMemberRecord?.suspensionReason && (
                  <span className="shrink-0 font-medium text-rose-800 dark:text-rose-200">
                    {UI_STRINGS[language].authGate.suspendedReasonLabel}:{' '}
                    {currentMemberRecord.suspensionReason}
                  </span>
                )}
              </div>
            </div>
          )}

          {authError && (
            <AuthErrorBanner
              language={language}
              authError={authError}
              canUseRedirectFallback={canAttemptRedirectFallback()}
              onRetryRedirect={() => void handleRetryRedirectSignIn()}
              onDismiss={() => setAuthError(null)}
            />
          )}

          <main className="flex-1">
            {activePage === 'home' && (
              <HomePage
                language={language}
                projects={allProjects}
                likedIds={effectiveLikes}
                bookmarkedIds={effectiveBookmarks}
                user={user}
                userClaims={userClaims}
                firestoreActivities={firestoreActivities}
                recentActivities={localActivities}
                snapshotRevision={snapshotRevision}
                onOpenDetail={openDetailWithSound}
                onToggleLike={(p) => void handleToggleLike(p)}
                onToggleBookmark={(p) => void handleToggleBookmark(p)}
                onSearchAndDiscover={handleSearchAndDiscover}
                onNavigate={setActivePage}
                onSignIn={() => void handleSignIn()}
                onSubscribeNewsletter={async (email) => {
                  if (!user) throw new Error('Sign in required');
                  await subscribeNewsletterInFirestore(user, email, language);
                  playUiSound('sparkle');
                }}
              />
            )}

            {activePage === 'projects' && (
              <SubmittedProjectsPage
                language={language}
                projects={allProjects}
                likedIds={effectiveLikes}
                bookmarkedIds={effectiveBookmarks}
                authRequired={!user}
                user={user}
                isAdmin={isAdmin}
                userClaims={userClaims}
                recentActivities={localActivities}
                comments={firestoreComments}
                likedCommentIds={effectiveLikedCommentIds}
                firestoreLikedCommentIds={firestoreCommentLikes}
                optimisticCommentLikes={optimisticCommentLikes}
                snapshotRevision={snapshotRevision}
                onOpenDetail={openDetailWithSound}
                onToggleLike={(p) => void handleToggleLike(p)}
                onToggleBookmark={(p) => void handleToggleBookmark(p)}
                onCreateComment={handleCreateComment}
                onDeleteComment={handleDeleteComment}
                onToggleCommentLike={(cmt) => void handleToggleCommentLike(cmt)}
                onSignIn={() => void handleSignIn()}
                onRequireAuthForComment={(projectName) =>
                  setAuthGatePrompt({ action: 'comment', projectName })
                }
                onNavigate={setActivePage}
              />
            )}

            {activePage === 'discover' && (
              <DiscoverPage
                language={language}
                projects={discoverProjects}
                filters={filters}
                isLoading={isLoadingCatalog}
                isLoadingWebApps={webAppsLoading}
                webAppsError={webAppsError}
                onRetryWebApps={() => void loadWebAppTop100(true)}
                likedIds={effectiveLikes}
                bookmarkedIds={effectiveBookmarks}
                authRequired={!user}
                userClaims={userClaims}
                recentActivities={localActivities}
                snapshotRevision={snapshotRevision}
                onUpdateFilters={handleUpdateFilters}
                onResetFilters={handleResetFilters}
                onOpenDetail={openDetailWithSound}
                onToggleLike={(p) => void handleToggleLike(p)}
                onToggleBookmark={(p) => void handleToggleBookmark(p)}
                onNavigateSubmit={() => setActivePage('submit')}
              />
            )}

            {activePage === 'stars' && (
              <GitHubStarsPage
                language={language}
                catalogProjects={allProjects}
                onOpenDetail={openDetailWithSound}
              />
            )}

            {activePage === 'submit' && (
              <SubmitProjectPage
                language={language}
                user={user}
                onSignIn={() => void handleSignIn()}
                onCreateProject={handleCreateProject}
              />
            )}

            {activePage === 'maker' && (
              <MakerDashboardPage
                language={language}
                user={user}
                projects={allProjects}
                likedIds={effectiveLikes}
                bookmarkedIds={effectiveBookmarks}
                reports={userReports}
                claims={userClaims}
                recentActivities={localActivities}
                syncingProjectId={syncingProjectId}
                editSuccessMessage={editSuccessMessage}
                onSignIn={() => void handleSignIn()}
                onNavigate={setActivePage}
                onOpenDetail={openDetailWithSound}
                onEditProject={handleOpenEditProject}
                onToggleLike={(p) => void handleToggleLike(p)}
                onToggleBookmark={(p) => void handleToggleBookmark(p)}
                onSyncProject={(p) => void handleSyncSingleGithub(p)}
                onDeleteProject={deleteFirestoreProject}
              />
            )}

            {activePage === 'admin' && (
              <AdminDashboardPage
                language={language}
                user={user}
                isAdmin={isAdmin}
                members={allMembers}
                projects={allProjects}
                reports={allReports}
                claims={allClaims}
                visitorSessions={mergedVisitorSessions}
                visitorLoading={visitorLoading}
                onRefreshVisitors={() => void loadAdminServerAnalytics()}
                onNavigate={setActivePage}
                onOpenDetail={openDetailWithSound}
                onEditProject={handleOpenEditProject}
                onDeleteProject={deleteFirestoreProject}
                onUpdateProjectVerification={adminUpdateProjectVerification}
                onUpdateMemberStatus={(memberUid, status, reason) =>
                  adminUpdateMemberStatus(memberUid, status, reason, user?.email || '')
                }
                onDeleteMember={adminDeleteMember}
                onUpdateReportStatus={adminUpdateReportStatus}
                onResolveClaim={adminResolveClaim}
              />
            )}
          </main>

          <footer className="border-t border-slate-200/80 bg-white py-6 dark:border-slate-800/80 dark:bg-slate-950">
            <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:px-6 dark:text-slate-400">
              <p>{footerCopy.tagline}</p>
              <p>{footerCopy.transparencyNote}</p>
            </div>
          </footer>

          <ProjectDetailModal
            project={selectedProject}
            allProjects={allProjects}
            language={language}
            user={user}
            isLiked={selectedProject ? effectiveLikes.has(selectedProject.id) : false}
            isBookmarked={selectedProject ? effectiveBookmarks.has(selectedProject.id) : false}
            isSyncing={Boolean(selectedProject && syncingProjectId === selectedProject.id)}
            repoMetadata={
              selectedProject?.githubRepo ? githubSyncedMap[selectedProject.githubRepo] ?? null : null
            }
            isLoadingRepoMetadata={Boolean(
              selectedProject?.githubRepo && autoSyncingRepo === selectedProject.githubRepo
            )}
            snapshotRevision={snapshotRevision}
            isAdmin={isAdmin}
            comments={firestoreComments}
            likedCommentIds={effectiveLikedCommentIds}
            firestoreLikedCommentIds={firestoreCommentLikes}
            optimisticCommentLikes={optimisticCommentLikes}
            localActivities={localActivities}
            userReports={userReports}
            userClaims={userClaims}
            onClose={() => {
              playUiSound('close');
              setSelectedSlug(null);
            }}
            onSelectProject={openDetailWithSound}
            onToggleLike={(p) => void handleToggleLike(p)}
            onToggleBookmark={(p) => void handleToggleBookmark(p)}
            onCreateComment={handleCreateComment}
            onDeleteComment={handleDeleteComment}
            onToggleCommentLike={(cmt) => void handleToggleCommentLike(cmt)}
            onRequireAuthForComment={(projectName) =>
              setAuthGatePrompt({ action: 'comment', projectName })
            }
            onSyncSingleGithub={(p) => void handleSyncSingleGithub(p)}
            onEditProject={handleOpenEditProject}
            editSuccessMessage={editSuccessMessage}
            onSubmitReport={async (proj, reason, details) => {
              if (!user) throw new Error('Sign in required');
              if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
                throw new Error(UI_STRINGS[language].authGate.suspendedTitle);
              }
              await submitReportToFirestore(user, proj, reason, details);
              playUiSound('sparkle');
              setLocalActivities(
                recordLocalProjectActivity({
                  id: `local_report_${proj.id}_${Date.now()}`,
                  projectId: proj.id,
                  projectSlug: proj.slug,
                  actorUid: user.uid,
                  actorName: user.displayName || '',
                  actorHandle: '',
                  type: 'report',
                  reportReason: reason,
                  createdAtIso: new Date().toISOString(),
                })
              );
            }}
            onSubmitClaim={async (proj, method, proof) => {
              if (!user) throw new Error('Sign in required');
              if (!canMemberPerformAction(user, currentMemberRecord).allowed) {
                throw new Error(UI_STRINGS[language].authGate.suspendedTitle);
              }
              await submitOwnershipClaimToFirestore(user, proj, method, proof);
              playUiSound('sparkle');
            }}
            onSignIn={() => void handleSignIn()}
            onSelectTag={(tag) => {
              playUiSound('tap');
              setSelectedSlug(null);
              setFilters({ ...DEFAULT_SEARCH_FILTERS, tags: [tag], page: 1 });
              setActivePage('discover');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />

          <EditProjectModal
            project={editingPermission.allowed ? editingProject : null}
            language={language}
            permissionReason={editingPermission.reason}
            onClose={() => {
              playUiSound('close');
              setEditingProjectId(null);
            }}
            onSaveProject={handleSaveProjectUpdate}
          />

          <AuthRequiredModal
            prompt={authGatePrompt}
            language={language}
            onSignIn={() => void handleSignIn()}
            onClose={() => setAuthGatePrompt(null)}
          />

          <CelebrationFireworksOverlay
            event={celebrationEvent}
            language={language}
            onDismiss={() => setCelebrationEvent(null)}
          />
        </div>
      </MotionConfig>
    </ErrorBoundary>
  );
}
