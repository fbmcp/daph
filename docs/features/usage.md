# Usage

Admins can see how long each user was active in daph, where, and what they did there. The page is
`/settings/usage`; everyone else does not see the link, and the route sends them to their workspaces. fbmcp-c checks
the admin role too.

## What is measured

The tracker starts once the user's name has loaded and runs for the life of the tab.

- **Active time.** A tick every 5 seconds adds 5 seconds to the current page and section while the tab is visible and
  the user has interacted in the last minute. A tab left open on its own adds nothing.
- **Page and section.** The URL becomes two words, such as `w` and `workbench`, or `settings` and `agents`. The
  Workspaces hub, a preset dashboard and the Workbench are separate sections.
- **Actions.** A navigation records what was opened or changed: a run, a dashboard, a workflow, or what the Workbench
  or a dashboard shows. Assistant questions are recorded as actions. Mutations are not repeated here; fbmcp-c already
  records them in Activity.
- **Sessions.** One random id per browser tab.

Every 30 seconds, and when the tab is hidden or closed, the gathered events go to fbmcp-c in batches. A failed call
loses only that batch.

## What is never sent

URLs, query strings, search text, field values, keystrokes and the text of assistant questions. A view is two words;
an action is a name and, for some, an id. fbmcp-c checks each value against a fixed pattern.

## The page

- A range (7, 30 or 90 days), and a user filter, both in the URL.
- Totals: active time, active users, sessions, time per session.
- Active time per UTC day.
- **Users**: active time, sessions, actions, the page they spend most time on, last seen. Click one to see only them.
- **Where the time went**: time per page and section, with the number of users.
- **What they did**: actions with the thing they were done to.
- For one user: recent sessions with their pages and actions.
- **Assistant** (when daph has an assistant): questions and model tokens per user over 7, 30 or 90 days, today's
  tokens, and each user's daily limit when one is set. fbmcp-assist counts them; it keeps no questions or answers
  ([ai-mode.md](ai-mode.md)).
