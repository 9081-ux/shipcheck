// ShipCheck — Jira mapping helpers (pure, no Forge imports).
// The Forge fetchers live in jira-api.js; everything here is unit-tested
// in plain Node (test/jira.test.js).

export const REVIEW_STATUS_PATTERN = /review/i;

/** JQL for "all issues with this fixVersion". Version id is numeric. */
export function buildVersionJql(projectKey, versionId) {
  return `project = ${projectKey} AND fixVersion = ${versionId}`;
}

/**
 * Map one raw Jira REST issue to the scoring engine's Issue shape.
 * @param {object} raw issue from /rest/api/3/search/jql
 * @param {string|null} storyPointsFieldId configured custom-field id, or null
 */
export function mapJiraIssue(raw, storyPointsFieldId = null) {
  const f = raw.fields || {};
  const status = f.status || {};
  const statusCategory = status.statusCategory || {};

  // Estimate: story points (admin-configured field) wins; otherwise the
  // Jira time estimate in seconds. Either way the engine only checks
  // null/0 vs a positive number.
  let estimate = null;
  if (storyPointsFieldId && typeof f[storyPointsFieldId] === 'number') {
    estimate = f[storyPointsFieldId];
  } else if (typeof f.timeestimate === 'number' && f.timeestimate > 0) {
    estimate = f.timeestimate;
  }

  // Keys this issue blocks (issuelinks, outward "Blocks" links).
  const blocks = [];
  for (const link of Array.isArray(f.issuelinks) ? f.issuelinks : []) {
    const typeName = link.type && link.type.name;
    if (typeName === 'Blocks' && link.outwardIssue && link.outwardIssue.key) {
      blocks.push(link.outwardIssue.key);
    }
  }

  return {
    key: raw.key,
    statusCategory: statusCategory.key || null,
    status: status.name || null,
    priority: (f.priority && f.priority.name) || null,
    assignee: (f.assignee && f.assignee.accountId) || null,
    estimate,
    duedate: f.duedate || null,
    blocks,
    updated: f.updated || null,
  };
}

/** Same open rule as the engine: statusCategory done, else status name. */
export function isOpenIssue(mapped) {
  if (mapped.statusCategory) return mapped.statusCategory !== 'done';
  if (mapped.status) return !/^(done|closed|resolved)$/i.test(String(mapped.status).trim());
  return true;
}

/**
 * Collect the review-status names for a project from the raw response of
 * GET /rest/api/3/project/{key}/statuses.
 * Default: every status whose name matches /review/i. An admin override
 * (array of exact status names) replaces the pattern match entirely.
 */
export function collectReviewStatusNames(rawStatuses, overrideNames = null) {
  if (Array.isArray(overrideNames) && overrideNames.length > 0) {
    return new Set(overrideNames.map((n) => String(n).trim()).filter(Boolean));
  }
  const names = new Set();
  for (const issueType of Array.isArray(rawStatuses) ? rawStatuses : []) {
    for (const s of Array.isArray(issueType.statuses) ? issueType.statuses : []) {
      if (s.name && REVIEW_STATUS_PATTERN.test(s.name)) names.add(s.name);
    }
  }
  return names;
}
