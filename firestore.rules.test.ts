import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesSource = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules includes default deny safety net', () => {
  assert.match(rulesSource, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces verified users and immutable ownerUid on projects', () => {
  assert.match(rulesSource, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesSource, /incoming\(\)\.ownerUid == existing\(\)\.ownerUid/);
  assert.match(rulesSource, /incoming\(\)\.verificationStatus in \['unverified', 'pending'\]/);
});

test('firestore.rules restricts PII and list scraping', () => {
  assert.match(rulesSource, /match \/users\/\{userId\}\/private\/info/);
  assert.match(rulesSource, /allow list: if isSignedIn\(\) && \(resource\.data\.reporterUid == request\.auth\.uid \|\| isAdmin\(\)\)/);
  assert.match(rulesSource, /allow list: if isSignedIn\(\) && \(resource\.data\.claimantUid == request\.auth\.uid \|\| isAdmin\(\)\)/);
});

test('firestore.rules enforces atomic counter sync with existsAfter and getAfter', () => {
  assert.match(rulesSource, /existsAfter\(/);
  assert.match(rulesSource, /getAfter\(/);
});

test('firestore.rules validates PII-free ProjectActivity records and restricts actor spoofing', () => {
  assert.match(rulesSource, /function isValidProjectActivity\(data\)/);
  assert.match(rulesSource, /match \/projectActivities\/\{activityId\}/);
  assert.match(rulesSource, /incoming\(\)\.actorUid == request\.auth\.uid/);
  assert.match(rulesSource, /existing\(\)\.type in \['like', 'bookmark'\]/);
});

test('firestore.rules validates ProjectMilestone creator logs and enforces project ownership or admin', () => {
  assert.match(rulesSource, /function isValidProjectMilestone\(data\)/);
  assert.match(rulesSource, /match \/projectMilestones\/\{milestoneId\}/);
  assert.match(rulesSource, /incoming\(\)\.authorUid == request\.auth\.uid/);
  assert.match(rulesSource, /data\.ownerUid == request\.auth\.uid/);
  assert.match(rulesSource, /allow update: if false;/);
});

test('firestore.rules supports mobile_app contentType and validates optional mobileConfig strictly', () => {
  assert.match(rulesSource, /'mobile_app'/);
  assert.match(rulesSource, /function isValidMobileConfig\(cfg\)/);
  assert.match(rulesSource, /function isValidMobilePlatforms\(arr\)/);
  assert.match(rulesSource, /\(!\('mobileConfig' in data\) \|\| isValidMobileConfig\(data\.mobileConfig\)\)/);
  assert.match(rulesSource, /'mobileConfig', 'updatedAt'/);
});

test('firestore.rules enforces verified user ownership and strict schema for user likes and bookmarks', () => {
  assert.match(rulesSource, /function isValidUserLike\(data, userId, projectId\)/);
  assert.match(rulesSource, /match \/users\/\{userId\}\/likes\/\{projectId\}/);
  assert.match(rulesSource, /match \/users\/\{userId\}\/bookmarks\/\{projectId\}/);
  assert.match(rulesSource, /isValidUserLike\(incoming\(\), userId, projectId\)/);
  assert.match(rulesSource, /isValidBookmark\(incoming\(\), userId, projectId\)/);
  assert.match(rulesSource, /allow list: if isSignedIn\(\) && \(resource\.data\.userId == request\.auth\.uid \|\| isAdmin\(\)\);/);
});

test('firestore.rules fixes kwpark0047@gmail.com as admin and enforces suspension and memberDirectory/visitorSessions rules', () => {
  assert.match(rulesSource, /request\.auth\.token\.email == 'kwpark0047@gmail\.com'/);
  assert.doesNotMatch(rulesSource, /kwpark0047@iceu\.kr/);
  assert.match(rulesSource, /function isNotSuspended\(\)/);
  assert.match(rulesSource, /function isValidMemberRecord\(data, userId\)/);
  assert.match(rulesSource, /match \/memberDirectory\/\{userId\}/);
  assert.match(rulesSource, /allow list: if isAdmin\(\);/);
  assert.match(rulesSource, /function isValidVisitorSession\(data, sessionId\)/);
  assert.match(rulesSource, /match \/visitorSessions\/\{sessionId\}/);
  assert.match(rulesSource, /allow list: if isSignedIn\(\) && \(resource\.data\.uid == request\.auth\.uid \|\| isAdmin\(\)\);/);
});

test('firestore.rules validates ProjectComment, atomic comment likes, and user commentLikes ownership', () => {
  assert.match(rulesSource, /function isValidProjectComment\(data\)/);
  assert.match(rulesSource, /function isValidCommentLike\(data, commentId, userId\)/);
  assert.match(rulesSource, /function isValidUserCommentLike\(data, userId, commentId\)/);
  assert.match(rulesSource, /match \/projectComments\/\{commentId\}/);
  assert.match(rulesSource, /incoming\(\)\.likesCount == 0/);
  assert.match(rulesSource, /existsAfter\(\/databases\/\$\(database\)\/documents\/projectComments\/\$\(commentId\)\/likes\/\$\(request\.auth\.uid\)\)/);
  assert.match(rulesSource, /getAfter\(\/databases\/\$\(database\)\/documents\/projectComments\/\$\(commentId\)\)\.data\.likesCount ==\s*get\(\/databases\/\$\(database\)\/documents\/projectComments\/\$\(commentId\)\)\.data\.likesCount \+ 1/);
  assert.match(rulesSource, /match \/users\/\{userId\}\/commentLikes\/\{commentId\}/);
});
