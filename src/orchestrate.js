// ShipCheck — orchestration: raw Jira/Confluence data -> scoring engine.
// Pure (no Forge imports); unit-tested in plain Node. The resolver in
// index.js only fetches data and calls scoreFromRaw.

import { scoreVersion } from './scoring.js';
import { mapJiraIssue, isOpenIssue, collectReviewStatusNames } from './jira.js';
import { collectPageIdsFromLinks, pageUrlById, mapConfluencePage } from './confluence.js';

/**
 * Score one version from raw API data.
 * @param {object} input
 *   version { id, name }
 *   rawIssues: raw issues from search/jql
 *   rawStatuses: raw response from project statuses endpoint
 *   linksByIssue: { issueKey: [remotelink, …] } — remotelinks of OPEN issues
 *   rawPages: raw Confluence v2 pages, [] when none linked, null when
 *             Confluence is unreachable (missing-data path)
 *   config: sanitized config (see config.js)
 *   siteUrl: Jira base URL, e.g. https://site.atlassian.net
 *   now: ISO date string (injected for tests)
 */
export function scoreFromRaw(input) {
  const cfg = input.config || {};
  const siteUrl = (input.siteUrl || '').replace(/\/$/, '');

  const issues = (input.rawIssues || []).map((raw) =>
    mapJiraIssue(raw, cfg.storyPointsFieldId || null),
  );
  // Attach browse URLs so the UI can link every evidence item.
  for (const issue of issues) {
    if (siteUrl) issue.url = `${siteUrl}/browse/${issue.key}`;
  }

  const reviewNames = collectReviewStatusNames(input.rawStatuses, cfg.reviewStatusNames || null);
  const reviewIssues = issues
    .filter((i) => isOpenIssue(i) && reviewNames.has(i.status))
    .map((i) => ({ key: i.key, status: i.status, updated: i.updated, url: i.url || null }));

  let pages = null;
  if (input.rawPages !== null && input.rawPages !== undefined) {
    const urls = pageUrlById(Object.values(input.linksByIssue || {}).flat());
    pages = input.rawPages.map((raw) => mapConfluencePage(raw, urls[String(raw.id)] || null));
  }

  return scoreVersion({
    version: input.version,
    issues,
    reviewIssues,
    pages,
    now: input.now,
    config: cfg,
  });
}

/** Page ids to fetch, from the remotelinks of the open issues. */
export function linkedPageIds(linksByIssue) {
  return collectPageIdsFromLinks(Object.values(linksByIssue || {}).flat());
}
