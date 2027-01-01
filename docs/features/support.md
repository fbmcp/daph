# Support Access

Where houses can be shared (`sharedHouses`), an owner can let one person of support look at their houses for a short time. `fbmcp-crud` decides what support gets and writes down each look. The code is in `src/app/support/`.

## Help from Support (`/settings/support`, `SupportPage`, `SupportBloc`)

For owners (`records.share`).

1. The owner picks houses and 1 hour, 1 day or 3 days. Houses with different owners need a code each.
2. The page shows a code once. It is kept in the state of `SupportBloc` only, so it is gone with the page. The owner tells it to support.
3. Below, the page lists when support could look, and what they looked at. `End now` ends it at once.

The page says what support sees and what it never sees.

## Support Desk (`/settings/support-desk`, `SupportDesk`, `SupportDeskBloc`)

For staff with `support.use`.

- A code opens the houses it is for, until its time is over. A wrong, used or ended code gives one and the same message.
- `Look` loads one house (`SupportHouseView`). Each press is a look that the owner sees, so nothing is loaded before, and the house is not in the address of the page.
- Nothing on the page changes anything.

Making a code and using one need a sign-in of the last 15 minutes ([sign-up.md](./sign-up.md)).

## Data Layer

`SupportRepository` holds the calls of both pages. Their types are in `src/app/data/models/support.ts`.
