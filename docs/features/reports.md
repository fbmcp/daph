# Reports and Document Export

`daph` provides a block-based report editor for manual, AI-drafted, and automatically generated periodic reports, with client-side PDF and Word (`.docx`) export.

## Routes

- `/reports` (`ReportsPage`, `src/app/reports/reports-page.ts`, guarded by `signedIn`, `licensed`): Lists automatic reports grouped by workspace and preset (with collapse/expand for older runs, AI summary badges, "No new data" / "Newer data arrived since" indicators, and admin/manager deletion), user-authored reports, shared reports, and report templates.
- `/reports/:id` (`ReportEditor`, `src/app/reports/report-editor.ts`, guarded by `signedIn`, `licensed`, resolved with `dataClockReady`): Interactive report editor and viewer.
- `/administration/reports` (`ReportSchedulesSettings`, `src/app/settings/report-schedules.ts`): Manages automatic report schedules and cadences (`CADENCES` in `src/app/reports/automatic.ts`).

## Block Editor and Snapshots

`ReportEditor` (`ReportEditorBloc`) supports six block types (`ReportBlockType`):
- `heading` — Section heading.
- `text` — Rich/formatted narrative text (`ReportText`), supporting AI outline drafting, AI section drafting, and paragraph rewriting when `AssistService` is enabled (`ChatMode`: `outline`, `section`, `rewrite`).
- `chart` — Embedded live or frozen `TileCard` chart configured via `TileFormDialog`.
- `kpis` — KPI figures strip (`ReportKpi`).
- `table` — Structured tabular snapshot (`snapshotTable` in `report-snapshot.ts`).
- `pageBreak` — Explicit page break for PDF/Word pagination.

**Draft vs. Final / Automatic**:
- Draft reports query live numbers from `fbmcp-c` and auto-save edits via `ReportDocumentsRepository`.
- Finalized and automatic reports freeze their chart and table numbers at `finalizedAt` so exported and viewed figures remain reproducible.

## Client-Side PDF and DOCX Export

Exports run in the browser without a server-side rendering service:
- **PDF (`src/app/reports/export-pdf.ts`)**: Uses `pdfmake` (`^0.3.16`) to build a PDF document containing headings, narrative text, KPI grids, tables, page breaks, and rasterized chart images captured via `chartImage` (`src/app/reports/chart-image.ts`).
- **Word (`src/app/reports/export-docx.ts`)**: Uses `docx` (`^9.16.2`) to generate `.docx` files from the shared `export-model.ts` representation.

## Data Layer

- `ReportDocumentsRepository` (`src/app/data/report-documents.repository.ts`) manages report CRUD, sharing, and finalization against `fbmcp-c`.
- `ReportSchedulesRepository` (`src/app/data/report-schedules.repository.ts`) manages recurring schedule definitions.

With `separateUsers` in `config.json`, the report editor has no "Everyone can read it" box. Automatic reports are listed for every user.
