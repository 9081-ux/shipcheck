# ShipCheck — Forge API notes (verified 2026-11-29)

Sources: Atlassian developer docs (manifest reference, jira:projectPage,
Jira scopes page, Custom UI guide) + Atlassian developer community
threads on dev-status. Re-verify against the live dev site in Dec.

## Module

- `jira:projectPage` — top-level page in Jira project nav.
  URL: `/jira/{projectType}/projects/{projectKey}/apps/{appId}/{envId}`.
- Custom UI, `layout: native` (default). Subpages only work with Custom
  UI (`view.createHistory()`); ShipCheck is one page, no subpages.
- Extension data via `@forge/bridge` `getContext()`: `project.id`,
  `project.key`, `project.type`.
- Custom UI scaffold: `forge module add` creates Vite + React under
  `static/<resource-key>`; manifest `resources` points at the `build`
  output. `forge create` template `jira-project-page` (Custom UI) is the
  starting point — but the app must be authored in the recorded session;
  if the CLI cannot run in the sandbox, hand-author the scaffold files
  (same layout the template produces) and let the CLI only
  register/deploy.

## Scopes (classic, declare in manifest; `forge lint --fix` can add them)

| Scope | Use |
|---|---|
| `read:jira-work` | Issues, JQL search, versions, remotelinks |
| `read:jira-user` | Assignee display names / avatars |
| `read:confluence-content.summary` | Confluence page title + last modified (v2 API) |

Notes:
- Write REST calls with **inline** `route` template literals
  (`api.asUser().requestJira(route\`/rest/api/3/...\`)`): `forge lint`
  only recognises inline endpoints; a helper that hides the path is
  silently skipped and the scope is never added. `forge deploy` runs
  lint and refuses on errors (CLI 13.3+).
- Adding/changing scopes needs a redeploy + reinstall/upgrade; plan
  scope changes early, not in the last days.
- **Cross-product install:** Confluence scopes only apply if the app is
  installed on Confluence too. Install on BOTH Jira and Confluence
  (the app is displayed in Jira only). Declare in the manifest:
  `app.compatibility: { jira: { required: true }, confluence: { required: false } }`.
  If Confluence is not installed, the stale-pages dimension returns
  `null` → partial-data path (honest, by design).

## Endpoints the resolver will call (all via `api.asUser()`)

1. Versions of a project:
   `GET /rest/api/3/project/{projectKey}/version`
2. Issues in a version (JQL, new search endpoint, paginate):
   `POST /rest/api/3/search/jql`
   body: `{ jql: "project = X AND fixVersion = Y", fields: ["status","priority","assignee","duedate","timeestimate","issuelinks","fixVersions","updated"], maxResults: 100 }`
   Response pages via `nextPageToken`.
   - Blocker detection: `issuelinks` entries with `type.name === 'Blocks'`
     (outwardIssue) pointing at another in-version issue; plus
     `priority.name === 'Blocker'`.
   - Estimate: `timeestimate` (seconds, original estimate) first; story
     points custom field only if the admin configures its field id
     (field ids vary per site — do NOT hardcode `customfield_10016`).
   - Review detection: project statuses from
     `GET /rest/api/3/project/{projectKey}/statuses`; match status names
     against `/review/i` (`In Review`, `Code Review`, …), admin override
     in app config. Review issues = open issues in those statuses;
     `updated` drives staleness.
3. Linked Confluence pages per issue:
   `GET /rest/api/3/issue/{key}/remotelink`
   Filter `object.url` matching the site's Confluence base
   (`/wiki/spaces/.../pages/<id>/...`); parse the numeric page id.
   Then `GET /wiki/api/v2/pages/{id}` → `version.createdAt`
   (last modified). If a URL won't parse, skip that link (no error).

## What is NOT available — do not build on it

- **`/rest/dev-status/1.0/issue/detail` (dev info: branches, PRs,
  builds) is not a public API.** Forge apps get
  `401 Unauthorized; scope does not match` for it; Atlassian states
  Open DevOps data is not available through public APIs, and the
  `jira:atlassian-external` scope is internal-only. This is why the
  "linked Bitbucket PRs" signal was replaced by Jira-native
  review-staleness (see CONCEPT.md). A real Bitbucket integration would
  need Forge `providers` (Bitbucket Cloud OAuth 2.0) + `remotes` egress
  — post-core stretch only, never on the demo path.

## Resolver shape (Dec build)

```
src/index.js          — resolver: getVersions, scoreVersion, getConfig, saveConfig, getHistory
src/scoring.js        — pure engine (DONE, tested 17/17)
src/jira.js           — Jira REST fetchers (versions, issues, statuses, remotelinks)
src/confluence.js     — Confluence page fetcher
src/storage.js        — Forge storage: config per project, score snapshots
static/shipcheck-ui/  — Vite + React Custom UI (dashboard + config + history)
manifest.yml          — see manifest-draft.yml (app id filled by `forge register`)
```

## Runtime

- `app.runtime.name: nodejs24.x` (recommended), `memoryMB: 256`,
  `architecture: arm64` is fine.
- No external egress, no secrets, no env vars in the core app.
- **Storage is `@forge/kvs`, NOT `storage` from `@forge/api`.**
  The legacy `storage` module stopped receiving updates in March 2025
  and is gone from `@forge/api` 8.x — importing it fails at runtime.
  Use `import { kvs } from '@forge/kvs'` (`kvs.get/set/delete`) and
  declare the `storage:app` scope in the manifest. Verified Dec 2026
  against @forge/api 8.5.1 / @forge/kvs 2.1.3 / @forge/resolver 2.0.2 /
  @forge/bridge 7.4.0 (the versions `forge create` resolves today).
