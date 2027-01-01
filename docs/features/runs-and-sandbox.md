# Ingestion Runs and Workflow Sandbox

Operators trigger and observe live ingestion runs and test workflow configurations against sample files on the server without persisting data.

## 1. Ingestion Runs (`src/app/runs/`)

- **Routes**:
  - `/runs` (`RunsPage`, `runs-page.ts`, `runs-page.bloc.ts`)
  - `/runs/:workId` (`RunDetail`, `run-detail.ts`, `run-detail.bloc.ts`)
- **Live Streaming**:
  - `LiveService` (`src/app/core/live.ts`) holds one SSE connection to `/api/v1/stream/work` while `RunsPage` or `RunDetail` is open and the tab is visible, with exponential backoff (up to 30 s) and `Last-Event-ID` resumption.
  - `ActiveRunsService` (`src/app/core/active-runs.ts`) asks for in-progress runs every 4 s while a page watches it and the tab is visible, so `App` displays a pulsing `Ingesting` pill in the header linking to `/runs`. In own-houses mode the header has no pill, so only `RunsPage` watches it.
  - `RunDetail` opens a per-run SSE stream to `/api/v1/stream/runs/{runId}` (starting from `afterSeq`) and streams `run-event` messages until `run.result` arrives.
- **Capabilities**:
  - Filter work items by status: `All`, `Waiting` (`pending`), `Running` (`claimed`), `Finished`, `Cancelled`, `Abandoned`.
  - Start a new run by selecting a workflow, optional revision (defaults to latest), and optional target agent (or "Any that can do it").
  - Warns via `window:beforeunload` if the user attempts to close the tab while a run creation request is in flight.
  - Displays run duration (`run-stats.ts`), rows/second throughput, status pills (`status.ts`), and paginated loading (`RUNS_STEP`).
- **Data Layer**: `RunsRepository` (`src/app/data/runs.repository.ts`, domain models in `src/app/data/models/runs.ts`).

## 2. Workflow Sandbox (`src/app/sandbox/`)

- **Route**: `/administration/sandbox` (`SandboxPage`, `sandbox-page.ts`, `sandbox-page.bloc.ts`), protected by `canDeactivate: [sandboxLeaveGuard]` (`sandbox-service.ts`) and `window:beforeunload` when edits are dirty.
- **Capabilities**:
  - `SandboxService.check()` asks `fbmcp-c` after login whether the embedded `fbmcp-w` sandbox is available, only for users with the `workflows.manage` permission (admins).
  - Embeds `ConfigEditor` (`src/app/settings/config-editor.ts`, synced Form + CodeMirror JSON editor) to author or tweak a workflow config.
  - Runs the config on pasted sample text or an uploaded sample file through `fbmcp-w`'s real pipeline on `fbmcp-c`; nothing is written to the database.
  - Displays extracted records in `RowsTable` + `RowDrawer`, rule match outcomes, and diagnostic explanations (`sandbox-model.ts`: `VERDICT_TEXT`, `whyNot`, `suggestedDecimal`, `withDecimal`) showing why individual lines failed to match.
  - Allows saving the tested config either as a new revision of the base workflow or as a brand-new workflow ID.
- **Data Layer**: `SandboxRepository` (`src/app/data/sandbox.repository.ts`, domain models in `src/app/data/models/sandbox.ts`).
