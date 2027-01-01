# People Who Help with Houses

Where `crudUrl` and `accountsUrl` are both set (`sharedHouses`), an owner can ask others to help with their houses. A person helps at a house as a **coordinator** or as a **cleaner**. The same user can own houses and help with others.

`fbmcp-crud` decides what each of them gets, and sends nothing more. `daph` only decides which pages to show: `Access` knows the permissions of the account, and `AssignedStore` (`src/app/assigned/assigned-store.ts`) the houses where the user helps.

## Invitations

1. In `/settings/people` the owner enters an email address, a role, the houses, and what the person may also see. `fbmcp-crud` asks for a sign-in of the last 15 minutes ([sign-up.md](./sign-up.md)).
2. The email links to `/invitation`. The secret stands behind the `#`, which no server sees. `InvitationPage` takes it out of the address at once and keeps it in the browser for 7 days (`src/app/core/invitation.ts`), so that it is still there after signing up.
3. Nothing is accepted before the user presses the button. Until then `/home` leads to the invitation.
4. The page says when an invitation is over, or was sent to another address than that of the account.

An account that was made only to accept an invitation has no market, boards or reports. When it adds its first own house, `MyHouses` gets a new token (`Access.renew`) and loads the portal again with all pages of an owner.

## People and Access (`/settings/people`, `PeoplePage`, `PeopleBloc`)

- The people, their houses, and their role at each. `Change` opens the form, where role and rights can differ from house to house.
- `Remove` takes everything away after a confirmation. It counts from the person's next request on.
- Open invitations, which the owner can take back.
- Who looked at which code, the latest first.

## My Work (`/assigned`, `AssignedPage`, `AssignedBloc`)

| Tab | Who | What |
| --- | --- | --- |
| To do | Everyone who helps | What changed since the last time, and the cleanings: late, today, the next 7 days, later, done. Coordinators also have the open tasks, can add one, mark one done and write comments. |
| Guests | Coordinators | Who stays in the next 90 days. Phone and email are read only when asked for, and only where the owner allows it. |
| Houses | Everyone who helps | The address, and the codes where the owner allows it. A code is read only when `Show the code` is pressed, and the page says that the owner sees it. |

`Report a problem` makes a task for the owner. The page asks for stays, tasks and codes only when the user has them.

The number beside `My work` in the top bar counts the changes that were not seen yet.

## What the Owner Sees of It

- **Cleanings** on `/tasks` (`HousesCleanings`): when they are due, which are late or urgent, and who did them.
- **Tasks**: who added one, and the comments (`TaskComments`, `src/app/houses/task-comments.ts`), which the owner and the coordinators share.
- **Codes** on the overview of a house (`HouseCodes`).

## Data Layer

`TeamRepository` holds the owner's calls, and `AssignedRepository` those of the people who help. Their types are in `src/app/data/models/team.ts` and `assigned.ts`.
