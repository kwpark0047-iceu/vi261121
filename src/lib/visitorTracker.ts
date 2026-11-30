import type {
  ActivePage,
  AppLanguage,
  VisitorDeviceType,
  VisitorSessionRecord,
} from '../types/vibeatlas';

export const VISITOR_SESSION_STORAGE_KEY = 'wvibe_visitor_session_v1';
export const VISITOR_LOCAL_LOG_KEY = 'wvibe_visitor_local_sessions_v1';

export function detectDeviceType(userAgent: string, viewportWidth?: number): VisitorDeviceType {
  if (typeof viewportWidth === 'number' && viewportWidth > 0) {
    if (viewportWidth < 768) return 'mobile';
    if (viewportWidth < 1024) return 'tablet';
  }
  const ua = (userAgent || '').toLowerCase();
  if (/ipad|tablet/.test(ua)) return 'tablet';
  if (/mobi|android|iphone|ipod/.test(ua)) return 'mobile';
  return 'desktop';
}

export function sanitizeReferrerHost(referrer: string, currentHost = ''): string {
  const trimmed = (referrer || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!host || (currentHost && host === currentHost.toLowerCase())) {
      return '';
    }
    return host.slice(0, 120);
  } catch {
    return '';
  }
}

export function getOrCreateVisitorSessionId(dateKey = new Date().toISOString().slice(0, 10)): string {
  const prefix = `vs_${dateKey.replace(/-/g, '')}_`;
  try {
    const existing = sessionStorage.getItem(VISITOR_SESSION_STORAGE_KEY);
    if (existing && existing.startsWith(prefix) && /^[a-zA-Z0-9_-]{8,128}$/.test(existing)) {
      return existing;
    }
    const generated = `${prefix}${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
    sessionStorage.setItem(VISITOR_SESSION_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `${prefix}${Math.random().toString(36).slice(2, 10)}`;
  }
}

export interface VisitorVisitPayload {
  sessionId: string;
  dateKey: string;
  page: ActivePage;
  deviceType: VisitorDeviceType;
  language: AppLanguage;
  isAuthenticated: boolean;
  uid: string;
  referrerHost: string;
}

export function buildVisitorVisitPayload(params: {
  page: ActivePage;
  language: AppLanguage;
  uid?: string | null;
  nowMs?: number;
}): VisitorVisitPayload {
  const nowMs = params.nowMs ?? Date.now();
  const dateKey = new Date(nowMs).toISOString().slice(0, 10);
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const width = typeof window !== 'undefined' ? window.innerWidth : undefined;
  const referrer = typeof document !== 'undefined' ? document.referrer : '';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  return {
    sessionId: getOrCreateVisitorSessionId(dateKey),
    dateKey,
    page: params.page,
    deviceType: detectDeviceType(ua, width),
    language: params.language,
    isAuthenticated: Boolean(params.uid),
    uid: (params.uid || '').slice(0, 128),
    referrerHost: sanitizeReferrerHost(referrer, currentHost),
  };
}

export function recordVisitorSessionLocally(payload: VisitorVisitPayload, nowIso = new Date().toISOString()): VisitorSessionRecord[] {
  try {
    const raw = localStorage.getItem(VISITOR_LOCAL_LOG_KEY);
    const list: VisitorSessionRecord[] = raw ? (JSON.parse(raw) as VisitorSessionRecord[]) : [];
    const safeList = Array.isArray(list) ? list : [];
    const idx = safeList.findIndex((item) => item.sessionId === payload.sessionId);
    if (idx >= 0) {
      const existing = safeList[idx];
      const visitedPages = Array.from(new Set([...existing.visitedPages, payload.page])).slice(0, 10);
      safeList[idx] = {
        ...existing,
        uid: payload.uid || existing.uid,
        isAuthenticated: existing.isAuthenticated || payload.isAuthenticated,
        deviceType: payload.deviceType,
        language: payload.language,
        lastPage: payload.page,
        visitedPages,
        pageViews: Math.min(1000, (existing.pageViews || 1) + 1),
        updatedAtIso: nowIso,
      };
    } else {
      safeList.unshift({
        sessionId: payload.sessionId,
        dateKey: payload.dateKey,
        uid: payload.uid,
        isAuthenticated: payload.isAuthenticated,
        deviceType: payload.deviceType,
        language: payload.language,
        lastPage: payload.page,
        visitedPages: [payload.page],
        pageViews: 1,
        referrerHost: payload.referrerHost,
        createdAtIso: nowIso,
        updatedAtIso: nowIso,
      });
    }
    const trimmed = safeList.slice(0, 300);
    localStorage.setItem(VISITOR_LOCAL_LOG_KEY, JSON.stringify(trimmed));
    return trimmed;
  } catch {
    return [];
  }
}

export function loadLocalVisitorSessions(): VisitorSessionRecord[] {
  try {
    const raw = localStorage.getItem(VISITOR_LOCAL_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as VisitorSessionRecord[]) : [];
  } catch {
    return [];
  }
}

export async function postVisitorHitToServer(payload: VisitorVisitPayload): Promise<void> {
  try {
    await fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    });
  } catch {
    // Non-fatal fallback to local + Firestore tracking
  }
}

export async function fetchServerVisitorAnalytics(idToken: string): Promise<VisitorSessionRecord[]> {
  try {
    const resp = await fetch('/api/analytics/summary', {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { sessions?: VisitorSessionRecord[] };
    return Array.isArray(data.sessions) ? data.sessions : [];
  } catch {
    return [];
  }
}
