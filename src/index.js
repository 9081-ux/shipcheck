// ShipCheck — Forge resolver.
// Thin wiring only: fetch live Jira/Confluence data, hand it to the pure
// orchestration in orchestrate.js, persist config + history snapshots.
// All scoring/branching logic lives in the pure modules (unit-tested).

import ResolverModule from '@forge/resolver';
// @forge/resolver ships a CJS export whose default binding differs
// between the Forge runtime bundler and plain Node: the class is either
// the default import itself or its `.default` property. Unwrap both.
const Resolver = ResolverModule.default || ResolverModule;
import api from '@forge/api';
import { kvs } from '@forge/kvs';
import { scoreFromRaw, linkedPageIds } from './orchestrate.js';
import { mapJiraIssue, isOpenIssue } from './jira.js';
import {
  fetchVersions,
  fetchProjectStatuses,
  fetchServerInfo,
  searchVersionIssues,
  fetchRemoteLinks,
} from './jira-api.js';
import { probeConfluence, fetchPagesByIds } from './confluence-api.js';
import { configKey, historyKey, sanitizeConfig, makeSnapshot, appendSnapshot } from './config.js';

const resolver = new Resolver();

resolver.define('getVersions', async ({ payload }) => {
  const { projectKey } = payload;
  if (!projectKey) throw new Error('projectKey is required');
  const versions = await fetchVersions(api.asUser(), projectKey);
  return {
    versions: versions
      .filter((v) => !v.archived)
      .map((v) => ({
        id: String(v.id),
        name: v.name,
        released: !!v.released,
        releaseDate: v.releaseDate || null,
      })),
  };
});

resolver.define('scoreVersion', async ({ payload }) => {
  const { projectKey, versionId, versionName } = payload;
  if (!projectKey || !versionId) throw new Error('projectKey and versionId are required');
  const userApi = api.asUser();

  const config = sanitizeConfig(await kvs.get(configKey(projectKey)));

  // 1. Live Jira data: issues in the version, project statuses, site URL.
  const [rawIssues, rawStatuses, serverInfo] = await Promise.all([
    searchVersionIssues(userApi, projectKey, versionId),
    fetchProjectStatuses(userApi, projectKey),
    fetchServerInfo(userApi),
  ]);
  const siteUrl = (serverInfo && serverInfo.baseUrl) || '';

  // 2. Remote links of OPEN issues only (closed issues never deduct).
  const mapped = rawIssues.map((raw) => mapJiraIssue(raw, config.storyPointsFieldId));
  const openKeys = mapped.filter(isOpenIssue).map((i) => i.key);
  const linksByIssue = {};
  await Promise.all(
    openKeys.map(async (key) => {
      try {
        linksByIssue[key] = await fetchRemoteLinks(userApi, key);
      } catch {
        linksByIssue[key] = [];
      }
    }),
  );

  // 3. Confluence decision pages linked from those issues.
  //    No linked pages -> [] (data: zero pages). Confluence unreachable
  //    (app not installed there) -> null (missing-data path, honest).
  const pageIds = linkedPageIds(linksByIssue);
  let rawPages = [];
  if (pageIds.length > 0) {
    const hasConfluence = await probeConfluence(userApi);
    rawPages = hasConfluence ? await fetchPagesByIds(userApi, pageIds) : null;
  }

  // 4. Score (pure) + persist a history snapshot (best effort).
  const result = scoreFromRaw({
    version: { id: versionId, name: versionName || versionId },
    rawIssues,
    rawStatuses,
    linksByIssue,
    rawPages,
    config,
    siteUrl,
    now: new Date().toISOString(),
  });
  const snapshot = makeSnapshot(result, { id: versionId, name: versionName || versionId });
  try {
    const key = historyKey(projectKey, versionId);
    const existing = await kvs.get(key);
    await kvs.set(key, appendSnapshot(existing, snapshot));
  } catch {
    // History is a nice-to-have; a storage failure must not fail scoring.
  }

  return {
    ...result,
    projectKey,
    version: { id: String(versionId), name: versionName || String(versionId) },
    siteUrl,
    scoredAt: snapshot.scoredAt,
  };
});

resolver.define('getConfig', async ({ payload }) => {
  const { projectKey } = payload;
  if (!projectKey) throw new Error('projectKey is required');
  return { config: sanitizeConfig(await kvs.get(configKey(projectKey))) };
});

resolver.define('saveConfig', async ({ payload }) => {
  const { projectKey, config } = payload;
  if (!projectKey) throw new Error('projectKey is required');
  const clean = sanitizeConfig(config);
  await kvs.set(configKey(projectKey), clean);
  return { config: clean };
});

resolver.define('getHistory', async ({ payload }) => {
  const { projectKey, versionId } = payload;
  if (!projectKey || !versionId) throw new Error('projectKey and versionId are required');
  const snapshots = await kvs.get(historyKey(projectKey, versionId));
  return { snapshots: Array.isArray(snapshots) ? snapshots : [] };
});

export const handler = resolver.getDefinitions();
