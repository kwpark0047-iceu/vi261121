import type { AppLanguage } from '../types/vibeatlas';

export type DetectedDescriptionLanguage = 'ko' | 'en' | 'zh' | 'ja' | 'other' | 'unknown';
export type TranslationSpeedMode = 'fast' | 'standard';
export type TranslationErrorCode =
  | 'MISSING_API_KEY'
  | 'API_KEY_INVALID'
  | 'RATE_LIMITED'
  | 'BACKEND_UNAVAILABLE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'UPSTREAM_ERROR';

const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/g;
const KANA_RE = /[\u3040-\u309F\u30A0-\u30FF\u31F0-\u31FF]/g;
const HAN_RE = /[\u4E00-\u9FFF\u3400-\u4DBF]/g;
const OTHER_NON_LATIN_RE =
  /[\u0400-\u04FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u0370-\u03FF\u0590-\u05FF\u1E00-\u1EFF]/g;
const LATIN_EXTENDED_RE = /[À-ÖØ-öø-ÿ]/g;
const ASCII_LATIN_WORD_RE = /\b[a-z]{2,}\b/g;

const NON_ENGLISH_LATIN_MARKERS = new Set([
  'para',
  'con',
  'una',
  'los',
  'las',
  'del',
  'sobre',
  'herramienta',
  'aplicaciones',
  'pour',
  'avec',
  'dans',
  'les',
  'des',
  'une',
  'sur',
  'outil',
  'für',
  'und',
  'mit',
  'der',
  'die',
  'das',
  'ein',
  'eine',
  'werkzeug',
  'não',
  'uma',
  'dos',
  'como',
  'ferramenta',
]);

const ENGLISH_LATIN_MARKERS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'your',
  'this',
  'that',
  'into',
  'using',
  'based',
  'built',
  'open',
  'source',
]);

const CLIENT_TRANSLATION_STORAGE_KEY = 'vibeatlas:desc_translations:v1';
const MAX_CLIENT_TRANSLATION_ENTRIES = 1500;

function stripMarkupAndShortcodes(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/:[a-z0-9_+-]+:/gi, ' ')
    .trim();
}

/**
 * Detects the dominant source language of a GitHub repository description.
 */
export function detectDescriptionLanguage(text: string): DetectedDescriptionLanguage {
  const cleaned = stripMarkupAndShortcodes(text || '');
  if (!cleaned) return 'unknown';

  const hangulCount = (cleaned.match(HANGUL_RE) ?? []).length;
  const kanaCount = (cleaned.match(KANA_RE) ?? []).length;
  const hanCount = (cleaned.match(HAN_RE) ?? []).length;
  const otherNonLatinCount = (cleaned.match(OTHER_NON_LATIN_RE) ?? []).length;
  const latinExtendedCount = (cleaned.match(LATIN_EXTENDED_RE) ?? []).length;

  if (hangulCount >= 2 && hangulCount >= kanaCount) {
    return 'ko';
  }
  if (kanaCount >= 1) {
    return 'ja';
  }
  if (hanCount >= 2 && hangulCount === 0 && kanaCount === 0) {
    return 'zh';
  }
  if (otherNonLatinCount >= 2) {
    return 'other';
  }

  const lowerWords = cleaned.toLowerCase().match(ASCII_LATIN_WORD_RE) ?? [];
  let nonEnglishHits = 0;
  let englishHits = 0;
  for (const word of lowerWords) {
    if (NON_ENGLISH_LATIN_MARKERS.has(word)) nonEnglishHits += 1;
    if (ENGLISH_LATIN_MARKERS.has(word)) englishHits += 1;
  }

  if (latinExtendedCount >= 1 && (englishHits === 0 || nonEnglishHits >= englishHits)) {
    return 'other';
  }
  if (nonEnglishHits >= 2 && nonEnglishHits > englishHits) {
    return 'other';
  }

  if (lowerWords.length > 0 || /[A-Za-z]/.test(cleaned)) {
    return 'en';
  }

  if (hangulCount === 1) return 'ko';
  if (hanCount === 1) return 'zh';
  if (otherNonLatinCount === 1) return 'other';

  return 'unknown';
}

/**
 * Determines whether a GitHub repository description needs translation into `targetLanguage`.
 * Avoids redundant API calls when text is already written in the target language.
 */
export function needsDescriptionTranslation(text: string, targetLanguage: AppLanguage): boolean {
  const detected = detectDescriptionLanguage(text);
  if (detected === 'unknown') return false;
  return detected !== targetLanguage;
}

export function summarizeDetectedDescriptionLanguages(
  items: ReadonlyArray<{ description?: string }>
): Record<DetectedDescriptionLanguage, number> {
  const summary: Record<DetectedDescriptionLanguage, number> = {
    en: 0,
    ko: 0,
    zh: 0,
    ja: 0,
    other: 0,
    unknown: 0,
  };
  for (const item of items) {
    const lang = detectDescriptionLanguage(item.description || '');
    summary[lang] += 1;
  }
  return summary;
}

export function prioritizeTranslationItems<T extends { id: number }>(
  items: ReadonlyArray<T>,
  priorityIds?: ReadonlySet<number>
): T[] {
  if (!priorityIds || priorityIds.size === 0) return [...items];
  const prioritized: T[] = [];
  const rest: T[] = [];
  for (const item of items) {
    if (priorityIds.has(item.id)) {
      prioritized.push(item);
    } else {
      rest.push(item);
    }
  }
  return [...prioritized, ...rest];
}

function hashTextFnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildClientTranslationCacheKey(
  targetLanguage: AppLanguage,
  sourceText: string
): string {
  const normalized = sourceText.trim();
  return `${targetLanguage}:${hashTextFnv1a(normalized)}:${normalized.length}`;
}

interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function getDefaultStorage(override?: StorageLike | null): StorageLike | null {
  if (override !== undefined) return override;
  if (typeof globalThis === 'undefined') return null;
  try {
    const storage = (globalThis as { localStorage?: StorageLike }).localStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

function readClientTranslationStore(storage: StorageLike | null): Record<string, string> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(CLIENT_TRANSLATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        clean[k] = v.trim();
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function hydrateRepoTranslationsFromCache(
  items: ReadonlyArray<{ id: number; description?: string; text?: string }>,
  targetLanguage: AppLanguage,
  storageOverride?: StorageLike | null
): Record<number, string> {
  const storage = getDefaultStorage(storageOverride);
  const store = readClientTranslationStore(storage);
  if (Object.keys(store).length === 0) return {};

  const result: Record<number, string> = {};
  for (const item of items) {
    const sourceText = (item.description ?? item.text ?? '').trim();
    if (!sourceText) continue;
    const key = buildClientTranslationCacheKey(targetLanguage, sourceText);
    const cached = store[key];
    if (cached && cached !== sourceText) {
      result[item.id] = cached;
    }
  }
  return result;
}

export function saveRepoTranslationsToCache(
  entries: ReadonlyArray<{ sourceText: string; translatedText: string }>,
  targetLanguage: AppLanguage,
  storageOverride?: StorageLike | null
): void {
  if (entries.length === 0) return;
  const storage = getDefaultStorage(storageOverride);
  if (!storage) return;

  try {
    const store = readClientTranslationStore(storage);
    for (const entry of entries) {
      const source = entry.sourceText.trim();
      const translated = entry.translatedText.trim();
      if (!source || !translated) continue;
      const key = buildClientTranslationCacheKey(targetLanguage, source);
      // Delete and re-insert to keep LRU ordering fresh
      if (key in store) {
        delete store[key];
      }
      store[key] = translated;
    }

    const allEntries = Object.entries(store);
    const bounded =
      allEntries.length > MAX_CLIENT_TRANSLATION_ENTRIES
        ? allEntries.slice(allEntries.length - MAX_CLIENT_TRANSLATION_ENTRIES)
        : allEntries;
    storage.setItem(CLIENT_TRANSLATION_STORAGE_KEY, JSON.stringify(Object.fromEntries(bounded)));
  } catch {
    // Non-fatal if storage quota exceeded or restricted
  }
}

export function chunkTranslationItems<T>(
  items: ReadonlyArray<T>,
  batchSize: number = 25
): T[][] {
  const size = Math.max(1, Math.floor(batchSize));
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function resolveDisplayedRepoDescription(params: {
  repoId: number;
  originalDescription: string;
  targetLanguage: AppLanguage;
  translationsMap?: Readonly<Record<number, string>>;
  showOriginal?: boolean;
}): { text: string; isTranslated: boolean; hasTranslation: boolean } {
  const original = params.originalDescription || '';
  const translated = params.translationsMap?.[params.repoId]?.trim() || '';
  const hasTranslation = Boolean(translated) && translated !== original.trim();

  if (!hasTranslation || params.showOriginal) {
    return {
      text: original,
      isTranslated: false,
      hasTranslation,
    };
  }

  return {
    text: translated,
    isTranslated: true,
    hasTranslation: true,
  };
}

export interface ParsedTranslationRow {
  id: string;
  translatedText: string;
}

/**
 * Parses Gemini structured JSON batch output, stripping optional markdown code fences.
 */
export function parseTranslationBatchResponse(rawText: string | undefined): ParsedTranslationRow[] {
  const cleaned = (rawText ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return [];

  const parsed = JSON.parse(cleaned) as unknown;
  const rows: unknown[] = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown[] }).items)
      ? (parsed as { items: unknown[] }).items
      : [];

  const normalized: ParsedTranslationRow[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const rec = row as Record<string, unknown>;
    const id =
      typeof rec.id === 'string' || typeof rec.id === 'number' ? String(rec.id).trim() : '';
    const translatedText =
      typeof rec.translatedText === 'string' ? rec.translatedText.trim() : '';
    if (id && translatedText) {
      normalized.push({ id, translatedText });
    }
  }
  return normalized;
}

export function extractTranslationErrorDetails(err: unknown): {
  status: number;
  message: string;
} {
  const rawMessage = err instanceof Error ? err.message : String(err || 'Translation request failed.');
  const rawStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : typeof (err as { code?: unknown })?.code === 'number'
        ? (err as { code: number }).code
        : NaN;

  if (Number.isFinite(rawStatus) && rawStatus >= 400 && rawStatus < 600) {
    return { status: rawStatus, message: rawMessage };
  }

  const embeddedCodeMatch = rawMessage.match(/"code"\s*:\s*(\d{3})/);
  if (embeddedCodeMatch) {
    const parsedCode = Number(embeddedCodeMatch[1]);
    if (parsedCode >= 400 && parsedCode < 600) {
      return { status: parsedCode, message: rawMessage };
    }
  }

  if (/RESOURCE_EXHAUSTED|\b429\b/i.test(rawMessage)) {
    return { status: 429, message: rawMessage };
  }
  if (/UNAVAILABLE|\b503\b|high demand/i.test(rawMessage)) {
    return { status: 503, message: rawMessage };
  }
  if (/TIMEOUT|timed out|AbortError|ETIMEDOUT/i.test(rawMessage)) {
    return { status: 504, message: rawMessage };
  }

  return { status: 502, message: rawMessage };
}

export function classifyTranslationErrorCode(
  status: number,
  message: string,
  explicitCode?: string
): TranslationErrorCode {
  if (explicitCode === 'MISSING_API_KEY') return 'MISSING_API_KEY';
  if (explicitCode === 'BACKEND_UNAVAILABLE') return 'BACKEND_UNAVAILABLE';
  if (explicitCode === 'API_KEY_INVALID') return 'API_KEY_INVALID';
  if (explicitCode === 'RATE_LIMITED') return 'RATE_LIMITED';

  if (
    status === 401 ||
    status === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|reported as leaked|API key/i.test(message)
  ) {
    return 'API_KEY_INVALID';
  }
  if (status === 429 || /RESOURCE_EXHAUSTED/i.test(message)) {
    return 'RATE_LIMITED';
  }
  if (status === 504 || status === 408 || /TIMEOUT|timed out|AbortError/i.test(message)) {
    return 'TIMEOUT';
  }
  if (status === 0) {
    return 'NETWORK_ERROR';
  }
  return 'UPSTREAM_ERROR';
}

export function isRetryableTranslationError(err: unknown): boolean {
  const { status, message } = extractTranslationErrorDetails(err);
  if (/PERMISSION_DENIED|API_KEY_INVALID|reported as leaked/i.test(message)) {
    return false;
  }
  if (status === 408 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  return /UNAVAILABLE|RESOURCE_EXHAUSTED|high demand|overloaded|timed out|ETIMEDOUT|ECONNRESET|fetch failed|AbortError/i.test(
    message
  );
}

export interface TranslationExecutionResult<T> {
  value: T;
  modelUsed: string;
}

/**
 * Executes a translation call across prioritized Gemini models with exponential backoff on transient failures.
 */
export async function executeTranslationWithFallback<T>(params: {
  models: ReadonlyArray<string>;
  runAttempt: (model: string, attemptIndex: number) => Promise<T>;
  maxRetriesPerModel?: number;
  baseDelayMs?: number;
  delayFn?: (ms: number) => Promise<void>;
}): Promise<TranslationExecutionResult<T>> {
  const {
    models,
    runAttempt,
    maxRetriesPerModel = 1,
    baseDelayMs = 350,
    delayFn = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  } = params;

  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 0; attempt <= maxRetriesPerModel; attempt += 1) {
      try {
        const value = await runAttempt(model, attempt);
        return { value, modelUsed: model };
      } catch (err) {
        lastError = err;
        const retryable = isRetryableTranslationError(err);
        if (!retryable) {
          throw err;
        }
        if (attempt < maxRetriesPerModel) {
          const waitMs = Math.max(0, baseDelayMs * Math.pow(2, attempt));
          if (waitMs > 0) {
            await delayFn(waitMs);
          }
        }
      }
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All translation model attempts failed.');
}
