# ShipCheck — Box runbook (parent browser tasks)

The full app is built and verified in the sandbox. These steps MUST run
on the Simular Box (the sandbox Forge CLI hangs forever). Drive the Box
console/terminal through browser tasks; the Box Chrome is already signed
in to the user's Google account (huangjun9081@gmail.com).

Box facts (verified Dec 3): forge 14.2.0, Node v24.21.0,
`/opt/node/24.21.0/bin/forge` (add to PATH or use the full path;
plain `npm install -g` fails EACCES, sudo is needed — already installed).
Console: https://box.simular.ai/box/cb-7c8c93555640
Repo (private): https://github.com/9081-ux/shipcheck (branch main)
Dev site: https://huangjun9081.atlassian.net (Jira + Confluence + Service Collection)

## Step 1 — Clone and log in

```bash
export PATH=/opt/node/24.21.0/bin:$PATH
forge --version          # expect 14.2.0 in ~1s
git clone https://github.com/9081-ux/shipcheck.git
cd shipcheck
forge login              # OAuth in the Box's Chrome — Atlassian account
                         # huangjun9081@gmail.com. If a login window does not
                         # appear, run `forge login` again; do NOT paste any
                         # password into the terminal.
```

## Step 2 — Build the Custom UI (forge deploy does NOT do this)

```bash
cd static/shipcheck-ui && npm install && npm run build && cd ../..
# Expect: "built in ~2s", build/index.html with ./assets/... paths.
# If the build fails, STOP and report the error — do not deploy a
# stale or missing build/ (the manifest points at static/shipcheck-ui/build).
```

## Step 3 — Backend deps, lint, register, deploy

```bash
npm install              # root: @forge/api 8.5.1, @forge/kvs 2.1.3, @forge/resolver 2.0.2
forge lint               # expect 0 errors. If it offers --fix for scopes, run `forge lint --fix`.
forge register           # first time only; writes the real app id into manifest.yml
git add manifest.yml && git commit -m "Register Forge app id" && git push
forge deploy             # development environment; expect "deployed successfully"
```

Known traps already handled in code (do NOT "fix" these):
- Storage is `@forge/kvs` (`kvs.get/set`), NOT `storage` from `@forge/api`
  (removed in @forge/api 8.x). Manifest carries the `storage:app` scope.
- Vite `base: './'` — deployed Forge CDN paths break on absolute asset URLs.
- JQL search is POST `/rest/api/3/search/jql` (legacy `/search` was removed).
- Bitbucket dev-info is NOT used (not a public API).

## Step 4 — Install on the dev site

```bash
forge install --site huangjun9081.atlassian.net --product jira
forge install --site huangjun9081.atlassian.net --product confluence
```

Accept the scope consent screens in the browser (read:jira-work,
read:jira-user, read:confluence-content.summary, storage:app). If an
install asks for a product the site lacks, report it — do not skip.

## Step 5 — Seed test data (browser, on the dev site)

Create a Jira project (key `SHIP`, any template with a review status —
if the default workflow has no "In Review" status, add one or use the
Settings tab's review-status override later). Two versions:

**Version 1.0 "messy" — must score CAUTION/NO-GO, all five signals firing:**
- SHIP-1: priority Blocker, open, blocks SHIP-2
- SHIP-2: open, unassigned, no estimate, due date in the past
- SHIP-3: status "In Review", untouched 5+ days (set updated by creating it
  early in the session, or leave it and score later)
- SHIP-4: open, unassigned, no estimate
- Link a Confluence decision page to SHIP-1 (issue → Add link → Confluence
  page). Staleness is 90 days by default and Confluence cannot backdate a
  page, so do NOT fake the date. Verify the pages signal honestly in two
  steps: (a) today, the freshly linked page must count as FRESH (0
  deduction — the data path works); (b) set "Page stale after (days)" to 1
  in the Settings tab and re-score the NEXT day — the same page must then
  deduct 5 points. The stale computation itself is already covered by unit
  tests; this only proves the live wiring.

**Version 1.1 "clean" — must score 100 GO:**
- 2–3 issues, all assigned, estimated, not overdue, no blockers, none in
  review, no stale linked pages.

## Step 6 — End-to-end verification (browser, in Jira)

1. Open the SHIP project → **ShipCheck** in the project nav.
2. Score 1.0: expect CAUTION (or NO-GO), deductions listed per signal,
   evidence items link to the real issues/pages.
3. Score 1.1: expect 100 GO.
4. History tab: both scores appear; re-score 1.0 after closing SHIP-1 and
   watch the score climb (the demo story: 58 CAUTION → 91 GO as blockers close).
5. **Partial-data path:** score 1.0 BEFORE the Confluence install (or
   uninstall from Confluence): the stale-pages signal must read "No data",
   the banner must say the verdict is capped at CAUTION, and the score must
   NOT invent page deductions. Then install on Confluence and re-score.
6. Settings tab: change a weight, save, re-score — the score must move.

## Step 7 — Evidence to bring back

- `forge deploy` success output + app id (from manifest.yml after register)
- Installed app URL (Jira project page URL) + confirmation the page renders
- Scores observed: 1.0 (messy) = ?, 1.1 (clean) = ?, partial-data run = ?
- Any error text verbatim (forge logs: `forge logs --environment development`)

## If blocked

- `forge login` OAuth loop / no browser window: report exactly where it
  stalls (URL shown, account chooser, error text). Do NOT work around by
  creating a new Atlassian account — the dev site belongs to
  huangjun9081@gmail.com.
- `forge deploy` lint errors: paste the full lint output; the fix is in
  code, not in skipping lint (`--no-verify` is forbidden for the first deploy).
- Install consent fails: report the exact scope/product the site rejects.
