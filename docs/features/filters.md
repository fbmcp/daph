# Filters and scope

Each surface filters what it shows and keeps the filter in the URL, so a reload, a Back step and a shared link
restore the same view.

## Look closer

The panel starts with the filters of the chart it was opened from, and narrows from there:

- **Metric, aggregation and group by** are the query itself, written as one sentence: one measure (or row count), one
  aggregation and zero, one or two dimensions.
- **Filters** are chips. A chip tests a field with equality, inequality, contains, a numeric range, is empty or is
  present. "Clear all" removes them.
- **Matching records** always uses the same filters plus a text search, kept in the URL.

## The Monitoring dashboard

The dashboard keeps its scope in the URL: the range or zoom, the selected workflows, the entity, a picked facet, rule
and outcome. A click on a KPI, a bucket, a fleet card or a facet updates that state, so the browser's back and forward
move through it. The breadcrumb's own back and forward move through the view's picks (including the Breakdown tab and the
records being open), and reset clears both.

The workflow filter offers the saved **workflow groups** or an explicit set of workflows.

## Custom dashboards

A dashboard has its own filter bar: one time range, workflow and terminal for every tile. Links from a dashboard never
carry another page's filter.

## Conditions across linked workflows

A condition on a dimension or a measure also applies to the workflows linked by a subject field. A condition on one
dataset narrows the others through the subject. Each condition reads its field from the first linked workflow that
has it.

Personal, id, time and text fields are never offered.
