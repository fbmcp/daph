# My houses

The real-estate workspace has two sectors, switched in its header:

- **My houses** (`/w/{slug}/houses`): the signed-in user's own houses, with their bookings, maintenance and money.
- **Analytics** (`/w/{slug}`): the dashboards over the ingested sales data, as before.

My houses shows only when the workspace's preset is `real-estate` and `config.json` has `crudUrl`. Other workspaces
have only their analytics. The data comes from fbmcp-crud's real-estate API, not from fbmcp-c.

## Who sees what

Every signed-in user, viewer included, may keep houses. Each house belongs to the user who added it (their Keycloak
`sub`). Nobody sees another user's houses, admins included: another user's house answers "not found".

## The portfolio page

1. **One sentence** on what needs the user: overdue maintenance, arrivals this week, tasks due within two weeks.
2. **Headline figures**: houses, occupancy this month, income this month (against last month), net this year, and
   maintenance (overdue or due soon).
3. **The last 12 months**: income and costs per month, with the net under each month.
4. **Coming up**: arrivals, departures and maintenance in the next 30 days, overdue tasks first. Each line opens its
   house.
5. **One card per house**: its letting mode, state (overdue, open tasks or on track), this month's income, occupancy,
   the net of the last 12 months, the yield and the next thing coming up.

Archived houses are listed under the cards and left out of every figure.

## A house's page

`/w/{slug}/houses/{id}` has a header with Edit, Archive (or Restore) and Delete, the house's headline figures, and four
tabs. The tab is in the address (`?tab=bookings`), so a link opens the same view.

- **Overview**: the 12 months of money, what is coming up, the notes, and the **market**: the median sale price in
  the house's postcode district from the ingested sales, the median for its property type, and how the purchase price
  compares. The market block needs a sales workflow whose geography ends with a postcode district field.
- **Bookings**: add, edit and delete. Two bookings that are not cancelled may not overlap. **List** shows a table,
  newest first; **Calendar** shows a month, Monday first, with each booking drawn over its nights (the check-out day
  stays free). Click a free day to add a booking from it, or a booking to edit or delete it. Tentative bookings are
  dashed and cancelled ones struck through. The calendar opens on the month of the data's today; the choice of view
  and month stays on the page and is not in the address.
- **Maintenance**: add, edit and delete, and **Mark done** in one click. A finished task with a cost adds a cost to
  the money tab. A repeating task (monthly, quarterly or yearly) makes the next one when it is first marked done.
- **Money**: rent, bills and other income and costs. Confirmed bookings count as income by themselves.

Deleting a house deletes all its bookings, maintenance and money; archiving keeps them.

## How the figures are counted

- **Income** is confirmed bookings (after fees) plus income entries. A booking's income is spread over its nights, so
  a stay across two months counts in both.
- **Costs** are cost entries, including finished maintenance.
- **Occupancy** is booked nights over available nights, for short-let houses only.
- **Yield** is the net of the last 12 months over the purchase price.

fbmcp-crud computes every figure; daph only draws them.

## Home

When the user has at least one active house, **Needs a look** on Home starts with their overdue maintenance and
today's arrivals, departures and tasks. Below it, **Your houses** shows arrivals this week, overdue or due
maintenance, this month's income against last month, and the next five things after today. Each line links to its house.

## Code

- `src/app/data/houses.repository.ts`: the only code that calls the generated fbmcp-crud client (`src/app/crud-api`).
  Writes forget the cached portfolio summary.
- `src/app/houses/`: the pages, their BLoCs, the form and the pure model (`houses-model.ts`).
- The client is generated from `api/crud-real-estate.openapi.json` with `npm run api:crud`, which copies the file from
  the sibling `fbmcp-crud` repository first.
