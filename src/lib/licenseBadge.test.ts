import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyLicenseTone, formatLicenseBadgeLabel } from './licenseBadge';

test('formatLicenseBadgeLabel normalizes SPDX license identifiers into clean labels', () => {
  assert.equal(formatLicenseBadgeLabel('MIT'), 'MIT');
  assert.equal(formatLicenseBadgeLabel('Apache-2.0'), 'Apache 2.0');
  assert.equal(formatLicenseBadgeLabel('GPL-3.0-only'), 'GPL 3.0');
  assert.equal(formatLicenseBadgeLabel('BSD-3-Clause'), 'BSD 3-Clause');
  assert.equal(formatLicenseBadgeLabel('Proprietary'), 'Proprietary');
  assert.equal(formatLicenseBadgeLabel('Unknown'), null);
  assert.equal(formatLicenseBadgeLabel('NOASSERTION'), null);
  assert.equal(formatLicenseBadgeLabel(''), null);
  assert.equal(formatLicenseBadgeLabel(null), null);
});

test('classifyLicenseTone categorizes permissive, copyleft, proprietary, and neutral licenses', () => {
  assert.equal(classifyLicenseTone('MIT'), 'permissive');
  assert.equal(classifyLicenseTone('Apache-2.0'), 'permissive');
  assert.equal(classifyLicenseTone('GPL-3.0'), 'copyleft');
  assert.equal(classifyLicenseTone('Fair-Code'), 'copyleft');
  assert.equal(classifyLicenseTone('Proprietary'), 'proprietary');
  assert.equal(classifyLicenseTone('Unknown'), 'neutral');
});
