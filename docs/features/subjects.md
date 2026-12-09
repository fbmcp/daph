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
linked. It asks one question across them: pick what to group the students by on the left (a measure's average, a row
count, or a dimension such as `sex` or `enrollment_month`) and what number to look at on the right. fbmcp-c joins the
workflows by the subject field (`POST /api/v1/measures/join`, fbmcp-c `docs/features/measures.md`); the maths is in
`graphs/compare.ts` (tested in `compare.spec.ts`).

- **Two numbers** (grade against incidents): students are ranked and cut into five bands of about equal size. Each band
  shows its count, average, middle half and, for a row count, the share with any (a "with any" of 0% in every band means
  no link). A line above says how strong the relation is, with Pearson's r.
- **A category** (sex, enrollment month): one row per value with the same numbers. Months come in date order.
- **Left out:** the panel says how many students had no value on a side. A student with no incident rows counts as 0
  incidents; a student missing from a snapshot does not count at all.
- **Click a row** to list its students (the first 30), each linking to its subject page.
