import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogProject } from '../types/vibeatlas.ts';
import {
  hasStaticLocalizedRepoDescription,
  resolveEffectiveRepoDescription,
} from './topRepoDescriptions.ts';

test('resolveEffectiveRepoDescription uses live translation first when available', () => {
  const result = resolveEffectiveRepoDescription({
    repo: {
      id: 1,
      fullName: 'codecrafters-io/build-your-own-x',
      description: 'Master programming by recreating your favorite technologies from scratch.',
    },
    targetLanguage: 'ko',
    translationsMap: { 1: '직접 기술을 구현하며 프로그래밍을 마스터하세요.' },
  });

  assert.equal(result.text, '직접 기술을 구현하며 프로그래밍을 마스터하세요.');
  assert.equal(result.isTranslated, true);
  assert.equal(result.hasTranslation, true);
  assert.equal(result.sourceKind, 'live_translation');
});

test('resolveEffectiveRepoDescription uses matched CatalogProject localized copy before fallback', () => {
  const matched = {
    id: 'p1',
    slug: 'custom-mcp',
    tagline: 'Custom English tagline',
    taglineKo: '커스텀 한국어 소개 문구입니다.',
    description: '',
    descriptionKo: '',
  } as CatalogProject;

  const result = resolveEffectiveRepoDescription({
    repo: {
      id: 2,
      fullName: 'custom/repo',
      description: 'Custom English description from GitHub',
    },
    targetLanguage: 'ko',
    matchedProject: matched,
  });

  assert.equal(result.text, '커스텀 한국어 소개 문구입니다.');
  assert.equal(result.isTranslated, true);
  assert.equal(result.sourceKind, 'catalog_localized');
});

test('resolveEffectiveRepoDescription provides curated ko/zh/ja descriptions for flagship repos and respects showOriginal', () => {
  const repo = {
    id: 3,
    fullName: 'public-apis/public-apis',
    description: 'A collective list of free APIs',
  };

  const ko = resolveEffectiveRepoDescription({ repo, targetLanguage: 'ko' });
  const zh = resolveEffectiveRepoDescription({ repo, targetLanguage: 'zh' });
  const ja = resolveEffectiveRepoDescription({ repo, targetLanguage: 'ja' });
  const en = resolveEffectiveRepoDescription({ repo, targetLanguage: 'en' });
  const originalToggle = resolveEffectiveRepoDescription({
    repo,
    targetLanguage: 'ko',
    showOriginal: true,
  });

  assert.equal(ko.isTranslated, true);
  assert.equal(ko.sourceKind, 'curated_localized');
  assert.match(ko.text, /무료 공개 API/);

  assert.equal(zh.isTranslated, true);
  assert.match(zh.text, /免费公共 API/);

  assert.equal(ja.isTranslated, true);
  assert.match(ja.text, /公開 API/);

  // English description in English UI does not get re-translated
  assert.equal(en.isTranslated, false);
  assert.equal(en.hasTranslation, false);
  assert.equal(en.text, repo.description);

  assert.equal(originalToggle.isTranslated, false);
  assert.equal(originalToggle.hasTranslation, true);
  assert.equal(originalToggle.text, repo.description);
  assert.equal(hasStaticLocalizedRepoDescription({ repo, targetLanguage: 'ko' }), true);
});
