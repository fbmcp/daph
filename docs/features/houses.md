# Own-Houses Portal and Market Homes

When `config.crudUrl` is set, `daph` activates own-houses portal mode (`ownHousesPortal(config) === true`). The top navigation bar switches to house-centric sections (`Home`, `Houses`, `Calendar`, `Financials`, `Tasks`, `Messages` when `messagesUrl` is set, `Reviews`) with a separate `Market` button for ingested real-estate workspaces, and `WORDS` (`src/app/core/words.ts`) adapts portal labels (e.g. `workspace` -> `market`, `workflow` -> `data source`, `run` -> `update`).

## Routes

### Own-Houses Routes (`canMatch: [ownHouses]`, `canActivate: [signedIn, licensed]`)
- `/home` (`HousesHome`, `src/app/houses/houses-home.ts`)
- `/houses` (`MyHouses`, `src/app/houses/my-houses.ts`)
- `/houses/:houseId` (`HouseDetail`, `src/app/houses/house-detail.ts`)
- `/calendar` (`HousesCalendar`, `src/app/houses/houses-calendar.ts`)
- `/financials` (`HousesMoney`, `src/app/houses/houses-money.ts`)
- `/tasks` (`HousesTasks`, `src/app/houses/houses-tasks.ts`)
- `/reviews` (`HousesReviews`, `src/app/houses/houses-reviews.ts`)
- `/messages` (`Messages`, `src/app/houses/messages.ts`), only when `messagesUrl` is set. See [messages.md](./messages.md).
- `/market` (`MarketPage`, `src/app/workspaces/market-page.ts`)

### Market Listing and Map Sectors (under `/w/:workspace`)
- `/w/:workspace/homes` (`MarketHomes`, `src/app/homes/market-homes.ts`, `mode: 'homes'`)
- `/w/:workspace/map` (`AreaMap`, `src/app/homes/area-map.ts`, `mode: 'map'`)

People who help with somebody else's houses have pages of their own: [team.md](./team.md).

## Implemented Capabilities

- **Houses Home (`HousesHome`, `HousesHomeBloc`)**: Displays a greeting, portfolio verdict, actionable items requiring attention (`Needs you`, showing the first 5 with expansion), key financial figures (`homeFigures`), upcoming stays/events (`UpcomingList`), and per-house summaries. When no houses exist, prompts the user to create their first house (`/houses?add=1`).
- **Property Management (`MyHouses`, `HouseDetail`)**: Lists properties and opens per-house detail tabs (overview, stays/bookings, tenants, tasks, financials, market comparison via `house-market.ts` and `house-against-market.ts`, and platforms). `HouseDetail` holds the tabs and the forms; the stays, maintenance, financials, return and market parts are components of their own that share its BLoC. Supports creating and editing house records (`editor.ts`, `record-form.ts`, `stay-details.ts`).
- **Guests and tenants (`stay-details.ts`)**: The details of a booking or tenancy show its phone, email and code, and the person's other stays. The owner can say that someone with the same phone, email or full name is the same person, or that the other stays are someone else's. The contact is read only when a stay is opened (`HousesRepository.contact`). Its fields show in the form once it is read; saving before that leaves the contact as it is.
- **A guest who asks (`GuestData`, `guest-data.ts`)**: In the details of a stay, the owner saves a copy for the guest or deletes the guest's details ([privacy.md](./privacy.md)).
- **Good to know (`GoodToKnow`, `good-to-know.ts`)**: A section on the overview of each house where the owner writes what guests and tenants should know. Only the text is required; a question, a caveat and a topic are optional. Each entry says who may be told: only confirmed guests and tenants (the default) or anyone who asks. Entries of one topic are shown together, the first 5 until `Show all` is pressed. The entries of a house may have 5,000 characters together; `fbmcp-crud` refuses more and says how many are too many.
- **Codes (`HouseCodes`, `house-codes.ts`)**: The codes of a house's doors and lockers, on its overview, where people can be invited. A code is covered until the owner presses `Show`.
- **Booking Platform Sync (`HousePlatforms`, `HousePlatformsBloc`, `platforms-model.ts`)**: Integrates with Channex through `fbmcp-crud-real-estate` (polling every 10 seconds while the tab is open). Displays pending guest booking requests with clash warnings, accept/decline flows with structured decline reasons and guest messages, and an embedded Channex account-linking iframe (permitted by `CHANNEX_URL` in nginx `frame-src`).
- **Long histories (`HouseDetail`)**: Bookings, tasks and money entries of a house show the newest part first, how many there are, and a button for more. The house's calendar reads its bookings by period instead.
- **Booking Calendar (`HousesCalendar`, `CalendarRows`, `BookingCalendar`)**: Multi-house timeline calendar showing stays and occupancy across properties. `CalendarRows` draws the houses and days; `BookingCalendar` is the month of one house.
- **Financials (`HousesMoney`, `MoneyChart`)**: Tracks rental income, late rents, expenses, and cashflow charts across houses.
- **Tasks (`HousesTasks`, `tasks.ts`)**: Lists and manages maintenance, turnover, and operational tasks per house. Where people can be invited, a task also shows who added it and its comments (`TaskComments`), and `HousesCleanings` lists the cleanings of houses that have a cleaner.
- **Reviews (`HousesReviews`, `Reviews`, `ReviewsBloc`, `reviews-model.ts`)**: What guests wrote at Airbnb and Booking.com, on `/reviews` for all houses and in the `Reviews` tab of one house. Both draw the same component. `ReviewsSummary` shows the figures, and each `ReviewCard` holds the subjects (`ReviewTopics`) and the reply (`ReviewReply`) of one review.
  - Shows the scores per platform, what keeps coming up, how many guests like or complain about each subject, and every review with its English translation. Each figure links to the reviews behind it (`?topic=`, `?good=`, `?show=urgent|replies`).
  - The owner can correct the subjects of a review, make a maintenance task of a problem, and mark a danger as dealt with.
  - While the owner has not decided whether the AI may read their reviews, `AiAgreement` asks them above the figures ([privacy.md](./privacy.md)).
  - When the owner's AI limit for the month is used up (`limitReached`), a note says that new reviews are not sorted, get no suggested reply and are not marked as urgent until the next month.
  - A suggested reply is shown beside its English translation. `Approve and post` posts the text in the box, for that one review, after a confirmation that repeats the text. There is no button for several replies.
  - `HousesHome` lists dangers, repeated complaints and replies that are ready to read under `Needs you`. The first two have a `Create a task` button.
- **Asking Prices and Area Map (`MarketHomes`, `AreaMap`)**: Backed by `HomesRepository` (`src/app/data/homes.repository.ts`), displaying ingested asking-price listings and a geographic bubble/area map (`area-map-model.ts`, `charts/bubble-map.ts`) for real-estate workspaces.

## Shared Functions

The views, forms and BLoCs of `src/app/houses/` share pure functions, one file per subject:

| File | What it holds |
| --- | --- |
| `words.ts` | Labels, money, dates and places as text |
| `summary.ts` | Figures for the strips, the first sentence and the state on a card |
| `fields.ts` | The fields of every form, and the areas a house can be in |
| `drafts.ts` | What a form shows when it opens, and what is wrong with it before it is sent |
| `inputs.ts` | What a form sends to the API |
| `record-facts.ts` | The guest, money and rent facts of a record |
| `month-grid.ts` | Stays laid over the days of a calendar |

## Data Layer

- The domain types are in `src/app/data/models/`: `houses.ts` (houses, stays, prices, maintenance and money), `portfolio.ts` (figures of all houses together), `reviews.ts` and `platforms.ts`.
- `HousesRepository` (`src/app/data/houses.repository.ts`) calls `CrudApi` (`src/app/crud-api/crud-api.ts`) using generated OpenAPI functions from `api/crud-real-estate.openapi.json`.
- `HomesRepository` (`src/app/data/homes.repository.ts`) queries ingested market listing data from `fbmcp-c`.
