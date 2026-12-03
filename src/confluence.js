// ShipCheck — Confluence mapping helpers (pure, no Forge imports).
// Unit-tested in plain Node (test/confluence.test.js).

/**
 * Parse a Confluence page id out of a remotelink URL.
 * Handles the modern URL shapes:
 *   /wiki/spaces/{KEY}/pages/{id}/{slug}
 *   /wiki/pages/{id}/{slug}
 *   /wiki/pages/viewpage.action?pageId={id}
 * Returns the numeric id as a string, or null when the URL is not a
 * Confluence page link (old /display/ URLs, external links, …).
 */
export function parseConfluencePageId(url) {
  if (!url || typeof url !== 'string') return null;
  const pathMatch = url.match(/\/wiki\/(?:spaces\/[^/]+\/)?pages\/(\d+)(?:\/|$|\?|#)/);
  if (pathMatch) return pathMatch[1];
  const queryMatch = url.match(/[?&]pageId=(\d+)/);
  if (queryMatch) return queryMatch[1];
  return null;
}

/**
 * Collect the deduplicated Confluence page ids linked from a list of
 * remotelink objects (the `object.url` of each link).
 */
export function collectPageIdsFromLinks(links) {
  const ids = new Set();
  for (const link of Array.isArray(links) ? links : []) {
    const url = link && link.object && link.object.url;
    const id = parseConfluencePageId(url);
    if (id) ids.add(id);
  }
  return [...ids];
}

/** Build a page-id -> source-URL map from remotelink objects. */
export function pageUrlById(links) {
  const map = {};
  for (const link of Array.isArray(links) ? links : []) {
    const url = link && link.object && link.object.url;
    const id = parseConfluencePageId(url);
    if (id && !map[id]) map[id] = url;
  }
  return map;
}

/**
 * Map one raw Confluence v2 page (GET /wiki/api/v2/pages/{id}) to the
 * scoring engine's Page shape. Last modified is version.createdAt.
 */
export function mapConfluencePage(raw, url = null) {
  const version = raw.version || {};
  return {
    id: String(raw.id),
    title: raw.title || String(raw.id),
    lastModified: version.createdAt || raw.createdAt || null,
    ...(url ? { url } : {}),
  };
}
