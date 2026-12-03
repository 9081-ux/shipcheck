# ShipCheck — scoring algorithm spec (frozen 2026-11-29)

Pure function. No Forge imports. Implemented in `src/scoring.js`,
tested in `test/scoring.test.js` with plain `node --test`.
The Forge resolver will call this same file with live Jira /
Confluence data in the Dec build.

## Inputs

```js
{
  version: { id, name },                       // Jira version being scored
  issues: Issue[],                             // issues with fixVersion = version
  reviewIssues: ReviewIssue[] | null,          // issues in a review status; null = no data source
  pages: Page[] | null,                        // null = no Confluence data source
  now: string,                                 // ISO date, injected for tests
  config: Config                               // optional overrides (see below)
}

Issue = {
  key: 'PROJ-123',
  statusCategory: 'new' | 'indeterminate' | 'done',  // falls back to status name
  status: 'In Progress',
  priority: 'Blocker' | 'Highest' | 'High' | 'Medium' | 'Low' | 'Lowest',
  assignee: 'account-id' | null,
  estimate: number | null,                     // story points (or hours); null/0 = none
  duedate: 'YYYY-MM-DD' | null,
  blocks: string[],                            // keys this issue blocks (in-version)
}
PullRequest = {
  id, title, state: 'OPEN' | 'MERGED' | 'DECLINED',
  approved: boolean,                           // every required reviewer approved
  buildStatus: 'SUCCESSFUL' | 'FAILED' | 'INPROGRESS' | 'NONE',
  issueKeys: string[],                         // linked issue keys (in-version)
}
```
(RETAINED for a possible post-core Bitbucket OAuth stretch. The core
engine does NOT use it: Atlassian's dev-info endpoint
`/rest/dev-status/1.0/issue/detail` is not a public API — Forge apps get
401 "scope does not match", and the `jira:atlassian-external` scope is
internal-only. See `API.md`.)

```js
ReviewIssue = {
  key: 'PROJ-123',
  status: 'In Review',                         // status name as shown in Jira
  updated: ISO string,                         // last update timestamp
}
Page = { id, title, lastModified: ISO string }
```

Only **open** issues count (statusCategory !== 'done'; fallback: status name
not matching /^(done|closed|resolved)$/i). Closed issues never deduct.

## Scoring — start at 100, deduct, clamp 0–100

| Signal | Weight | Rule |
|---|---|---|
| Open blockers | 30 | −10 per open blocker, cap −30. A blocker is an open issue that **blocks another in-version issue** OR has priority `Blocker`. Deduped by key. |
| Unassigned / unestimated | 20 | −3 per open issue with no assignee (cap −12); −2 per open issue with no estimate (cap −8). |
| Stale code reviews | 20 | −2 per issue sitting in a review status (cap −10); −3 more per review untouched for longer than `reviewStaleDays` (default 5) (cap −10). The resolver picks review statuses by matching status names against /review/i, with an admin-configurable override. |
| Overdue | 15 | −5 per open issue with duedate before `now` (cap −15). |
| Stale pages | 15 | −5 per linked Confluence page not updated in `staleDays` (default 90) (cap −15). |

## Verdict

- `score >= 90` → **GO**; `>= 70` → **CAUTION**; else **NO-GO**.
- **Missing data is honest, never faked.** `reviewIssues: null` or
  `pages: null` means "no data source" (e.g. judge's site has no
  Confluence installed). That dimension is excluded, the result is flagged
  `partialData: true` with `missingSignals` listed, and the verdict is
  **capped at CAUTION** — a GO requires every signal present (an empty
  array `[]` is data: zero items, zero deductions, no cap).
- Zero issues in the version → `score: null`, verdict **NO_DATA**
  ("nothing to score — add issues to this version").

## Output

```js
{
  score: number | null,          // 0–100
  verdict: 'GO' | 'CAUTION' | 'NO-GO' | 'NO_DATA',
  partialData: boolean,
  missingSignals: string[],      // e.g. ['stalePages']
  deductions: number,            // total points deducted
  breakdown: [{                   // one entry per signal, in weight order
    signal: 'blockers' | 'assignment' | 'review' | 'overdue' | 'stalePages',
    weight: number,
    deduction: number,
    status: 'ok' | 'warn' | 'fail' | 'nodata',
    items: [{ label, detail }]   // evidence, e.g. 'PROJ-123 — Blocker, open, blocks PROJ-120'
  }],
  counts: { issues, openIssues, blockers, unassigned, unestimated, reviewIssues,
            staleReviews, overdue, stalePages },
  summary: string                // one line, e.g. '72 · CAUTION — 2 open blockers, 3 unassigned, 2 stale reviews'
}
```

## Config (defaults, overridable per project in Forge storage)

```js
{
  weights: { blockers: 30, assignment: 20, review: 20, overdue: 15, stalePages: 15 },
  perBlocker: 10,
  perUnassigned: 3, unassignedCap: 12,
  perUnestimated: 2, unestimatedCap: 8,
  perReviewIssue: 2, reviewPileCap: 10,
  perStaleReview: 3, staleReviewCap: 10,
  reviewStaleDays: 5,
  perOverdue: 5, overdueCap: 15,
  perStalePage: 5, stalePageCap: 15,
  staleDays: 90,
  bands: { go: 90, caution: 70 }
}
```

Dimension caps equal their weights: no single signal can zero the score
alone, and a perfect signal never donates points to cover another.
