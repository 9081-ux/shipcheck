// ShipCheck — config sanitising + history tests.
// Run: node --test test/config.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  configKey,
  historyKey,
  sanitizeConfig,
  makeSnapshot,
  appendSnapshot,
} from '../src/config.js';
import { DEFAULT_CONFIG } from '../src/scoring.js';

test('storage keys are namespaced per project/version', () => {
  assert.equal(configKey('SHIP'), 'shipcheck:config:SHIP');
  assert.equal(historyKey('SHIP', '10001'), 'shipcheck:history:SHIP:10001');
});

test('sanitizeConfig returns defaults for empty input', () => {
  assert.deepEqual(sanitizeConfig(null), {
    ...DEFAULT_CONFIG,
    reviewStatusNames: null,
    storyPointsFieldId: null,
  });
  assert.deepEqual(sanitizeConfig('junk'), sanitizeConfig(null));
});

test('sanitizeConfig merges known keys and clamps numbers', () => {
  const cfg = sanitizeConfig({
    weights: { blockers: 50, assignment: -5, nonsense: 99 },
    staleDays: 500,
    reviewStaleDays: 0,
    bands: { go: 50, caution: 80 }, // caution >= go: forced below go
  });
  assert.equal(cfg.weights.blockers, 50);
  assert.equal(cfg.weights.assignment, 0); // clamped
  assert.equal(cfg.weights.review, 20); // untouched default
  assert.equal(cfg.staleDays, 365); // clamped to max
  assert.equal(cfg.reviewStaleDays, 1); // clamped to min
  assert.equal(cfg.bands.go, 50);
  assert.equal(cfg.bands.caution, 49);
});

test('sanitizeConfig validates reviewStatusNames and story points field', () => {
  const cfg = sanitizeConfig({
    reviewStatusNames: ['In Review', '  ', 'QA'],
    storyPointsFieldId: 'customfield_10016',
  });
  assert.deepEqual(cfg.reviewStatusNames, ['In Review', 'QA']);
  assert.equal(cfg.storyPointsFieldId, 'customfield_10016');

  const bad = sanitizeConfig({
    reviewStatusNames: 'In Review', // not an array
    storyPointsFieldId: 'customfield_abc',
  });
  assert.equal(bad.reviewStatusNames, null);
  assert.equal(bad.storyPointsFieldId, null);
});

test('makeSnapshot captures the scoring result', () => {
  const snap = makeSnapshot(
    { score: 72, verdict: 'CAUTION', deductions: 28, partialData: false, counts: { blockers: 2 } },
    { id: '10001', name: '1.0' },
  );
  assert.equal(snap.score, 72);
  assert.equal(snap.verdict, 'CAUTION');
  assert.equal(snap.versionName, '1.0');
  assert.ok(snap.scoredAt);
});

test('appendSnapshot caps history at 20, newest last', () => {
  let list = [];
  for (let i = 0; i < 25; i++) list = appendSnapshot(list, { n: i });
  assert.equal(list.length, 20);
  assert.equal(list[0].n, 5);
  assert.equal(list[19].n, 24);
});
