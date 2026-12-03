# ShipCheck — Jira release readiness verdict (Codegeist 2026)

One Jira version, one verdict: should we ship? ShipCheck scores a release
0–100 (GO / CAUTION / NO-GO) across five live signals, with every point
explained and linked to the exact issue or Confluence page behind it.

| Signal | Weight | Source |
|---|---|---|
| Open blockers | 30 | Jira |
| Unassigned / unestimated issues | 20 | Jira |
| Stale code reviews | 20 | Jira (review statuses) |
| Overdue issues | 15 | Jira |
| Stale linked Confluence decision pages | 15 | Confluence |

Missing data is labelled honestly, never invented: a signal with no data
source is excluded and the verdict is capped at CAUTION. See `SCORING.md`
for the full algorithm spec.

## Status

- Scoring engine: `src/scoring.js`, **44/44 tests pass** (`npm test`).
- Forge resolver + Jira/Confluence fetchers: `src/index.js`, `src/jira-api.js`,
  `src/confluence-api.js`; pure mapping/orchestration in `src/jira.js`,
  `src/confluence.js`, `src/orchestrate.js`, `src/config.js`.
- Custom UI (React + Vite): `static/shipcheck-ui/` — dashboard, history
  trend, per-project settings. **Vite `base: './'` is required** (deployed
  Forge CDN paths break on absolute asset URLs).
- Category: Apps for Software Teams. Dev site: https://huangjun9081.atlassian.net

## Build & deploy (on the Box — the sandbox Forge CLI hangs)

```bash
# 1. UI build first — forge deploy does NOT build Custom UI for you.
cd static/shipcheck-ui && npm install && npm run build && cd ../..

# 2. Backend deps + lint + register (first time only) + deploy.
npm install
forge lint
forge register        # writes the real app id into manifest.yml
forge deploy          # development environment

# 3. Install into the dev site (Jira; Confluence too, for the pages signal).
forge install --site huangjun9081.atlassian.net --product jira
forge install --site huangjun9081.atlassian.net --product confluence
```

Then open any Jira project → **ShipCheck** in the project nav, pick a
version, and score it. Seed data: create issues in a version covering all
five signals (a Blocker, an unassigned issue, an issue in "In Review" left
untouched 5+ days, an overdue issue, a Confluence page linked from an issue
and untouched 90+ days) plus a clean version that scores GO — and a
Confluence-less install to exercise the partial-data CAUTION path.

## What is NOT in the core

Linked Bitbucket PRs: Atlassian's dev-info endpoint
(`/rest/dev-status/1.0/issue/detail`) is not a public API — Forge apps get
401, and the `jira:atlassian-external` scope is internal-only. The
"stale code reviews" signal is the Jira-native replacement. See `API.md`.
