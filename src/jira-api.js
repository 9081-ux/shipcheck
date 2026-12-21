// ShipCheck — Jira REST fetchers (Forge only; NOT unit-tested in plain
// Node because they import @forge/api).
// Every requestJira call uses an INLINE `route` template literal: `forge
// lint` only recognises inline endpoints, so a helper that hides the path
// would silently lose the scope. Keep the literals at the call site.

import { route } from '@forge/api';

const ISSUE_FIELDS = [
  'summary',
  'status',
  'priority',
  'assignee',
  'duedate',
  'timeestimate',
  'issuelinks',
  'fixVersions',
  'updated',
];

/** GET /rest/api/3/project/{projectKey}/version */
export async function fetchVersions(userApi, projectKey) {
  const res = await userApi.requestJira(route`/rest/api/3/project/${projectKey}/version`);
  if (!res.ok) throw new Error(`versions fetch failed: ${res.status}`);
  const data = await res.json();
  return Array.isArray(data) ? data : data.values || [];
}

/** GET /rest/api/3/project/{projectKey}/statuses */
export async function fetchProjectStatuses(userApi, projectKey) {
  const res = await userApi.requestJira(route`/rest/api/3/project/${projectKey}/statuses`);
  if (!res.ok) throw new Error(`statuses fetch failed: ${res.status}`);
  return res.json();
}

/** GET /rest/api/3/serverInfo — only used for baseUrl (issue links). */
export async function fetchServerInfo(userApi) {
  const res = await userApi.requestJira(route`/rest/api/3/serverInfo`);
  if (!res.ok) throw new Error(`serverInfo fetch failed: ${res.status}`);
  return res.json();
}

/**
 * POST /rest/api/3/search/jql — all issues with the given fixVersion,
 * paged with nextPageToken. The legacy /rest/api/3/search endpoint was
 * removed from Jira Cloud; this is the only supported search.
 */
export async function searchVersionIssues(userApi, projectKey, versionId) {
  const jql = `project = ${projectKey} AND fixVersion = ${versionId}`;
  const issues = [];
  let nextPageToken;
  do {
    const body = { jql, fields: ISSUE_FIELDS, maxResults: 100 };
    if (nextPageToken) body.nextPageToken = nextPageToken;
    const res = await userApi.requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`issue search failed: ${res.status}`);
    const data = await res.json();
    issues.push(...(data.issues || []));
    nextPageToken = data.nextPageToken;
  } while (nextPageToken);
  return issues;
}

/** GET /rest/api/3/issue/{key}/remotelink */
export async function fetchRemoteLinks(userApi, issueKey) {
  const res = await userApi.requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`);
  if (!res.ok) throw new Error(`remotelink fetch failed for ${issueKey}: ${res.status}`);
  return res.json();
}
