# ShipCheck — Privacy Policy

Last updated: 2026-12-21

ShipCheck is an Atlassian Forge app that scores the release readiness of a
Jira version (0–100, with a GO / CAUTION / NO-GO verdict) from signals in
Jira and, optionally, Confluence.

## What the app accesses

ShipCheck runs entirely inside your Atlassian site on the Forge platform.
When you score a version, it reads, through Atlassian's APIs and only
within your site:

- Jira issues in the selected version (status, priority, assignee
  presence, estimates, due dates, issue links);
- Confluence pages linked from those issues (title and last-updated
  time), if the app is also installed on Confluence.

All API scopes are read-only, plus `storage:app` for the app's own
storage described below.

## What the app stores

ShipCheck stores data only in Forge app storage **inside your own
Atlassian site**:

- per-project settings (signal weights and stale-window thresholds);
- score history snapshots per version: timestamp, version id/name, score,
  verdict, per-signal deductions, and issue counts (capped at 20
  snapshots per version).

No data is sent to the developer or to any third party. ShipCheck has no
external servers, no analytics, and no tracking. The developer cannot see
your issues, pages, scores, or settings.

## Personal data

ShipCheck does not collect personal data for the developer. Issue and page
content is read only to compute the score in your site and is not copied
out of your site. Uninstalling the app removes its access; stored
snapshots and settings remain subject to Atlassian's app-storage
retention for your site.

## Contact

Questions: huangjun9081@gmail.com
