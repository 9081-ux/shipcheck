// ShipCheck scoring engine — pure function, no Forge imports.
// Spec: ../SCORING.md. Used by the Forge resolver in the Dec build;
// developed and tested here in plain Node first.

export const DEFAULT_CONFIG = Object.freeze({
  weights: Object.freeze({ blockers: 30, assignment: 20, review: 20, overdue: 15, stalePages: 15 }),
  perBlocker: 10,
  perUnassigned: 3,
  unassignedCap: 12,
  perUnestimated: 2,
  unestimatedCap: 8,
  perReviewIssue: 2,
  reviewPileCap: 10,
  perStaleReview: 3,
  staleReviewCap: 10,
  reviewStaleDays: 5,
  perOverdue: 5,
  overdueCap: 15,
  perStalePage: 5,
  stalePageCap: 15,
  staleDays: 90,
  bands: Object.freeze({ go: 90, caution: 70 }),
});

const DONE_STATUS = /^(done|closed|resolved)$/i;

function isOpen(issue) {
  if (issue.statusCategory) return issue.statusCategory !== 'done';
  if (issue.status) return !DONE_STATUS.test(String(issue.status).trim());
  return true;
}

function isOverdue(issue, now) {
  if (!issue.duedate) return false;
  // Compare calendar dates only; a due date of today is not overdue.
  return String(issue.duedate).slice(0, 10) < now.toISOString().slice(0, 10);
}

// Evidence item; carries the source URL through when the caller attached
// one (resolver attaches Jira browse / Confluence page URLs). The URL is
// presentation only — it never affects the score.
function item(label, detail, source) {
  const out = { label, detail };
  if (source && source.url) out.url = source.url;
  return out;
}

function mergeConfig(overrides) {
  if (!overrides) return DEFAULT_CONFIG;
  return {
    ...DEFAULT_CONFIG,
    ...overrides,
    weights: { ...DEFAULT_CONFIG.weights, ...(overrides.weights || {}) },
    bands: { ...DEFAULT_CONFIG.bands, ...(overrides.bands || {}) },
  };
}

/**
 * Score one Jira version. See SCORING.md for the full spec.
 * @param {object} input { version, issues, pullRequests|null, pages|null, now?, config? }
 */
export function scoreVersion(input) {
  const cfg = mergeConfig(input.config);
  const now = input.now ? new Date(input.now) : new Date();
  const issues = Array.isArray(input.issues) ? input.issues : [];
  const openIssues = issues.filter(isOpen);

  const missingSignals = [];
  if (input.reviewIssues === null || input.reviewIssues === undefined) missingSignals.push('review');
  if (input.pages === null || input.pages === undefined) missingSignals.push('stalePages');
  const partialData = missingSignals.length > 0;

  const counts = {
    issues: issues.length,
    openIssues: openIssues.length,
    blockers: 0,
    unassigned: 0,
    unestimated: 0,
    reviewIssues: 0,
    staleReviews: 0,
    overdue: 0,
    stalePages: 0,
  };

  if (issues.length === 0) {
    return {
      score: null,
      verdict: 'NO_DATA',
      partialData,
      missingSignals,
      deductions: 0,
      breakdown: [],
      counts,
      summary: 'No issues in this version — nothing to score.',
    };
  }

  const breakdown = [];

  // --- 1. Open blockers (weight 30) ---
  const inVersionKeys = new Set(issues.map((i) => i.key));
  const blockerKeys = new Map(); // key -> reason
  for (const issue of openIssues) {
    const blocksInVersion = (issue.blocks || []).some((k) => inVersionKeys.has(k));
    if (issue.priority === 'Blocker') {
      blockerKeys.set(issue.key, blocksInVersion ? 'Blocker, open, blocks an in-version issue' : 'Blocker priority, open');
    } else if (blocksInVersion) {
      blockerKeys.set(issue.key, 'Open, blocks an in-version issue');
    }
  }
  const blockerItems = [...blockerKeys.entries()].map(([key, detail]) =>
    item(key, detail, openIssues.find((i) => i.key === key)),
  );
  const blockerDeduction = Math.min(blockerKeys.size * cfg.perBlocker, cfg.weights.blockers);
  counts.blockers = blockerKeys.size;
  breakdown.push({
    signal: 'blockers',
    weight: cfg.weights.blockers,
    deduction: blockerDeduction,
    status: blockerDeduction === 0 ? 'ok' : blockerDeduction >= cfg.weights.blockers ? 'fail' : 'warn',
    items: blockerItems,
  });

  // --- 2. Unassigned / unestimated (weight 20) ---
  const unassigned = openIssues.filter((i) => !i.assignee);
  const unestimated = openIssues.filter((i) => i.estimate === null || i.estimate === undefined || i.estimate === 0);
  counts.unassigned = unassigned.length;
  counts.unestimated = unestimated.length;
  const assignmentDeduction = Math.min(
    Math.min(unassigned.length * cfg.perUnassigned, cfg.unassignedCap) +
      Math.min(unestimated.length * cfg.perUnestimated, cfg.unestimatedCap),
    cfg.weights.assignment,
  );
  breakdown.push({
    signal: 'assignment',
    weight: cfg.weights.assignment,
    deduction: assignmentDeduction,
    status: assignmentDeduction === 0 ? 'ok' : assignmentDeduction >= cfg.weights.assignment ? 'fail' : 'warn',
    items: [
      ...unassigned.map((i) => item(i.key, 'No assignee', i)),
      ...unestimated.map((i) => item(i.key, 'No estimate', i)),
    ],
  });

  // --- 3. Stale code reviews (weight 20) ---
  // Jira-native: issues sitting in a review status. The resolver picks
  // review statuses by matching status names against /review/i (with an
  // admin-configurable override). Dev-info /rest/dev-status is NOT a
  // public API, so PR approvals/builds are not read here (see API.md).
  if (input.reviewIssues === null || input.reviewIssues === undefined) {
    breakdown.push({ signal: 'review', weight: cfg.weights.review, deduction: 0, status: 'nodata', items: [] });
  } else {
    const staleCutoff = new Date(now.getTime() - cfg.reviewStaleDays * 24 * 60 * 60 * 1000);
    const stale = input.reviewIssues.filter((r) => new Date(r.updated) < staleCutoff);
    counts.reviewIssues = input.reviewIssues.length;
    counts.staleReviews = stale.length;
    const reviewDeduction = Math.min(
      Math.min(input.reviewIssues.length * cfg.perReviewIssue, cfg.reviewPileCap) +
        Math.min(stale.length * cfg.perStaleReview, cfg.staleReviewCap),
      cfg.weights.review,
    );
    breakdown.push({
      signal: 'review',
      weight: cfg.weights.review,
      deduction: reviewDeduction,
      status: reviewDeduction === 0 ? 'ok' : reviewDeduction >= cfg.weights.review ? 'fail' : 'warn',
      items: [
        ...input.reviewIssues.map((r) =>
          item(r.key, `In ${r.status || 'review'}${stale.some((s) => s.key === r.key) ? `, untouched since ${String(r.updated).slice(0, 10)}` : ''}`, r),
        ),
      ],
    });
  }

  // --- 4. Overdue (weight 15) ---
  const overdue = openIssues.filter((i) => isOverdue(i, now));
  counts.overdue = overdue.length;
  const overdueDeduction = Math.min(overdue.length * cfg.perOverdue, cfg.weights.overdue);
  breakdown.push({
    signal: 'overdue',
    weight: cfg.weights.overdue,
    deduction: overdueDeduction,
    status: overdueDeduction === 0 ? 'ok' : overdueDeduction >= cfg.weights.overdue ? 'fail' : 'warn',
    items: overdue.map((i) => item(i.key, `Due ${String(i.duedate).slice(0, 10)}, still open`, i)),
  });

  // --- 5. Stale Confluence pages (weight 15) ---
  if (input.pages === null || input.pages === undefined) {
    breakdown.push({ signal: 'stalePages', weight: cfg.weights.stalePages, deduction: 0, status: 'nodata', items: [] });
  } else {
    const staleCutoff = new Date(now.getTime() - cfg.staleDays * 24 * 60 * 60 * 1000);
    const stale = input.pages.filter((p) => new Date(p.lastModified) < staleCutoff);
    counts.stalePages = stale.length;
    const staleDeduction = Math.min(stale.length * cfg.perStalePage, cfg.weights.stalePages);
    breakdown.push({
      signal: 'stalePages',
      weight: cfg.weights.stalePages,
      deduction: staleDeduction,
      status: staleDeduction === 0 ? 'ok' : staleDeduction >= cfg.weights.stalePages ? 'fail' : 'warn',
      items: stale.map((p) => item(p.title || p.id, `Last updated ${String(p.lastModified).slice(0, 10)}`, p)),
    });
  }

  const deductions = breakdown.reduce((sum, b) => sum + b.deduction, 0);
  const score = Math.max(0, Math.min(100, 100 - deductions));

  let verdict;
  if (score >= cfg.bands.go && !partialData) verdict = 'GO';
  else if (score >= cfg.bands.caution) verdict = 'CAUTION';
  else verdict = 'NO-GO';

  const parts = [];
  if (counts.blockers) parts.push(`${counts.blockers} open blocker${counts.blockers > 1 ? 's' : ''}`);
  if (counts.unassigned) parts.push(`${counts.unassigned} unassigned`);
  if (counts.unestimated) parts.push(`${counts.unestimated} unestimated`);
  if (counts.staleReviews) parts.push(`${counts.staleReviews} stale review${counts.staleReviews > 1 ? 's' : ''}`);
  else if (counts.reviewIssues) parts.push(`${counts.reviewIssues} in review`);
  if (counts.overdue) parts.push(`${counts.overdue} overdue`);
  if (counts.stalePages) parts.push(`${counts.stalePages} stale page${counts.stalePages > 1 ? 's' : ''}`);
  const summary =
    parts.length === 0
      ? `${score} · ${verdict} — all signals green${partialData ? ' (partial data)' : ''}`
      : `${score} · ${verdict} — ${parts.join(', ')}${partialData ? ' (partial data)' : ''}`;

  return { score, verdict, partialData, missingSignals, deductions, breakdown, counts, summary };
}
