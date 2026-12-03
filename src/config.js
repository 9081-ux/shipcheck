// ShipCheck — per-project config + history storage keys and validation
// (pure, no Forge imports; unit-tested in plain Node).

import { DEFAULT_CONFIG } from './scoring.js';

export function configKey(projectKey) {
  return `shipcheck:config:${projectKey}`;
}

export function historyKey(projectKey, versionId) {
  return `shipcheck:history:${projectKey}:${versionId}`;
}

function clampNumber(value, fallback, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Merge stored config over the defaults, accepting only known keys and
 * clamping numbers to sane ranges. Unknown or malformed stored values
 * fall back to the default — a bad saved config can never break scoring.
 */
export function sanitizeConfig(stored) {
  const cfg = {
    weights: { ...DEFAULT_CONFIG.weights },
    perBlocker: DEFAULT_CONFIG.perBlocker,
    perUnassigned: DEFAULT_CONFIG.perUnassigned,
    unassignedCap: DEFAULT_CONFIG.unassignedCap,
    perUnestimated: DEFAULT_CONFIG.perUnestimated,
    unestimatedCap: DEFAULT_CONFIG.unestimatedCap,
    perReviewIssue: DEFAULT_CONFIG.perReviewIssue,
    reviewPileCap: DEFAULT_CONFIG.reviewPileCap,
    perStaleReview: DEFAULT_CONFIG.perStaleReview,
    staleReviewCap: DEFAULT_CONFIG.staleReviewCap,
    reviewStaleDays: DEFAULT_CONFIG.reviewStaleDays,
    perOverdue: DEFAULT_CONFIG.perOverdue,
    overdueCap: DEFAULT_CONFIG.overdueCap,
    perStalePage: DEFAULT_CONFIG.perStalePage,
    stalePageCap: DEFAULT_CONFIG.stalePageCap,
    staleDays: DEFAULT_CONFIG.staleDays,
    bands: { ...DEFAULT_CONFIG.bands },
    reviewStatusNames: null,
    storyPointsFieldId: null,
  };
  if (!stored || typeof stored !== 'object') return cfg;

  if (stored.weights && typeof stored.weights === 'object') {
    for (const k of Object.keys(cfg.weights)) {
      if (typeof stored.weights[k] === 'number') {
        cfg.weights[k] = clampNumber(stored.weights[k], cfg.weights[k], 0, 100);
      }
    }
  }
  const numericKeys = [
    'perBlocker', 'perUnassigned', 'unassignedCap', 'perUnestimated', 'unestimatedCap',
    'perReviewIssue', 'reviewPileCap', 'perStaleReview', 'staleReviewCap',
    'perOverdue', 'overdueCap', 'perStalePage', 'stalePageCap',
  ];
  for (const k of numericKeys) {
    if (typeof stored[k] === 'number') cfg[k] = clampNumber(stored[k], cfg[k], 0, 100);
  }
  if (typeof stored.reviewStaleDays === 'number') {
    cfg.reviewStaleDays = clampNumber(stored.reviewStaleDays, cfg.reviewStaleDays, 1, 90);
  }
  if (typeof stored.staleDays === 'number') {
    cfg.staleDays = clampNumber(stored.staleDays, cfg.staleDays, 1, 365);
  }
  if (stored.bands && typeof stored.bands === 'object') {
    if (typeof stored.bands.go === 'number') cfg.bands.go = clampNumber(stored.bands.go, cfg.bands.go, 1, 100);
    if (typeof stored.bands.caution === 'number') {
      cfg.bands.caution = clampNumber(stored.bands.caution, cfg.bands.caution, 0, 100);
    }
    if (cfg.bands.caution >= cfg.bands.go) cfg.bands.caution = cfg.bands.go - 1;
  }
  if (Array.isArray(stored.reviewStatusNames)) {
    const names = stored.reviewStatusNames
      .map((n) => String(n).trim())
      .filter(Boolean)
      .slice(0, 50);
    cfg.reviewStatusNames = names.length > 0 ? names : null;
  }
  if (typeof stored.storyPointsFieldId === 'string' && /^customfield_\d+$/.test(stored.storyPointsFieldId.trim())) {
    cfg.storyPointsFieldId = stored.storyPointsFieldId.trim();
  }
  return cfg;
}

/** A stored snapshot for the history trend (one entry per scoring run). */
export function makeSnapshot(result, version) {
  return {
    scoredAt: new Date().toISOString(),
    versionId: String(version.id),
    versionName: version.name,
    score: result.score,
    verdict: result.verdict,
    deductions: result.deductions,
    partialData: result.partialData,
    counts: result.counts,
  };
}

/** Append a snapshot, newest last, capped at 20 entries per version. */
export function appendSnapshot(list, snapshot, cap = 20) {
  const next = [...(Array.isArray(list) ? list : []), snapshot];
  return next.slice(-cap);
}
