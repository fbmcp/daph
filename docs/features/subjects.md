# Subjects: one subject across every dataset

A workflow's dataset can say who its rows are about: `dataset.subject`, for example
`{ "field": "subject_id", "label": "Subject" }`. Workflows whose subject field is the same are linked: scores,
incidents, survey answers and subject records all link by that field.

## Where linked subjects appear

Linked workflows appear together in the **Schools** dashboard:

- **Subject directory**: the subjects with their rows in each linked workflow, searchable, with personal fields masked
  for users who are not admins.
- **Compare**: joins the linked workflows by subject and answers one question across them.
- **Watchlist and factor analysis**: compares cohorts and rankings of subjects, using the subject field as the join
  key.

## Ranking subjects

The subject field counts as a dimension, even when its role is `id`. The Workbench's group by and the dashboards'
measure tiles therefore offer it, for example subjects by their average score. A personal subject field is never
offered.

## Comparing

The Compare panel asks one question across the linked workflows: pick what to group the subjects by on the left and
what number to look at on the right. fbmcp-c joins the workflows by the subject field.

- **Only related**: after the grouping is picked, the panel compares it with every number on offer and keeps the ones
  with a clear relationship, strongest first. A relationship needs a correlation of at least 0.15 that is
  statistically clear, or two groups whose averages clearly differ.
- **Plain-English takeaway**: a short summary states whether the groups differ, compares the key group averages with
  the overall average, and flags small groups.
- **Shared-scale plot**: every row shows the group count and share, its average and its middle 50%, with a dashed line
  for the overall average.
- **Two numbers**: subjects are ranked and cut into five bands, with Pearson's `r`.
- **A category**: one row per value, in `dataset.order` when set and date order for months.
- **Left out**: the panel says how many subjects had no value on a side.
- **Click a row** to expand its subjects.
