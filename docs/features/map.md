# Map

A sector of the real-estate workspaces (`/w/{slug}/map`): where homes are dear or cheap, where prices move and where rent
pays, with the user's own houses on it. It shows when a workflow of the workspace has the slot `dashboard.slots.homes`
(Dubai's sales and rents) or the role `listings` (adverts). `dashboard.slots.city` names its city; without it the page has
its own city buttons. A workspace with only `slots.region` has no map. The data comes from fbmcp-c (`/api/v1/homes/places` and `/areas`), the houses from fbmcp-crud.

```mermaid
flowchart LR
  c["fbmcp-c<br/>areas, sales, rents"] --> bloc["AreaMapBloc"]
  crud["fbmcp-crud<br/>the user's houses"] --> bloc
  url["the address<br/>?show=&type=&area="] --> page["AreaMap"]
  page --> bloc
  bloc --> page --> map["BubbleMap (SVG)"]
```

## The page

1. **One sentence** with the answer, such as "Prices rose the most in Al Jaddaf (+17%) and fell the most in Um Suqaim Third
   (−6%)". It names only areas with at least 0.5% of all homes: in a small one, one new tower makes a record.
2. **The map**: a circle per area. Its size is the number of homes, its colour the figure. Pins are the user's own houses,
   and nothing else is a pin. Drag to move, + and − to zoom.
3. **The table**: every area, highest first, also those without a position, so the counts add up.
4. **The picked area**, by a click on a circle, a pin or a row: price, change, rent, yield, and the user's houses there.

| Show         | Colour                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------- |
| Prices       | The middle price per m².                                                                                      |
| Price change | Against the 12 months before: blue up, red down, grey under 3% (too small to tell).                           |
| Rents        | The middle rent of a year.                                                                                    |
| Rent yield   | A year of rent per m² over the price per m². Ready apartments only: the registers measure houses differently. |

All choices are in the address, so a link opens the same map. Off-plan and ready homes never mix.

## Paid and asking prices

Dubai's figures are what homes went for. Athens and Thessaloniki show what homes are offered for now, from the adverts of
[Asking prices](homes.md). A city has one or the other, never both, and an asking city says "asking prices" in its headline
and above the map. It offers only what its adverts can tell: prices per m² of all homes, apartments or houses, by bedrooms.
Price change, rents, yield and off-plan are not shown there, also when the address asks for them (`scopeIn`).

A house in such a city is compared the same way: "6% above the asking price of similar homes in Kalamaria".

A new area in Athens or Thessaloniki appears by itself once it has homes: fbmcp-c's list already holds every place there.
A name that is not in the list shows in the table only.

Circles without a figure lie under the others and have no name, and the map opens on the areas that have one.

## Drawn here, not by a map service

The coast and the positions come with fbmcp-c's answer, and daph draws them as SVG. No outside service is asked, so nobody
learns what a user looks at, and the content security policy stays closed. The credit for Dubai Land Department and
OpenStreetMap (Athens and Thessaloniki: OpenStreetMap alone) is one faint line under the map. OpenStreetMap's licence asks for it, so it must stay.

## Code

- `src/app/homes/area-map.ts`, `area-map.bloc.ts` and the pure `area-map-model.ts`.
- `src/app/charts/bubble-map.ts` draws; `src/app/charts/geo.ts` holds the geometry.
