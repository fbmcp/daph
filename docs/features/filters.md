# Filters (the top bar)

A bar under the top navigation filters Overview, Explore, the fleet page and subjects at once. Every number and list
under it falls inside the filter. Dashboards keep their own filter bar, and Settings has none. Explore has no bar of its own: it only shows the scope
and a chip for a zoomed range.

## What it holds

- **Time.** A preset (24 hours, 7, 30 or 90 days) or a first and last UTC day.
- **Workflows.** The same picker as everywhere, with the user's groups.
- **Source.** A terminal or source name.
- **Conditions.** Any number (at most 5) on a **dimension** (school, classroom, sex) or a **measure** (age, grade) of
  the workflows in view. A dimension is "is one of" some values (the picker lists them with row counts) or "between"
  two numbers; a measure is "between". Personal, id, time and text fields are never offered.

## Conditions only reach datasets that have the field

The field list is built from the workflows in view, and each entry says how many have it ("school · 2 of 4"). A
condition applies to the datasets that have its field and leaves the others as they are. Its chip says so ("2 of 4",
dashed when not all), and the tooltip names them. Nothing is hidden because it lacks the field.

A condition on one dataset narrows the others through the subject. "School is A and age between 10 and 12" on the
students gives a set of students, and their grades and incidents are limited to them. This is the same join as
Compare (`POST /measures/join`, with `where`; fbmcp-c `docs/features/measures.md`). Each condition reads its field from
the first linked workflow (by id) that has it, and the page says which.

## What each page does with it

| Page     | Time | Workflows | Source | Conditions |
| -------- | ---- | --------- | ------ | ---------- |
| Overview | no, its windows are fixed (24 hours, the usual day) | narrows the cards | no | no |
| Explore  | yes | yes | yes | the lines list, when a condition has one value and every workflow in view has the field; Compare. The event charts count every line, because the summaries have no attribute filter |
| Fleet    | no, the last 24 hours | yes | yes | no |
| Subject  | yes | yes | no | yes: the list of subjects is the cohort (join), and Compare |

The bar says what the page does with the filter whenever something is set.

## The URL is the state

The bar writes the keys Explore already reads (`range`, `from`, `to`, `wf`, `t`) and one new key, `where`:
`where=school=A|B;age=r:10..12`. Conditions are split by `;`, a condition's values by `|` (each percent-encoded),
and a number range is `r:min..max`. Links between the four pages keep these keys (`FilterState.carry()`); links to
Dashboards and Settings do not, so a dashboard is never filtered by accident. Back, a reload and a shared link all
keep the filter.

## Saved filters

"Saved" in the bar lists the user's own filters. A click applies one (it writes the URL); a filter that is the one on
screen shows its name on the button. With anything set, "Save" asks for a name; the same name replaces the old one.
They are kept in fbmcp-c (`GET`/`PUT /api/v1/saved-filters`, fbmcp-c `docs/features/saved-filters.md`), one list per
user, saved whole with `If-Match`. A saved field or workflow that no longer exists just narrows nothing.

## Where it lives in the code

| File | What it does |
| ---- | ------------ |
| `filters/global-filter.ts` | The pure model: encode and decode the URL, which workflows have a field, matching, the join request for conditions, saved form. Tested in `global-filter.spec.ts`. |
| `filters/filter-state.ts` | `FilterState`: the filter read from the URL, `set()`, `carry()` for links. Inert off the four pages. |
| `filters/cohort.ts` | `Cohort.narrow()`: adds the time and the conditions to a join request. |
| `filters/global-filter-bar.ts` | The bar, in the app shell. |
| `core/saved-filter-store.ts` | `SavedFilterStore`, like the workflow groups store. |
