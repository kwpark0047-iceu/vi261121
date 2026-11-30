import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVisitorVisitPayload,
  detectDeviceType,
  sanitizeReferrerHost,
} from './visitorTracker';

test('detectDeviceType classifies viewport widths and user agents accurately', () => {
  assert.equal(detectDeviceType('Mozilla/5.0', 375), 'mobile');
  assert.equal(detectDeviceType('Mozilla/5.0', 820), 'tablet');
  assert.equal(detectDeviceType('Mozilla/5.0', 1440), 'desktop');
  assert.equal(detectDeviceType('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', undefined), 'mobile');
  assert.equal(detectDeviceType('Mozilla/5.0 (iPad; CPU OS 17_0)', undefined), 'tablet');
});

test('sanitizeReferrerHost strips self-referrals and extracts clean external hostnames', () => {
  assert.equal(sanitizeReferrerHost('https://www.google.com/search?q=wvibe', 'localhost'), 'www.google.com');
  assert.equal(sanitizeReferrerHost('https://localhost:3000/?tab=home', 'localhost'), '');
  assert.equal(sanitizeReferrerHost('not-a-url', 'localhost'), '');
  assert.equal(sanitizeReferrerHost('', 'localhost'), '');
});

test('buildVisitorVisitPayload produces valid session ID and dateKey in non-DOM test environments', () => {
  const payload = buildVisitorVisitPayload({
    page: 'projects',
    language: 'ko',
    uid: 'user_abc',
    nowMs: Date.parse('2026-11-30T05:00:00.000Z'),
  });
  assert.equal(payload.dateKey, '2026-11-30');
  assert.equal(payload.page, 'projects');
  assert.equal(payload.language, 'ko');
  assert.equal(payload.isAuthenticated, true);
  assert.equal(payload.uid, 'user_abc');
  assert.match(payload.sessionId, /^vs_20261130_/);
});
