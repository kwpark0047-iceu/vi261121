import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chunkTranslationItems,
  classifyTranslationErrorCode,
  detectDescriptionLanguage,
  executeTranslationWithFallback,
  extractTranslationErrorDetails,
  hydrateRepoTranslationsFromCache,
  isRetryableTranslationError,
  needsDescriptionTranslation,
  parseTranslationBatchResponse,
  prioritizeTranslationItems,
  resolveDisplayedRepoDescription,
  saveRepoTranslationsToCache,
  summarizeDetectedDescriptionLanguages,
} from './repoDescriptionTranslator';

test('detectDescriptionLanguage accurately identifies ko, en, zh, ja, other, and unknown descriptions', () => {
  assert.equal(detectDescriptionLanguage(''), 'unknown');
  assert.equal(detectDescriptionLanguage('   :books: https://github.com/test/repo  '), 'unknown');
  assert.equal(
    detectDescriptionLanguage('Official TypeScript SDK for AI agents and MCP tools.'),
    'en'
  );
  assert.equal(
    detectDescriptionLanguage('AI 에이전트와 MCP 도구를 위한 공식 TypeScript SDK입니다.'),
    'ko'
  );
  assert.equal(
    detectDescriptionLanguage('AIエージェントとMCPツールのための公式TypeScript SDKです。'),
    'ja'
  );
  assert.equal(
    detectDescriptionLanguage('用于构建人工智能代理和工具链的开源框架。'),
    'zh'
  );
  assert.equal(
    detectDescriptionLanguage(':octocat: 分享 GitHub 上有趣、入门级的开源项目。Share interesting projects.'),
    'zh'
  );
  assert.equal(
    detectDescriptionLanguage('Un framework rápido para aplicaciones web modernas.'),
    'other'
  );
  assert.equal(
    detectDescriptionLanguage('Быстрый инструмент для разработчиков открытого ПО.'),
    'other'
  );
});

test('needsDescriptionTranslation detects script coverage for ko, en, zh, ja, and non-English European/Cyrillic text', () => {
  const englishDesc = 'Official TypeScript SDK for AI agents and MCP tools.';
  const koreanDesc = 'AI 에이전트와 MCP 도구를 위한 공식 TypeScript SDK입니다.';
  const japaneseDesc = 'AIエージェントとMCPツールのための公式TypeScript SDKです。';
  const chineseDesc = '用于构建人工智能代理和工具链的开源框架。';
  const spanishDesc = 'Un framework rápido para aplicaciones web modernas.';
  const russianDesc = 'Быстрый инструмент для разработчиков открытого ПО.';

  assert.equal(needsDescriptionTranslation('', 'ko'), false);
  assert.equal(needsDescriptionTranslation(englishDesc, 'en'), false);
  assert.equal(needsDescriptionTranslation(englishDesc, 'ko'), true);
  assert.equal(needsDescriptionTranslation(englishDesc, 'zh'), true);
  assert.equal(needsDescriptionTranslation(englishDesc, 'ja'), true);

  assert.equal(needsDescriptionTranslation(koreanDesc, 'ko'), false);
  assert.equal(needsDescriptionTranslation(koreanDesc, 'en'), true);

  assert.equal(needsDescriptionTranslation(japaneseDesc, 'ja'), false);
  assert.equal(needsDescriptionTranslation(japaneseDesc, 'zh'), true);

  assert.equal(needsDescriptionTranslation(chineseDesc, 'zh'), false);
  assert.equal(needsDescriptionTranslation(chineseDesc, 'ja'), true);
  assert.equal(needsDescriptionTranslation(chineseDesc, 'en'), true);

  assert.equal(needsDescriptionTranslation(spanishDesc, 'en'), true);
  assert.equal(needsDescriptionTranslation(russianDesc, 'en'), true);
});

test('summarizeDetectedDescriptionLanguages & prioritizeTranslationItems order and count accurately', () => {
  const summary = summarizeDetectedDescriptionLanguages([
    { description: 'Fast TypeScript web framework' },
    { description: '用于构建人工智能代理的开源框架' },
    { description: '한국어 설명입니다' },
    { description: '' },
  ]);
  assert.deepEqual(summary, {
    en: 1,
    zh: 1,
    ko: 1,
    ja: 0,
    other: 0,
    unknown: 1,
  });

  const ordered = prioritizeTranslationItems(
    [
      { id: 1, text: 'one' },
      { id: 2, text: 'two' },
      { id: 3, text: 'three' },
      { id: 4, text: 'four' },
    ],
    new Set([3, 1])
  );
  assert.deepEqual(
    ordered.map((x) => x.id),
    [1, 3, 2, 4]
  );
});

test('client translation cache hydrates and persists translations safely across reloads', () => {
  const mem = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => mem.get(key) ?? null,
    setItem: (key: string, value: string) => {
      mem.set(key, value);
    },
  };

  saveRepoTranslationsToCache(
    [
      { sourceText: 'Fast TypeScript web framework', translatedText: '빠른 TypeScript 웹 프레임워크' },
      { sourceText: 'Minimal MCP server SDK', translatedText: '경량 MCP 서버 SDK' },
    ],
    'ko',
    mockStorage
  );

  const hydratedKo = hydrateRepoTranslationsFromCache(
    [
      { id: 10, description: 'Fast TypeScript web framework' },
      { id: 20, description: 'Unseen description' },
      { id: 30, description: 'Minimal MCP server SDK' },
    ],
    'ko',
    mockStorage
  );
  assert.deepEqual(hydratedKo, {
    10: '빠른 TypeScript 웹 프레임워크',
    30: '경량 MCP 서버 SDK',
  });

  // Separate target languages do not collide
  const hydratedJa = hydrateRepoTranslationsFromCache(
    [{ id: 10, description: 'Fast TypeScript web framework' }],
    'ja',
    mockStorage
  );
  assert.deepEqual(hydratedJa, {});
});

test('chunkTranslationItems groups arrays into bounded batches safely', () => {
  const items = Array.from({ length: 6 }, (_, i) => i + 1);
  assert.deepEqual(chunkTranslationItems(items, 2), [
    [1, 2],
    [3, 4],
    [5, 6],
  ]);
  assert.deepEqual(chunkTranslationItems(items, 4), [
    [1, 2, 3, 4],
    [5, 6],
  ]);
  assert.deepEqual(chunkTranslationItems([], 25), []);
});

test('resolveDisplayedRepoDescription selects translated text when available and respects showOriginal', () => {
  const translatedResult = resolveDisplayedRepoDescription({
    repoId: 101,
    originalDescription: 'Command-line fuzzy finder',
    targetLanguage: 'ja',
    translationsMap: { 101: 'コマンドライン用ファジーファインダー' },
  });
  assert.deepEqual(translatedResult, {
    text: 'コマンドライン用ファジーファインダー',
    isTranslated: true,
    hasTranslation: true,
  });

  const originalToggleResult = resolveDisplayedRepoDescription({
    repoId: 101,
    originalDescription: 'Command-line fuzzy finder',
    targetLanguage: 'ja',
    translationsMap: { 101: 'コマンドライン用ファジーファインダー' },
    showOriginal: true,
  });
  assert.deepEqual(originalToggleResult, {
    text: 'Command-line fuzzy finder',
    isTranslated: false,
    hasTranslation: true,
  });

  const fallbackResult = resolveDisplayedRepoDescription({
    repoId: 202,
    originalDescription: 'Fast web framework',
    targetLanguage: 'zh',
    translationsMap: {},
  });
  assert.deepEqual(fallbackResult, {
    text: 'Fast web framework',
    isTranslated: false,
    hasTranslation: false,
  });
});

test('parseTranslationBatchResponse handles plain JSON, markdown code fences, and object wrappers', () => {
  assert.deepEqual(
    parseTranslationBatchResponse('[{"id":1,"translatedText":"빠른 UI 라이브러리"},{"id":"2","translatedText":""}]'),
    [{ id: '1', translatedText: '빠른 UI 라이브러리' }]
  );

  assert.deepEqual(
    parseTranslationBatchResponse('```json\n[{"id":"10","translatedText":"高速なフレームワーク"}]\n```'),
    [{ id: '10', translatedText: '高速なフレームワーク' }]
  );

  assert.deepEqual(
    parseTranslationBatchResponse('{"items":[{"id":"7","translatedText":"开源工具"}]}'),
    [{ id: '7', translatedText: '开源工具' }]
  );

  assert.deepEqual(parseTranslationBatchResponse(''), []);
});

test('extractTranslationErrorDetails, classifyTranslationErrorCode & isRetryableTranslationError distinguish transient 503/429 from auth 403', () => {
  const embedded503 = new Error('{"error":{"code":503,"message":"This model is currently experiencing high demand.","status":"UNAVAILABLE"}}');
  assert.equal(extractTranslationErrorDetails(embedded503).status, 503);
  assert.equal(isRetryableTranslationError(embedded503), true);

  const auth403 = Object.assign(new Error('PERMISSION_DENIED: Your API key was reported as leaked.'), { status: 403 });
  assert.equal(extractTranslationErrorDetails(auth403).status, 403);
  assert.equal(isRetryableTranslationError(auth403), false);
  assert.equal(classifyTranslationErrorCode(403, auth403.message), 'API_KEY_INVALID');

  const rateLimit429 = new Error('429 RESOURCE_EXHAUSTED');
  assert.equal(extractTranslationErrorDetails(rateLimit429).status, 429);
  assert.equal(isRetryableTranslationError(rateLimit429), true);
  assert.equal(classifyTranslationErrorCode(429, rateLimit429.message), 'RATE_LIMITED');
});

test('executeTranslationWithFallback retries transient 503 and falls back to secondary Gemini model', async () => {
  const visited: string[] = [];
  const result = await executeTranslationWithFallback({
    models: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
    maxRetriesPerModel: 1,
    baseDelayMs: 0,
    delayFn: async () => {},
    runAttempt: async (model, attempt) => {
      visited.push(`${model}:${attempt}`);
      if (model === 'gemini-3.1-flash-lite') {
        throw new Error('{"error":{"code":503,"status":"UNAVAILABLE"}}');
      }
      return [{ id: '1', translatedText: '성공' }];
    },
  });

  assert.equal(result.modelUsed, 'gemini-4-hydrogen');
  assert.deepEqual(result.value, [{ id: '1', translatedText: '성공' }]);
  assert.deepEqual(visited, [
    'gemini-3.1-flash-lite:0',
    'gemini-3.1-flash-lite:1',
    'gemini-4-hydrogen:0',
  ]);
});

test('executeTranslationWithFallback aborts immediately on non-retryable 403 error', async () => {
  const visited: string[] = [];
  await assert.rejects(
    () =>
      executeTranslationWithFallback({
        models: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
        maxRetriesPerModel: 2,
        baseDelayMs: 0,
        delayFn: async () => {},
        runAttempt: async (model, attempt) => {
          visited.push(`${model}:${attempt}`);
          throw Object.assign(new Error('API_KEY_INVALID'), { status: 403 });
        },
      }),
    /API_KEY_INVALID/
  );
  assert.deepEqual(visited, ['gemini-3.1-flash-lite:0']);
});
