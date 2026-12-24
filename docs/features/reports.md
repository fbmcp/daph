# Reports

A report is a document for people who do not open daph: headings, text, charts, tables and figures, in order. Users
write it by hand, let the assistant draft it, or both, and export it as **PDF** or **Word (DOCX)**. **Reports** in the
top bar opens `/reports`.

fbmcp-c stores the reports ([report documents](../../../fbmcp-c/docs/features/report-documents.md)). daph builds the
files in the browser, so no data goes to another server to make them.

## Automatic reports

fbmcp-c makes reports of a workspace by itself, daily, weekly or monthly
([automatic reports](../../../fbmcp-c/docs/features/automatic-reports.md)). Monitoring workspaces have them.

- **Automatic** on the Reports page lists them by workspace, the newest period first. A workspace's header links to its
  **Latest report**.
- Everything in them is calculated. When AI mode is on, an AI summary follows under the calculated one, marked
  **✦ Written by the assistant**. When there is none, the report says why.
- They are read-only. **Make a copy** gives a private draft with the same content to change.
- **"More data of these days arrived"** means the numbers are not complete. An operator or admin presses **Make it
  again** to read them again; that replaces the report for everyone.
- Operators and admins can delete one. It does not come back by itself.
- **Settings > Automatic reports** sets which ones are made ([settings.md](settings.md)).

## The list

- **Start from a template**: one per vertical this installation has (Weekly operations, Term report, Monthly occupancy,
  Market review, Price report) and a general Data overview. A template is the report's title, period and sections: a
  heading and an empty paragraph for each, with the question the section answers as a hint.
- **New report**: an empty one.
- **Your reports** and **Shared with everyone**, newest first. A user has at most 100 reports.
- From the chat, **Add to report** puts an answer in a new or existing report ([ai-mode.md](ai-mode.md)).

## Writing

- **Blocks**: Heading (three levels), Text, Chart, Figures (up to 8 label, value and note), Table and Page break. Hover
  a block to move it up or down, or remove it.
- A chart in an automatic report has only its kept numbers, so in a copy it stays as it is; add a chart to show new ones.
- **Text** takes `**bold**`, and lines starting with `- ` become a list.
- **Chart** opens the same form as dashboard tiles. A draft's charts show the latest numbers.
- **Table**: one row per line, cells separated by `|`; the first line is the header.
- **Period**: 24 hours, 7, 30 or 90 days, or 12 months, counted back from the **newest ingested data**, not from
  today. An archive of last year's logs reports on last year, not on empty days. **Custom dates** picks the first and
  last day (UTC, at most 366 days). The line under the title says which days the report covers, for example "Covers
  29 Nov – 5 Dec 2025 (UTC) · the 7 days up to the newest data (5 Dec 2025)". Custom dates after the newest data are
  flagged. The period applies to every chart in the report, and the assistant is given its exact days.
- **Everyone can read it** shares the report read-only with every signed-in user. Only the owner changes it.
- daph saves about a second after the last change. When someone changed the report somewhere else in the meantime,
  daph stops saving and asks to reload, so neither version is lost unseen.

## Drafting with the assistant

With AI mode on, the editor drafts in two steps:

1. **Draft the sections**: optionally say what the report should cover. The assistant reads the data and proposes a
   title and up to 7 sections. Change, remove or add sections, or discard them.
2. **Write the sections**: the assistant writes the sections one by one, in report order. The editor shows which one
   it is writing ("Writing section 2 of 5: Channels…"). A section goes into the report as soon as it is written, and
   is saved about a second later, while the next one is being written. **Stop** stops it and keeps the sections
   already written.

Each section carries its data: its text and 1-2 charts of the numbers the text talks about. When the assistant writes
a section without showing a chart, it is asked once to add one. When it shows charts but does not say which to keep,
the editor places the first two it showed.

**Write the empty sections** fills the empty sections of a template, or ones that failed.

Text the assistant wrote is marked **✦ Written by the assistant**, with the data it read. Its buttons **Clearer**,
**Shorter**, **Longer** and **Translate…** rewrite one paragraph; the rewrite keeps the numbers, because the assistant
gets no data tools for it.

## Final reports

**Finalise** reads every chart's numbers once and keeps them in the report. A period such as "7 days" becomes the exact
days it covered then, so the report always says which days its numbers are for. A final report shows and exports those
numbers, so it reads the same next month. It can no longer be edited.

- **Update the numbers** reads every chart again. Text the assistant wrote is then marked "Check it still matches
  them", and the report becomes a draft again. The numbers are for the same days; pick a period again to cover
  newer data.
- **Edit again** turns it back into a draft with the same numbers.

## Export

**PDF** and **Word** download the report:

- A title page (title, the days it covers, draft or final date, author), then the content.
- Each page after the first has the title at the top, and the product name and page number at the bottom.
- Charts are pictures drawn from the numbers in daph's light theme, sharp enough to print. A chart with a table shape
  (a grid of two factors, a spread) becomes a table.
- A draft's charts are read when it is exported; a final report's are its kept numbers.
- The PDF uses the Roboto font, which has Greek and Cyrillic letters. The Word file uses Arial.

The export code (about 1.7 MB for the PDF library and its font) loads only when a user exports.
