# AI Assistant

When `config.assistUrl` points to `fbmcp-assist`, `daph` enables AI chat, inline executive Q&A, report drafting/rewriting, and admin model/prompt management. When `assistUrl` is empty, AI UI controls are hidden and `/settings/ai-model` and `/settings/ai-prompts` redirect to `/home`.

## Core Service (`src/app/ai/assist.ts`)

`AssistService` communicates directly with `fbmcp-assist` using the user's Keycloak bearer token (fetched from `OidcSecurityService.getAccessToken()`):
- **`GET /v1/info`**: Reads `AssistInfo` (`enabled`, `provider`, `model`, `cloud`, `maxToolRounds`, `host`, `profile`, `dailyTokens`, `houses`). When `cloud` is `true`, `AiChat` displays a clear notice stating that questions and the data read to answer them are sent to the configured external host.
- **`POST /v1/chat`**: Streams Server-Sent Events (`SseParser` in `src/app/core/sse.ts`) carrying tool-call steps, streamed answer text, proposed dashboard tiles, and follow-up suggestions. Sends `ScopeContext` (workspace preset, workspace name, workflows, time range, filters, entity) and `dataClock` (ISO-8601 UTC from `DataClock`) so relative time queries anchor to the newest ingested data. Supports four modes (`ChatMode`): `chat`, `outline`, `section`, and `rewrite`.
- **`GET/PUT /v1/settings` & model checks**: Reads/updates provider (`openai` or `anthropic`), `baseUrl`, `model`, `profile` (`small`, `medium`, `large`), and daily token limits, and runs multi-step `ModelCheck` diagnostics that recommend a model profile.

## Chat Panel and Context Scoping

- **`AiChat` (`src/app/ai/ai-chat.ts`, `chat.bloc.ts`)**: Renders the collapsible assistant panel used in `App` (own-houses mode), `WorkspaceShell`, and `DashboardPage`. Displays connection status, read-only/local-vs-cloud badge, conversation turns, tool steps, proposed `TileCard` previews with `Pin` / `SaveView` / keep actions, and follow-up chips.
- **Chat Memory and Storage (`chat-memory.ts`, `chat-storage.ts`)**: Persists conversation turns per scope in browser storage and clears them on sign-out (`forgetChat()` in `AppBloc`).
- **Saved Questions (`saved-questions.ts`)**: Stores and replays reusable questions.
- **House Questions (`house-questions.ts`, `ask-panel.ts`, `scope.ts`)**: Tracks whether the current route is an own-houses page (`HOUSES_PRESET`) and coordinates opening the chat panel when a user asks a question from `CommandBar` or `ExecutiveOverview`.

## Admin Settings Routes

Guarded by `signedIn`, `licensed`, and `assistant`:
- `/settings/ai-model` (`AiModelSettings`, `src/app/settings/ai-model.ts`): Toggle AI mode on/off (switching off clears address, model, and API key on `fbmcp-assist`), configure OpenAI-compatible or Anthropic provider settings, select model profile, set per-user daily token limits, and run live model capability checks.
- `/settings/ai-prompts` (`AiPromptsSettings`, `src/app/settings/ai-prompts.ts`): Inspect read-only vertical prompt modules and starter questions shipped by `fbmcp-assist` and edit installation-specific notes.
- AI token and question usage per user/day/model is displayed inside `/settings/usage` via `AiUsage` (`src/app/usage/ai-usage.ts`).

## Data Layer

- `AssistRepository` (`src/app/data/assist.repository.ts`) and `AssistantRepository` (`src/app/data/assistant.repository.ts`) wrap assistant configuration, verticals, and usage endpoints.
