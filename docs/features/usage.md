# Usage

Admins can see how long each user was active in daph, where, and what they did there (`src/app/usage/`, route `/settings/usage`, the
**Usage** link in the Settings menu; `/usage` redirects there). Everyone else does not see the link, and the route sends them to the Overview. fbmcp-c
checks the `admin` role too: `GET /api/v1/usage` is admin only. The storage and the API are described in
`fbmcp-c/docs/features/usage.md`.

## What is measured

`UsageTracker` (`core/usage.ts`) starts once the user's name has loaded and runs for the life of the tab.

- **Active time.** A tick every 5 seconds adds 5 seconds to the current page and section if the tab is visible and the user
  moved, clicked, scrolled or typed in the last minute (`activeSeconds`, `core/usage-model.ts`). A tab left open on its own
  adds nothing.
- **Page and section.** `placeOf` turns the URL into two words, such as `explore` and `flows`, or `settings` and `agents`.
  Explore splits into `events`, `events-categories`, `events-lines` and `flows`.
- **Actions.** `actionsBetween` compares the URL before and after a navigation: opening a run, a dashboard or a workflow, and
  changing what Explore shows (workflow, rule, category, view, tab, range, source, outcome, measure, scale, layout, row).
  The assistant calls `tracker.action('ai.asked')` for each question. Mutations (saving a config, cancelling a run) are not
  repeated here: fbmcp-c already records them in `portal_actions` (`GET /api/v1/activity`).
- **Sessions.** One random id per browser tab.

Every 30 seconds, and when the tab is hidden or closed (`visibilitychange`, `pagehide`, sent with `keepalive`), what was gathered
goes to `POST /api/v1/usage` in batches of up to 100 events. A failed call loses only that batch.

## What is never sent

URLs, query strings, search text (Explore's search only records that a search happened), field values, keystrokes and the
text of assistant questions. A view is two words; an action is a name and, for some, an id (a workflow, rule or run id) cut to
128 characters. fbmcp-c checks each value against a fixed pattern and refuses the batch otherwise.

## The page

- A range (7, 30 or 90 days) and, in the URL, `?range=` and `?user=`.
- Totals: active time, active users, sessions, time per session.
- Active time per day (UTC).
- **Users**: active time, sessions, actions, the page they spend most time on, last seen. Click one to see only them.
- **Where the time went**: time per page and section, with the number of users.
- **What they did**: actions with the thing they were done to.
- For one user: **Recent sessions** (start, active time, pages, actions).

In mock mode (`config.json` `"mock": true`) the page shows generated users and the tracker's reports are accepted and dropped.
