// ShipCheck — Confluence REST fetchers (Forge only; NOT unit-tested in
// plain Node because they import @forge/api).
// Calls go through api.asUser().requestConfluence with INLINE `route`
// template literals so `forge lint` detects the endpoints.
// There is no api.asConfluence(): requestConfluence lives on the asUser()
// (and asApp()) client.

import { route } from '@forge/api';

/**
 * Probe whether Confluence is reachable for this app install.
 * Returns false when the app is not installed on Confluence (or the user
 * cannot reach it) — the caller treats that as "no Confluence data"
 * (pages: null → partial-data path), never as an error.
 */
export async function probeConfluence(userApi) {
  try {
    const res = await userApi.requestConfluence(route`/wiki/api/v2/spaces?limit=1`);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Batch-fetch Confluence v2 pages by id. GET /wiki/api/v2/pages?id=1,2,3
 * returns { results: [{ id, title, version: { createdAt, … } }] }.
 */
export async function fetchPagesByIds(userApi, ids) {
  if (!ids || ids.length === 0) return [];
  const idParam = ids.join(',');
  const res = await userApi.requestConfluence(route`/wiki/api/v2/pages?id=${idParam}&limit=250`);
  if (!res.ok) throw new Error(`Confluence pages fetch failed: ${res.status}`);
  const data = await res.json();
  return data.results || [];
}
