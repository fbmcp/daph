# Own houses

With `crudUrl` in `config.json`, the portal is for the signed-in user's own houses. Home, the menu and the search are then
about them, and the market is a separate part:

| Address        | Page                                                                               |
| -------------- | ---------------------------------------------------------------------------------- |
| `/home`        | **Home**: what needs the user, the money, the next days, and each house.           |
| `/houses`      | **Houses**: all houses, with their figures. `?add=1` opens the form for a new one. |
| `/houses/{id}` | One house: its bookings, tenants, prices, maintenance and money.                   |
| `/calendar`    | **Calendar**: all houses side by side, two weeks or a month at a time.             |
| `/money`       | **Money**: the rents to collect, and a period's income, costs and profit.          |
| `/tasks`       | **Tasks**: the maintenance of all houses, by when it is due.                       |
| `/market`      | **Market** (on the right): the prices of one city, picked at the top. See below.   |

The houses do not belong to a market: one user can have houses in several cities. Without `crudUrl` these pages do not
exist, and `/home` is the Home of the workspaces ([workspaces.md](workspaces.md)). `crudUrl` therefore belongs in a
portal that is mainly for houses: its Home shows nothing about other data.

The houses come from fbmcp-crud's real-estate API; the market figures from fbmcp-c.

## Market

One city at a time (`/w/{slug}`), with its [asking prices](homes.md), sold prices and [map](map.md), where it has them.
Another city keeps the tab when it has it. Boards and Reports are linked in the header. A city is a workspace, so sources
with the same `dashboard.title` are one city.

Only operators and admins see Explore data, Upload data and the rules there, and one line when an update failed or a
connection is off.

## Search

The search box (Cmd-K) finds houses by name, address or city, and guests and tenants by name, with or without accents.
A guest or tenant opens the bookings of their house. Then come the question for the assistant, the pages, the market and
the settings.

## Ask

While the assistant is on, **✦ Ask** in the top bar answers questions about the houses: unpaid rents, free days, money, tasks,
guests and tenants. It only reads, and only the user's own houses ([ai-mode.md](ai-mode.md)).

## Who sees what

Every signed-in user, viewer included, may keep houses. Each house belongs to the user who added it (their Keycloak
`sub`). Nobody sees another user's houses, admins included: another user's house answers "not found".

## The Houses page

1. **One sentence** on what needs the user: overdue maintenance and rent, arrivals this week, tasks due
   within two weeks.
2. **Headline figures**: houses, occupancy this month, income this month (against last month), net this year, and
   maintenance (overdue or due soon). With enough entered, also the ROI of the houses that have one.
3. **The last 12 months**: income and costs per month, with the net under each month.
4. **Coming up**: guests and tenants arriving and leaving, rent and maintenance in the next 30 days, overdue first. Each line opens its
   house.
5. **One card per house**: its letting mode, state (overdue tasks and rents, open tasks or on track), this month's income, occupancy,
   the net of the last 12 months, the ROI, how it stands against similar homes, and the next thing coming up.

Each house has its own currency. When the houses have several, a switch picks the one the money figures are in: amounts are
never added across currencies.

Archived houses are listed under the cards and left out of every figure.

## A house's page

`/houses/{id}` has a header with Edit, Archive (or Restore) and Delete, the house's headline figures, and its
tabs. It opens on the overview. Another tab is in the address (`?tab=calendar`), so a link opens the same view.

- **Overview**: the 12 months of money, what is coming up, the **ROI** with the amounts behind it, the notes, and the
  **market** (below).
- **Calendar**: a month of this house only, Monday first, with each booking and tenancy drawn over its nights (the day it
  ends stays free) and the price of each night. Click a free day to add a booking from it (in a long let, a tenant), or a
  stay to see its [details](#a-stays-details). Tentative bookings are dashed, cancelled ones struck through and tenancies
  grey. It opens on the month of the data's today; the month stays while the tabs change and is not in the address. When
  the bookings or the tenants cannot be read, it says so and offers **Try again**, because an empty month would look free.
  - **Set prices** gives the nights of a range a price, a shortest stay or both: every night, only Friday and Saturday
    nights, or only the others. An empty field stays as it is; a
    checkbox takes the nights back to the usual price and stay. Own prices are bold in the calendar.
- **Bookings**: the list of the tenants, then of the bookings, newest first. A list that cannot be read says so and offers **Try again**. A night has one holder: a booking that is not
  cancelled and a tenancy may not overlap, so a house can be a short let in summer and a long let in winter.
  - **A booking from a platform** (Airbnb or Booking.com) belongs to that platform. Its form shows everything,
    with the guest's contact, but only the notes can change; a link opens the platform for the rest. When a platform sold a night
    that was already taken, both stays say **double booked** and turn red in the calendar.
  - **Tenants** have a start, an end or none, a monthly rent, a deposit and the day of the month the rent is due.
    **Mark paid** takes the oldest unpaid rent and adds it to the money tab with today's date; edit it there if another
    amount or day is right. Deleting that entry makes the rent unpaid again. Rent is asked for from the month the
    tenancy was added here, never for earlier months.
- **Platforms**: the house on Airbnb and Booking.com. The tab is there when the installation can sell on platforms and
  the house is a short let (or is on them already).
  - Guests who wait for an answer come first, with **Accept** and **Decline**. A yes is not possible while the nights are
    taken. A question can only be answered with an invitation to book.
  - One sentence says how the house stands. Before it can go on the platforms, the missing details are listed.
  - **Link an account** opens Channex's page over the portal, in a sandboxed frame. The address comes from fbmcp-crud and
    opens once. Until the account's existing bookings are here, all nights stay closed.
  - Each account has a state: on, reading bookings, off, or needs a setting (Airbnb must give the "Payout Amount").
  - **Take off the platforms** closes all nights there; bookings already made stay.
  - The tab looks for news every 10 seconds while it is open.
- **Maintenance**: add, edit and delete, and **Mark done** in one click. A finished task with a cost adds a cost to
  the money tab. A repeating task (monthly, quarterly or yearly) makes the next one when it is first marked done.
- **Money**: rent, bills and other income and costs. Confirmed bookings count as income by themselves.

The house's form has a part **For booking sites**: most guests, time zone, contact and map position. All are optional.

Deleting a house deletes all its bookings, tenancies, prices, maintenance and money; archiving keeps them.

## Against similar homes

The house's **market area**, picked from a list in its form, links it to the prices of that area: registered
sales and rents in Dubai, asking prices in Athens and Thessaloniki. The block shows only when fbmcp-c has such a city.

1. **One sentence**: "Your home is 7% above similar homes in Dubai Marina. Its rent is 11% below similar homes."
2. **Worth now** and **rent**, each on a bar with the typical range (the middle half) and the middle. Under it: which homes
   it is compared with, and how many. Without an own value, or in another currency, only the market shows.
3. **Prices here since** the year it was bought, beside how the house's own value moved.

- With a group of other sizes, amounts compare per m². A house's rent never does, because the registers measure houses
  differently.
- Only the area, type, bedrooms, size and purchase day are sent. The name, address and owner never are.
- Asking prices are always called that: "6% above the asking price of similar homes in Kalamaria". They have no "prices
  here since", and there a house's rent does compare per m², because one advert gives both.
- An area name that two cities have, such as Ampelokipoi, must be picked with its city.
- The source, where there is a register, is one faint line. fbmcp-c's `docs/features/homes.md` explains how similar homes are chosen.

## How the figures are counted

- **Income** is confirmed bookings (after fees) plus income entries. A booking's income is spread over its nights, so
  a stay across two months counts in both. A tenant's rent counts once it is marked paid.
- **Costs** are cost entries, including finished maintenance.
- **Occupancy** is nights with a guest or a tenant over available nights, for short-let houses only.
- **ROI** is income less running costs over the purchase price, for the last 12 full months. This month is left out,
  because it is not over. The mortgage is not a running cost: it is shown beside the ROI, with what is left after it.
  The portfolio's ROI adds up the amounts and the prices of the houses that have one, in one currency.

**The ROI is optional.** It needs a let house, a purchase price, income, and records that go back 12 full months. When
something is not there, the ROI is not there either: no empty box, no hint and no warning. Without running costs it is
called "ROI before costs". With an ROI, the card's net is the ROI's net, so the two agree.

fbmcp-crud computes every figure; daph only draws them.

## Home

Home is only about the user's houses: no market prices, no workspaces, and nothing on how data gets in. From top to bottom:

1. **One sentence**, the same as on Houses.
2. **Needs you**: guests who wait for an answer, double bookings, a problem with Airbnb or Booking.com, unpaid rents that
   are overdue, then overdue tasks. Each line has a button to the tab that solves it. Five show, the rest on **Show all**. Without any, the
   part is left out.
3. **Four figures**: income this month, profit this year, nights booked this month, and the rent still to collect this month.
   Without tenants the arrivals of the week take the fourth place. Houses in several currencies give each money figure a
   line per currency.
4. **Next 7 days**: arrivals, departures, rents and tasks, today included.
5. **Your houses**: a card each, with who is there now, who comes next, and this month's income.

Without a house, Home only asks for the first one.

```mermaid
flowchart LR
  home["HousesHome"] -- events --> bloc["HousesHomeBloc"]
  bloc -- "figures, one per currency" --> repo["HousesRepository"]
  bloc -- "who is where, 60 days" --> repo
  bloc -- "tenants and their rents" --> repo
  repo --> crud["fbmcp-crud"]
```

The calendar and the rents are read after the figures. When they fail, the page stays and leaves out what they say.

## Code

- `src/app/data/houses.repository.ts`: the only code that calls the generated fbmcp-crud client (`src/app/crud-api`).
  Writes forget the cached portfolio summary.
- `src/app/houses/home.ts`: what Home says, as pure functions.
- `src/app/houses/stay.ts`: what a stay's popup says, and where the calendar of all houses draws it, as pure functions.
- `src/app/houses/`: the pages, their BLoCs, the form and the pure models (`houses-model.ts`, `house-market.ts`).
- The client is generated from `api/crud-real-estate.openapi.json` with `npm run api:crud`, which copies the file from
  the sibling `fbmcp-crud` repository first.

## All houses in one calendar

**Calendar** (`/calendar`) has a row per house and a column per day. It opens three days before today and shows **2 weeks**
or a **Month** (31 days). The arrows move by one or four weeks, so some days stay in view, and **Today** goes back.

- A stay is drawn from the middle of the day it starts to the middle of the day it ends, so a departure and an arrival on
  one day both show. It says the guest and the platform. Cancelled bookings are left out.
- A click on a stay opens its details over the calendar; a click on a house's name opens that house's own calendar.
- A click on a free day adds a booking from it (in a long let, a tenant). **+ Add a booking** and **+ Add a tenant** ask for
  the house. A new tenant starts with the house's usual rent.
- While other days are read, the old ones stay, dimmed.

### A stay's details

Both calendars open the same popup:

| Stay                       | Shows                                                       | Buttons                       |
| -------------------------- | ----------------------------------------------------------- | ----------------------------- |
| A booking entered here     | Dates, nights, guests, status, money and notes              | Edit, Delete                  |
| From Airbnb or Booking.com | The same, with the guest's contact and the reservation code | Open the platform, Edit notes |
| A tenant                   | Dates, rent, deposit, the next rent and notes               | Mark paid, Edit, Delete       |

- A double booking names the stays it shares a night with, of those the calendar has read.
- The calendar of all houses knows the name, the dates and the platform at once, and reads the rest when the popup opens.
- Edit replaces the popup with the form. Cancel goes back to the popup, and Save to the calendar.

```mermaid
flowchart LR
  calendar["HousesCalendar"] -- events --> bloc["HousesCalendarBloc"]
  bloc -- "the days shown" --> repo["HousesRepository"]
  bloc -- "one house's bookings or tenants, when a stay is opened" --> repo
  bloc -- "saved, deleted, paid" --> repo
  calendar --> details["StayDetails"]
  house["HouseDetail"] --> details
  repo --> crud["fbmcp-crud"]
```

The first sentence of Home and Houses, and each card, say when a guest waits, a house is double booked or the platforms need the
owner. Such a card opens on the tab where it is solved.

## Money of all houses

**Money** (`/money`) starts with the rents:

1. **One sentence** on the rents: which are overdue, or that all are paid.
2. **Rents to collect**: every rent that is not paid, up to each tenant's next one, the oldest first. **Mark paid** writes
   the full rent as income of today.
3. **Income and costs** of a period: this month, this year, last year or 12 months. It shows the three totals, the
   months, what the income and the costs are made of, and each house's profit. Periods are whole months and include all of
   this month, so "this year" is the same as on Home.
4. **Rents, bills and other entries** of the period, with **Edit**. Bookings count by themselves and are not listed.

Houses in several currencies get a switch; amounts are never added across currencies. The rents are listed in all currencies.

## Tasks of all houses

**Tasks** (`/tasks`) lists the open tasks as Overdue, Next 7 days and Later, then what was done in the last 30 days. **Mark done**
plans the next one of a repeating task. A cost entered on a done task becomes a cost of its house.

On both pages a new record first asks for its house, unless there is only one. fbmcp-crud reads all active houses in one call
and adds up the money; every change goes to its own house.

```mermaid
flowchart LR
  tasks["HousesTasks + BLoC"] -- "open tasks, done since 30 days" --> repo["HousesRepository"]
  money["HousesMoney + BLoC"] -- "tenants, money and entries of a period" --> repo
  repo -- "reads: /maintenance /tenancies /money /ledger" --> crud["fbmcp-crud"]
  repo -- "writes: /houses/{id}/..." --> crud
```
