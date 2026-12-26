# Asking prices

A sector of the real-estate workspaces (`/w/{slug}/homes`): how many homes are on the market, and what they ask. It
shows when the workspace has a workflow with `dashboard.role: listings`. With `dashboard.slots.region` it opens on that
region's areas, without the currency switch: the city is picked in the header. The data comes from fbmcp-c (`/api/v1/homes`).

**The page says nothing about how its figures are made.** Sources, joined adverts, what is left out and the state of the
matching are internal. They are explained in fbmcp-c's `docs/features/homes.md`, never on the page.

## The page

1. **Homes on the market**: one number. With more than one currency, a switch picks the market; it starts with the
   workspace's own.
2. **Asking prices**: homes, the middle price, the typical range (the middle half) and the price per m² or sq ft. For
   sale or for rent; by region, area, type or bedrooms. A click on a region opens its areas. Rows with fewer than four
   priced homes show no prices.
