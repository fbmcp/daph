# Reports

A report is a document for people who do not open daph: headings, text, charts, tables and figures, in order. Users
write it by hand, let the assistant draft it, or both, and export it as **PDF** or **Word (DOCX)**. **Reports** in the
top bar opens `/reports`.

fbmcp-c stores the reports ([report documents](../../../fbmcp-c/docs/features/report-documents.md)). daph builds the
files in the browser, so no data goes to another server to make them.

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
- **Text** takes `**bold**`, and lines starting with `- ` become a list.
- **Chart** opens the same form as dashboard tiles. A draft's charts show the latest numbers.
- **Table**: one row per line, cells separated by `|`; the first line is the header.
- **Period**: 24 hours, 7, 30 or 90 days, or 12 months. It applies to every chart in the report, and the assistant
  writes for it.
- **Everyone can read it** shares the report read-only with every signed-in user. Only the owner changes it.
- daph saves about a second after the last change. When someone changed the report somewhere else in the meantime,
  daph stops saving and asks to reload, so neither version is lost unseen.

## Drafting with the assistant

With AI mode on, the editor drafts in two steps:

1. **Draft an outline**: optionally say what the report should cover. The assistant reads the data and proposes a title
   and up to 7 sections. Change, remove or add sections, or discard the outline.
2. **Write the sections**: the assistant writes each section, a few at a time (as many as the model size allows), with
   charts it chose. Each section lands in its place, so the report keeps the outline's order. **Stop** stops it.

**Write the empty sections** fills the empty sections of a template, or ones that failed.

Text the assistant wrote is marked **✦ Written by the assistant**, with the data it read. Its buttons **Clearer**,
**Shorter**, **Longer** and **Translate…** rewrite one paragraph; the rewrite keeps the numbers, because the assistant
gets no data tools for it.

## Final reports

**Finalise** reads every chart's numbers once and keeps them in the report. A final report shows and exports those
numbers, so it reads the same next month. It can no longer be edited.

- **Update the numbers** reads every chart again. Text the assistant wrote is then marked "Check it still matches
  them", and the report becomes a draft again.
- **Edit again** turns it back into a draft with the same numbers.

## Export

**PDF** and **Word** download the report:

- A title page (title, period, draft or final date, author), then the content.
- Each page after the first has the title at the top, and the product name and page number at the bottom.
- Charts are pictures drawn from the numbers in daph's light theme, sharp enough to print. A chart with a table shape
  (a grid of two factors, a spread) becomes a table.
- A draft's charts are read when it is exported; a final report's are its kept numbers.
- The PDF uses the Roboto font, which has Greek and Cyrillic letters. The Word file uses Arial.

The export code (about 1.7 MB for the PDF library and its font) loads only when a user exports.
