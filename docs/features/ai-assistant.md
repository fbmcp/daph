# AI Assistant

When `config.assistUrl` points to `fbmcp-assist`, `daph` enables the assistant on boards (`/dashboards/:dashboardId`) and in the report editor, and admin model/prompt management. It appears on no other page of any portal. When `assistUrl` is empty, AI UI controls are hidden and `/administration/ai-model` and `/administration/ai-prompts` redirect to `/home`.

## Core Service (`src/app/ai/assist.ts`)

`AssistService` talks to `fbmcp-assist` through the gateway, with the user's session:
- **`GET /v1/info`**: Reads `AssistInfo` (`enabled`, `provider`, `model`, `cloud`, `maxToolRounds`, `host`, `profile`, `dailyTokens`). When `cloud` is `true`, `AiChat` displays a clear notice stating that questions and the data read to answer them are sent to the configured external host.
- **`POST /v1/chat`**: Streams Server-Sent Events (`SseParser` in `src/app/core/sse.ts`) carrying tool-call steps, streamed answer text, proposed dashboard tiles, proposed CRUD actions (`proposal`), and follow-up suggestions. Sends `ScopeContext` (vertical `preset` when all of a board's workspaces share one, `domain: 'market'` for real estate, workspace name, workflows, time range, filters and entity) and `dataClock` (ISO-8601 UTC from `DataClock`) so relative time queries anchor to the newest ingested data. Supports four modes (`ChatMode`): `chat`, `outline`, `section`, and `rewrite`. The `done` event may carry a `notice` near or at the user's daily limit, which `AiChat` shows under the answer. A question over the limit is refused with `429` and the text to show.
- **`POST /v1/actions/:actionId/confirm` & `/cancel`**: Executes or cancels human-confirmed CRUD write proposals emitted by a vertical MCP assistant.
- **`GET/PUT /v1/settings` & model checks**: Reads/updates provider (`openai` or `anthropic`), `baseUrl`, `model`, and `profile` (`small`, `medium`, `large`), and runs multi-step `ModelCheck` diagnostics that recommend a model profile.

## Chat Panel and Context Scoping

- **`AiChat` (`src/app/ai/ai-chat.ts`, `chat.bloc.ts`)**: Renders the collapsible assistant panel of `DashboardPage`. Displays the active vertical assistant title and capability badge (`Read-only` or `Actions require confirmation`, plus `Analytics + CRUD`), conversation turns, tool steps, inline CRUD Action Confirmation Cards (with Confirm/Cancel buttons and resource links), proposed `TileCard` previews with `Pin` / `SaveView` / keep actions, and follow-up chips.
- **Chat Memory and Storage (`chat-memory.ts`, `chat-storage.ts`)**: Persists conversation turns per vertical (`daph.chat.<vertical>`) in browser storage so switching verticals keeps isolated conversation threads, and clears all vertical chats on sign-out (`forgetChat()` in `AppBloc`).
- **Saved Questions (`saved-questions.ts`)**: Stores and replays reusable questions.

## Administration Routes

Guarded by `signedIn`, `licensed`, and `assistant`:
- `/administration/ai-model` (`AiModelSettings`, `src/app/settings/ai-model.ts`): Toggle AI mode on/off (switching off removes address, model, and API key from the key service, where `fbmcp-assist` keeps them), configure OpenAI-compatible or Anthropic provider settings, select model profile, and run live model capability checks.
- `/administration/ai-prompts` (`AiPromptsSettings`, `src/app/settings/ai-prompts.ts`): Inspect each vertical's dedicated MCP server connection, CRUD status, and exposed tool inventory (`analytics` vs `crud`), view read-only shipped rules, and edit installation-specific notes and starter questions.
- `/administration/guest-ai` (`GuestAiSettings`, `src/app/settings/guest-ai.ts`): *Off* or *Local* for the AI that works with guests' reviews (`fbmcp-crud`) and messages (`fbmcp-messages`), each on its own. Exists where `crudUrl` is set.
- `/administration/usage` shows questions and tokens per user, day and model, and the monthly budget of the whole installation, which an admin can change (`AiUsage`, `src/app/usage/ai-usage.ts`). `0` pauses the assistant.

## Data Layer

- `AssistRepository` (`src/app/data/assist.repository.ts`) and `AssistantRepository` (`src/app/data/assistant.repository.ts`) wrap assistant configuration, verticals, and usage endpoints.
