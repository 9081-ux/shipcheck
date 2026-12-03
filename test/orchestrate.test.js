// ShipCheck — orchestration tests: raw Jira/Confluence data -> engine.
// Run: node --test test/orchestrate.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreFromRaw, linkedPageIds } from '../src/orchestrate.js';
import { sanitizeConfig } from '../src/config.js';

const NOW = '2026-12-03T00:00:00.000Z';
const SITE = 'https://huangjun9081.atlassian.net';

function rawIssue(key, fields = {}) {
  return {
    key,
    fields: {
      summary: key,
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate', name: 'In Progress' } },
      priority: { name: 'Medium' },
      assignee: { accountId: 'user-1' },
      duedate: null,
      timeestimate: 3600,
      issuelinks: [],
      fixVersions: [{ id: '10001', name: '1.0' }],
      updated: '2026-12-02T10:00:00.000Z',
      ...fields,
    },
  };
}

const RAW_STATUSES = [
  { name: 'Task', statuses: [
    { name: 'To Do' },
    { name: 'In Progress' },
    { name: 'In Review' },
    { name: 'Done' },
  ] },
];

function baseInput(overrides = {}) {
  return {
    version: { id: '10001', name: '1.0' },
    rawIssues: [rawIssue('SHIP-1'), rawIssue('SHIP-2')],
    rawStatuses: RAW_STATUSES,
    linksByIssue: {},
    rawPages: [],
    config: sanitizeConfig(null),
    siteUrl: SITE,
    now: NOW,
    ...overrides,
  };
}

test('all-green raw data scores 100 GO with browse URLs attached', () => {
  const r = scoreFromRaw(baseInput());
  assert.equal(r.score, 100);
  assert.equal(r.verdict, 'GO');
  assert.equal(r.partialData, false);
});

test('blocker priority + unassigned + stale review + overdue + stale page all deduct', () => {
  const r = scoreFromRaw(baseInput({
    rawIssues: [
      rawIssue('SHIP-1', { priority: { name: 'Blocker' }, assignee: null, duedate: '2026-11-01' }),
      rawIssue('SHIP-2', { status: { name: 'In Review', statusCategory: { key: 'indeterminate', name: 'In Review' } }, updated: '2026-11-20T00:00:00.000Z' }),
    ],
    linksByIssue: {
      'SHIP-1': [{ object: { url: `${SITE}/wiki/spaces/ENG/pages/111/Release+plan` } }],
    },
    rawPages: [{ id: 111, title: 'Release plan', version: { createdAt: '2026-08-01T00:00:00.000Z' } }],
  }));
  // blocker 10 + unassigned 3 + unestimated 0 + review pile 2 + stale 3 + overdue 5 + stale page 5 = 28
  assert.equal(r.score, 72);
  assert.equal(r.verdict, 'CAUTION');
  assert.equal(r.counts.blockers, 1);
  assert.equal(r.counts.staleReviews, 1);
  assert.equal(r.counts.stalePages, 1);
  // Evidence items carry URLs.
  const blockerItem = r.breakdown[0].items[0];
  assert.equal(blockerItem.label, 'SHIP-1');
  assert.equal(blockerItem.url, `${SITE}/browse/SHIP-1`);
  const pageItem = r.breakdown[4].items[0];
  assert.equal(pageItem.label, 'Release plan');
  assert.equal(pageItem.url, `${SITE}/wiki/spaces/ENG/pages/111/Release+plan`);
});

test('null Confluence pages flags partial data and caps at CAUTION', () => {
  const r = scoreFromRaw(baseInput({ rawPages: null }));
  assert.equal(r.partialData, true);
  assert.deepEqual(r.missingSignals, ['stalePages']);
  assert.equal(r.score, 100);
  assert.equal(r.verdict, 'CAUTION');
});

test('done issues never deduct even when they look bad', () => {
  const r = scoreFromRaw(baseInput({
    rawIssues: [
      rawIssue('SHIP-1', {
        status: { name: 'Done', statusCategory: { key: 'done', name: 'Done' } },
        priority: { name: 'Blocker' }, assignee: null, duedate: '2026-10-01',
      }),
      rawIssue('SHIP-2'),
    ],
  }));
  assert.equal(r.score, 100);
});

test('review detection uses the admin override, not the pattern', () => {
  const r = scoreFromRaw(baseInput({
    rawIssues: [
      rawIssue('SHIP-1', { status: { name: 'Peer Check', statusCategory: { key: 'indeterminate', name: 'Peer Check' } } }),
      rawIssue('SHIP-2'),
    ],
    rawStatuses: [{ name: 'Task', statuses: [{ name: 'Peer Check' }, { name: 'In Review' }] }],
    config: sanitizeConfig({ reviewStatusNames: ['Peer Check'] }),
  }));
  assert.equal(r.counts.reviewIssues, 1);
});

test('linkedPageIds collects ids from open-issue remotelinks', () => {
  const ids = linkedPageIds({
    'SHIP-1': [{ object: { url: `${SITE}/wiki/spaces/ENG/pages/111/Plan` } }],
    'SHIP-2': [{ object: { url: `${SITE}/wiki/pages/222` } }, { object: { url: 'https://github.com/x' } }],
  });
  assert.deepEqual(ids.sort(), ['111', '222']);
});
