# Filters and scope

There is no global filter bar any more, and saved filters are gone. Each surface filters what it shows and keeps the
filter in the URL, so a reload, a Back step and a shared link restore the same view.

## The Workbench

`graphs/query-workbench.ts` narrows one workflow:

- **Metric, aggregation and group by** are the query itself: one measure (or row count), one aggregation and zero,
  one or two dimensions.
- **Filters** are chips. A chip tests a field with equality, inequality, contains, a numeric range, is empty or is
  present. "Clear all" removes the chips. The chips and the metric/dimension choices live in the analyzer for the
  session; the range and entity under it come from the drill state in the URL.
- **Matching records** under the analyzer uses the same filters plus a raw-text search (`q`, kept in the URL).

## The Monitoring dashboard

`workspaces/shared/drill-context.ts` keeps the dashboard's scope in the URL: the range (or zoom), the selected
workflows, the entity (`@source`), a picked facet, rule and outcome. Clicking a KPI, a bucket, a fleet card or a facet
updates that state, and the breadcrumb shows the path with back, forward and reset.

The workflow filter itself offers the saved **workflow groups** (`ui/workflow-picker.ts`,
`core/workflow-group-store.ts`) or an explicit set of workflows.

## Custom dashboards

A dashboard has its own filter bar: one time range, workflow and terminal for every tile
(`dashboards/filter-bar.ts`). Links from a dashboard never carry another page's filter.

## Conditions across linked workflows

The pure model in `filters/global-filter.ts` still builds conditions on dimensions and measures and decides which
workflows have the field. `filters/cohort.ts` (`Cohort.narrow()`) adds the time and those conditions to a subject join:
a condition on one dataset narrows the others through the subject field. This is the same join as Compare
(`POST /measures/join`, with `where`; fbmcp-c `docs/features/measures.md`). Each condition reads its field from the
first linked workflow (by id) that has it.

Personal, id, time and text fields are never offered.

## Where it lives in the code

| File                                 | What it does                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------- |
| `filters/global-filter.ts`           | The pure model: which workflows have a field, matching values and ranges, the join request. Tested. |
| `filters/cohort.ts`                  | `Cohort.narrow()`: adds time and conditions to a subject join.                                      |
| `graphs/query-model.ts`              | The Workbench query: metrics, dimensions, filters, chart/table shaping and insights.                |
| `workspaces/shared/drill-context.ts` | The dashboard scope in the URL: range, workflows, entity, facet, rule and outcome.                  |
