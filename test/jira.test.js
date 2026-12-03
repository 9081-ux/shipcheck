// ShipCheck — Jira mapping tests. Run: node --test test/jira.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVersionJql,
  mapJiraIssue,
  isOpenIssue,
  collectReviewStatusNames,
} from '../src/jira.js';

function rawIssue(overrides = {}) {
  return {
    key: 'SHIP-1',
    fields: {
      summary: 'Do a thing',
      status: { name: 'In Progress', statusCategory: { key: 'indeterminate', name: 'In Progress' } },
      priority: { name: 'Medium' },
      assignee: { accountId: 'user-1', displayName: 'Ada' },
      duedate: null,
      timeestimate: 3600,
      issuelinks: [],
      fixVersions: [{ id: '10001', name: '1.0' }],
      updated: '2026-12-01T10:00:00.000Z',
      ...overrides,
    },
  };
}

test('buildVersionJql uses fixVersion id', () => {
  assert.equal(buildVersionJql('SHIP', '10001'), 'project = SHIP AND fixVersion = 10001');
});

test('mapJiraIssue maps the engine fields', () => {
  const m = mapJiraIssue(rawIssue());
  assert.equal(m.key, 'SHIP-1');
  assert.equal(m.statusCategory, 'indeterminate');
  assert.equal(m.status, 'In Progress');
  assert.equal(m.priority, 'Medium');
  assert.equal(m.assignee, 'user-1');
  assert.equal(m.estimate, 3600);
  assert.equal(m.duedate, null);
  assert.deepEqual(m.blocks, []);
  assert.equal(m.updated, '2026-12-01T10:00:00.000Z');
});

test('mapJiraIssue: unassigned and missing estimate become null', () => {
  const m = mapJiraIssue(rawIssue({ assignee: null, timeestimate: null }));
  assert.equal(m.assignee, null);
  assert.equal(m.estimate, null);
});

test('mapJiraIssue: story points field wins over timeestimate', () => {
  const m = mapJiraIssue(rawIssue({ customfield_10016: 5 }), 'customfield_10016');
  assert.equal(m.estimate, 5);
  const m2 = mapJiraIssue(rawIssue({ customfield_10016: null }), 'customfield_10016');
  assert.equal(m2.estimate, 3600); // falls back to timeestimate
});

test('mapJiraIssue: outward Blocks links become blocks', () => {
  const m = mapJiraIssue(rawIssue({
    issuelinks: [
      { type: { name: 'Blocks' }, outwardIssue: { key: 'SHIP-2' } },
      { type: { name: 'Blocks' }, inwardIssue: { key: 'SHIP-9' } }, // inward: not us blocking
      { type: { name: 'Relates to' }, outwardIssue: { key: 'SHIP-3' } },
    ],
  }));
  assert.deepEqual(m.blocks, ['SHIP-2']);
});

test('mapJiraIssue: Blocker priority is preserved', () => {
  const m = mapJiraIssue(rawIssue({ priority: { name: 'Blocker' } }));
  assert.equal(m.priority, 'Blocker');
});

test('isOpenIssue follows statusCategory, falls back to status name', () => {
  assert.equal(isOpenIssue({ statusCategory: 'done', status: 'Done' }), false);
  assert.equal(isOpenIssue({ statusCategory: 'indeterminate', status: 'In Progress' }), true);
  assert.equal(isOpenIssue({ statusCategory: null, status: 'Resolved' }), false);
  assert.equal(isOpenIssue({ statusCategory: null, status: 'Closed' }), false);
  assert.equal(isOpenIssue({ statusCategory: null, status: 'In Review' }), true);
});

test('collectReviewStatusNames matches /review/i by default', () => {
  const raw = [
    { name: 'Task', statuses: [
      { name: 'To Do' },
      { name: 'In Progress' },
      { name: 'In Review' },
      { name: 'Code Review' },
      { name: 'Done' },
    ] },
    { name: 'Bug', statuses: [{ name: 'In Review' }, { name: 'QA Review' }] },
  ];
  assert.deepEqual(
    [...collectReviewStatusNames(raw)].sort(),
    ['Code Review', 'In Review', 'QA Review'],
  );
});

test('collectReviewStatusNames: admin override replaces the pattern', () => {
  const raw = [{ name: 'Task', statuses: [{ name: 'In Review' }, { name: 'Peer Check' }] }];
  assert.deepEqual(
    [...collectReviewStatusNames(raw, ['Peer Check'])],
    ['Peer Check'],
  );
  assert.deepEqual([...collectReviewStatusNames(raw, [])].sort(), ['In Review']);
});
