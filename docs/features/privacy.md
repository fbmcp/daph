# Privacy: Own Data, Deleting an Account, Guests

`/settings/privacy` and `/cookies` exist in every installation. The rest, and the parts of `/settings/privacy` about the user's own account, exist where `accountsUrl` is set. `fbmcp-accounts` and `fbmcp-gateway` do the work. `AccountsRepository`, `HousesRepository`, `GuestAiRepository` and `KeepingRepository` (`src/app/data/`) are the only objects that call them.

## Routes

| Route | Opens for | Page |
|---|---|---|
| `/settings/privacy` | signed-in users | `PrivacyPage`: download my data, what the AI may read, how long things are kept, the texts, delete my account |
| `/my-data` | signed-in users | `MyDataPage`: behind the link in the email, makes and saves the ZIP |
| `/stop-deletion` | everybody | `KeepAccountPage`: behind the link in the warning, keeps the account |
| `/cookies` | everybody | `CookiesPage`: the cookies, and what stays in the browser |
| `/administration/departures` | `users.manage` | `DeparturesSettings` ("Deleted accounts"): starts a deletion for a user who asked by email, and lists each with its step and what it waits for |

## Own Account

- `OwnAccountStore` (`privacy/own-account.ts`) holds what is known about the user's own account, for all components.
- `AccountLine` stands under the header. It says when the account is going to be deleted, with a button to keep it, and it asks the user to agree when the terms have a new version.
- The links in the emails carry their secret behind the `#`, which no server sees. The page takes it out of the address at once (`secret-link.ts`). Nothing happens before the user presses the button, because mail programs open links by themselves.
- Both the copy and the deletion ask for the second step again after 15 minutes ([sign-up.md](./sign-up.md)).
- When the time of the deletion has come, `core/browser-data.ts` removes what this browser kept about the user, also without a sign-in.

## The AI and Guests' Texts

`AiAgreement` (`houses/ai-agreement.ts`, with `AiAgreementBloc`) asks an owner whether the AI may read their guests' reviews, and once more for their messages. It names the servers that the texts go to, what is taken out before, and that the last choice of any owner counts for a house with several owners.

- On the Reviews and Messages pages it shows while an admin has switched the AI on and the owner has not decided, or agreed to other servers than there are now.
- On `/settings/privacy` it always shows, for owners, with a button to agree or to stop it.
- The decision is sent with the servers that the owner saw. When the texts go elsewhere by then, the service refuses, and the page shows where they go now.

## One Guest

`GuestData` (`houses/guest-data.ts`) stands in the details of a stay, for the owner only:

- **Download a copy** saves a page that the guest can read, with all their stays and messages. **Copy for other programs** saves the same as JSON. Of a long conversation it holds the newest 1000 messages, and says so.
- **Delete this guest** explains what goes and what stays, and then deletes. While the guest still has a stay to come, the service refuses and the page shows the reason. What the owner wrote about a guest elsewhere, such as in a task, stays. The calendar shows the nights without a name from then on.

## Texts

The portal writes no legal text. It links to the addresses of the installation: terms, privacy notice, processing agreement, suppliers, and the notice for guests. How long things are kept comes from the services (`GET /keeping-periods`), so the page shows what the deletion really uses.
