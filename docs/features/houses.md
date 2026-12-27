# Own-Houses Portal and Market Homes

When `config.crudUrl` is set, `daph` activates own-houses portal mode (`ownHousesPortal(config) === true`). The top navigation bar switches to house-centric sections (`Home`, `Houses`, `Calendar`, `Money`, `Tasks`, `Reviews`) with a separate `Market` button for ingested real-estate workspaces, and `WORDS` (`src/app/core/words.ts`) adapts portal labels (e.g. `workspace` -> `market`, `workflow` -> `data source`, `run` -> `update`).

## Routes

### Own-Houses Routes (`canMatch: [ownHouses]`, `canActivate: [signedIn, licensed]`)
- `/home` (`HousesHome`, `src/app/houses/houses-home.ts`)
- `/houses` (`MyHouses`, `src/app/houses/my-houses.ts`)
- `/houses/:houseId` (`HouseDetail`, `src/app/houses/house-detail.ts`)
- `/calendar` (`HousesCalendar`, `src/app/houses/houses-calendar.ts`)
- `/money` (`HousesMoney`, `src/app/houses/houses-money.ts`)
- `/tasks` (`HousesTasks`, `src/app/houses/houses-tasks.ts`)
- `/reviews` (`HousesReviews`, `src/app/houses/houses-reviews.ts`)
- `/market` (`MarketPage`, `src/app/workspaces/market-page.ts`)

### Market Listing and Map Sectors (under `/w/:workspace`)
- `/w/:workspace/homes` (`MarketHomes`, `src/app/homes/market-homes.ts`, `mode: 'homes'`)
- `/w/:workspace/map` (`AreaMap`, `src/app/homes/area-map.ts`, `mode: 'map'`)

## Implemented Capabilities

- **Houses Home (`HousesHome`, `HousesHomeBloc`)**: Displays a greeting, portfolio verdict, actionable items requiring attention (`Needs you`, showing the first 5 with expansion), key financial figures (`homeFigures`), upcoming stays/events (`UpcomingList`), and per-house summaries. When no houses exist, prompts the user to create their first house (`/houses?add=1`).
- **Property Management (`MyHouses`, `HouseDetail`)**: Lists properties and opens per-house detail tabs (overview, stays/bookings, tenants, tasks, money, market comparison via `house-market.ts`, and platforms). Supports creating and editing house records (`editor.ts`, `record-form.ts`, `stay-details.ts`).
- **Booking Platform Sync (`HousePlatforms`, `HousePlatformsBloc`, `platforms-model.ts`)**: Integrates with Channex through `fbmcp-crud-real-estate` (polling every 10 seconds while the tab is open). Displays pending guest booking requests with clash warnings, accept/decline flows with structured decline reasons and guest messages, and an embedded Channex account-linking iframe (permitted by `CHANNEX_URL` in nginx `frame-src`).
- **Long histories (`HouseDetail`)**: Bookings, tasks and money entries of a house show the newest part first, how many there are, and a button for more. The house's calendar reads its bookings by period instead.
- **Booking Calendar (`HousesCalendar`, `BookingCalendar`)**: Multi-house timeline calendar showing stays and occupancy across properties.
- **Money (`HousesMoney`, `MoneyChart`)**: Tracks rental income, late rents, expenses, and cashflow charts across houses.
- **Tasks (`HousesTasks`, `tasks.ts`)**: Lists and manages maintenance, turnover, and operational tasks per house.
- **Reviews (`HousesReviews`, `Reviews`, `ReviewsBloc`, `reviews-model.ts`)**: What guests wrote at Airbnb and Booking.com, on `/reviews` for all houses and in the `Reviews` tab of one house. Both draw the same component.
  - Shows the scores per platform, what keeps coming up, how many guests like or complain about each subject, and every review with its English translation. Each figure links to the reviews behind it (`?topic=`, `?good=`, `?show=urgent|replies`).
  - The owner can correct the subjects of a review, make a maintenance task of a problem, and mark a danger as dealt with.
  - A suggested reply is shown beside its English translation. `Approve and post` posts the text in the box, for that one review, after a confirmation that repeats the text. There is no button for several replies.
  - `HousesHome` lists dangers, repeated complaints and replies that are ready to read under `Needs you`. The first two have a `Create a task` button.
- **Asking Prices and Area Map (`MarketHomes`, `AreaMap`)**: Backed by `HomesRepository` (`src/app/data/homes.repository.ts`), displaying ingested asking-price listings and a geographic bubble/area map (`area-map-model.ts`, `charts/bubble-map.ts`) for real-estate workspaces.
- **House-Scoped AI Chat**: `HouseQuestions` (`src/app/ai/house-questions.ts`) enables the top-bar `✦ Ask` button on own-houses routes when `AssistService` is available and `info.houses` is true, scoping questions to the user's houses or the currently open house.

## Data Layer

- `HousesRepository` (`src/app/data/houses.repository.ts`) calls `CrudApi` (`src/app/crud-api/crud-api.ts`) using generated OpenAPI functions from `api/crud-real-estate.openapi.json`.
- `HomesRepository` (`src/app/data/homes.repository.ts`) queries ingested market listing data from `fbmcp-c`.
