# Subjects: one subject across every dataset

A workflow's dataset can say who its rows are about: `dataset.subject`, for example
`{ "field": "subject_id", "label": "Subject" }` (fbmcp-w `docs/features/datasets.md`). Workflows whose subject field
is the same are linked: scores, incidents, survey answers and subject records all link by `subject_id`
(`linkedBy` in `core/dataset.ts`).

## Where linked subjects appear

Linked workflows appear together in the **Schools** dashboard (`workspaces/schools/`):

- **Subject directory.** The subjects with their rows in each linked workflow, searchable, with personal fields
  masked for users who are not admins (fbmcp-c `docs/features/datasets.md`).
- **Compare.** The panel below the directory ([subjects.md](#comparing) here) joins the linked workflows by subject
  and answers one question across them.
- **Watchlist and factor analysis.** The preset compares cohorts and rankings of subjects, using the subject field as
  the join key.

There is no separate `/subject` page. A subject is opened from the workspace dashboard, never from a standalone route.

## Ranking subjects

fbmcp-w adds up the subject field like a dimension, even when its role is `id` (fbmcp-w `docs/features/measures.md`).
The Workbench's "Group by" and the dashboards' measure tiles therefore offer it ("Subject (subject_id)",
`dimensionOptions` in `graphs/measures.ts`), for example subjects by their average score. A personal subject field is
never offered.

## Comparing

The Compare panel (`graphs/compare-panel.ts`) is embedded in the Schools dashboard. It asks one question across the
linked workflows: pick what to group the subjects by on the left (a measure's average, a row count, or a dimension such
as `sex` or `enrollment_month`) and what number to look at on the right. fbmcp-c joins the workflows by the subject
field (`POST /api/v1/measures/join`, fbmcp-c `docs/features/measures.md`); the maths is in `graphs/compare.ts`
(tested in `compare.spec.ts`).

- **Only related:** after the grouping is picked, the panel compares it with every number on offer in one go and the
  "look at" list keeps only the ones with a clear relationship (strongest first, with a strength word). The
  "Only related" box, on by default, can be cleared to see every field, grouped as related and not related. With no
  related field the panel says so and offers "Show all fields". A relationship needs a correlation of at least 0.15
  that is statistically clear (two numbers), or two groups of at least two subjects whose averages clearly differ (a
  category). The takeaway always agrees with this: a related field never says "little difference".
- **Plain-English takeaway:** above the table, a short summary states whether the groups actually differ (or how strong
  the correlation is for two numbers), compares the key group averages against the overall average, and flags small
  groups whose averages are less certain.
- **Shared-scale range & average plot:** every row shows the group count and share of total, its average, its middle 50%
  (25th–75th percentile), and—for a row count—the share with at least 1 row (`With ≥1 …`). A shared horizontal scale
  plots each group's average dot and middle-50% band alongside a dashed line for the overall average.
- **Two numbers** (score against incidents): subjects are ranked and cut into five bands of about equal size, with
  Pearson's `r`.
- **A category** (sex, enrollment month): one row per value, using `dataset.order` when set and date order for months.
- **Left out:** the panel says how many subjects had no value on a side. A subject with no incident rows counts as 0
  incidents; a subject missing from a snapshot does not count at all.
- **Click a row** to expand its subjects (the first 30).
