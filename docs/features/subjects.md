# Subjects: one student across every dataset

A workflow's dataset can say who its rows are about: `dataset.subject`, for example
`{ "field": "student_id", "label": "Student" }` (fbmcp-w `docs/features/datasets.md`). Workflows whose subject field
is the same are linked. The school demo links grades, incidents, survey answers and the student records by
`student_id`.

## The subject page

`/subject?field=student_id&id=STU-0412` (`subjects/subject-page.ts`) shows one subject in every linked workflow
(`linkedBy` in `core/dataset.ts`): for each, the rows whose field holds that value (a rows table with an `Attrs`
filter, every row, with or without a time). A row opens in Explore. With no id, the page lists the subjects (from the measures answer grouped by the subject field, with a row count and
the main measure's average) and a search box narrows the list; a click opens one. Personal fields stay masked for users who are not admins, as everywhere (fbmcp-c `docs/features/datasets.md`).

Ways in:

- **A row's details** (the row drawer in Explore): the subject field has an "Open student ›" link
  (`subjectOf` in `graphs/row-drawer.ts`).
- **Explore**: with one workflow picked that has a subject, the bar above its rows has "Find a student".

## Ranking subjects

fbmcp-w adds up the subject field like a dimension, even when its role is `id` (fbmcp-w `docs/features/measures.md`).
So the Measures and Breakdown panels offer it first in "By" ("Student (student_id)", `dimensionOptions` in
`graphs/measures.ts`), for example students by their average grade, and a view may use it as its `dimension`.
A personal subject field is never offered.

## Comparing

With no student picked, `/subject` opens with a Compare panel (`graphs/compare-panel.ts`) when two or more workflows are
linked. It asks one question across them: pick what to group the subjects by on the left (a measure's average, a row
count, or a dimension such as `sex` or `enrollment_month`) and what number to look at on the right. fbmcp-c joins the
workflows by the subject field (`POST /api/v1/measures/join`, fbmcp-c `docs/features/measures.md`); the maths is in
`graphs/compare.ts` (tested in `compare.spec.ts`).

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
- **Two numbers** (grade against incidents): subjects are ranked and cut into five bands of about equal size, with
  Pearson's `r`.
- **A category** (sex, enrollment month): one row per value, using `dataset.order` when set and date order for months.
- **Left out:** the panel says how many subjects had no value on a side. A subject with no incident rows counts as 0
  incidents; a subject missing from a snapshot does not count at all.
- **Click a row** to expand its subjects (the first 30), each linking to its subject page.
