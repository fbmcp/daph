# AI mode

AI mode is the assistant: people ask questions in plain words, for example "which terminals had more errors than
last week?". The answer comes with tiles (small charts), and people keep the tiles they like on their dashboards.

The chat sits beside the dashboard grid on `/dashboards`. Dashboards themselves work without it: see
[dashboards.md](dashboards.md). The chat's files are in `src/app/ai/`; Explore, Runs and Settings do not depend on
them.

## Getting there

- The header has an **Ask** button (`app.ts`). It shows only when `assistUrl` is set in `config.json`, or in mock
  mode (`AssistService.available`). Without an assistant, the Dashboards page has no chat and no Ask.
- **Ask** opens `/dashboards?ask=1`: the page opens the chat (even when it was hidden) with the cursor in the
  question box, then drops `ask` from the URL (`dashboards/dashboard-page.ts`). On phones Ask is hidden; the chat is
  below the dashboard.
- The old `/ai` and `/ai/<id>` addresses redirect to `/dashboards` and `/dashboards/<id>`, with `ask=1` when an
  assistant is configured (`app.routes.ts`).
- The conversation is kept while the page is open, so going to Explore and back keeps it.

## How an answer works

```
daph ──POST /v1/chat (SSE)──▶ fbmcp-assist ──MCP──▶ fbmcp-query ──▶ fbmcp-c
  │                                 └──▶ model (local server or cloud)
  └── tile data: fbmcp-c /api/v1 with the user's own token
```

1. daph sends the whole conversation, a conversation id and the open dashboard (titles and kinds only) to
   fbmcp-assist. The id is new when the chat is cleared.
2. fbmcp-assist lets the model read data through fbmcp-query's tools. Each tool call shows as a step
   ("Counting matches, per terminal, atm-errors, last_7d").
3. The model proposes tiles. A tile is a **spec**: what to ask fbmcp-c, never the numbers. fbmcp-c checks every spec
   before daph sees it.
4. daph reads each tile's data from fbmcp-c itself, with the user's token, through the same `DataService` cache as
   Explore. So a tile always shows real, current numbers, and the user only sees data they may read.
5. "Add to my dashboard" saves the tile in the open dashboard ([dashboards.md](dashboards.md)).

The events and the request are described in fbmcp-assist's `docs/api.md`. The tile rules belong to fbmcp-c
(`fbmcp-c/docs/features/dashboards.md`).

## Local or cloud model

The chat header says where answers come from: "Local model" or "Cloud model", with the model's name
(`GET /v1/info`). With a cloud model, a notice says that questions, and the numbers the model reads, are sent to the
provider.

## Choosing the model (Settings > AI model)

Admins choose the model in **Settings > AI model** (`settings/ai-model.ts`). The tab shows only when AI mode is
available. Other users see which model runs, but cannot change it.

- **Where the model runs**: a local server (llama.cpp, Ollama, vLLM, LM Studio), a cloud API with the OpenAI chat
  format (OpenCode, OpenAI), or the Claude API.
- **Address**: the server's `/v1` address. Buttons fill in common ones, among them OpenCode Go
  (`https://opencode.ai/inference/go/openai/v1`). fbmcp-assist sends OpenCode the session header it needs.
- **API key**: write-only. daph never gets it back, only its last 4 characters. Leave the field empty to keep the
  saved key. A new provider or address needs the key again, so a saved key is never sent somewhere new.
- **Model**: the name the server knows. "List models" asks the server for the models that can call tools.
- **Try it** asks the model for one word, without saving. **Save** stores the settings in fbmcp-assist, and the
  next answer uses them.

fbmcp-assist keeps these settings (`GET/PUT /v1/settings`, admin role only). It checks the role itself, so hiding
the form is not the only protection.

## Working with tiles from the chat

- **Ask about this tile** (tile menu, and in the expanded view): starts a question about that tile in the chat.
- Empty places at the end of the grid open "Add tile"; with an assistant, the empty dashboard also points to the chat.
- One question can ask for several things ("an overview per terminal and a line graph of the exceptions"): the
  answer has one tile per part, and "Add all to my dashboard" keeps them together.
- Asking for "a line graph of ..." or "a pie of ..." sets the tile's chart (`chart` in the tile spec).

## The chat panel

- Drag the line between the dashboard and the chat to change the chat's width; double-click it to reset. Hide the
  chat with › and bring it back with "Ask". The browser remembers both.
- `/` puts the cursor in the question box. Enter asks; Shift+Enter is a new line.
- An answer shows the steps it took (folded when done), the finding, and its tiles. "Add to my dashboard" moves the
  tile to the dashboard; the button then says "On your dashboard" and shows the tile when clicked.
- The model ends an answer with "Follow-up: ..." lines; the chat shows them as buttons and leaves them out of the
  text (`chat-memory.ts`).
- An answer that ends with no text and no tile says "The assistant ended without an answer." with a "Try again"
  button, which asks the same question again. Small local models sometimes reply with only copies of the portal's
  notes (`[Data read: ...]`), which the chat hides. fbmcp-assist already asks the model once more in that case; this
  is the last fallback. That retry is never repeated and shares the question's budget (`Llm:MaxToolRounds` + 1 model
  calls in all), so it cannot add model calls. "Try again" asks only when clicked. Such questions are left out of
  the history sent with the next question.
- daph sends the open dashboard with each question: each tile's title, kind and what it reads (`scope`), so the
  model can answer questions about it and does not propose a tile twice.

## Files

| File                      | Responsibility                                                                           |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| `ai-chat.ts`              | The chat column and `ChatSession`, the conversation.                                     |
| `assist.ts`               | The fbmcp-assist client: `/v1/info`, the `/v1/chat` event stream and the model settings. |
| `chat-memory.ts`          | What the chat sends as history, and the follow-up lines. Tested.                         |
| `mock-assist.ts`          | The demo assistant for mock mode.                                                        |
| `../settings/ai-model.ts` | Settings > AI model: the admin form for the model.                                       |

The page, the tiles and the dashboard store are in `src/app/dashboards/` ([dashboards.md](dashboards.md)).

## Mock mode

In mock mode a scripted demo assistant answers instead of fbmcp-assist (`mock-assist.ts`). It picks a tile from words
in the question (terminals, faults, trend, latency, payments or card reads, or a total), checks it at the mock `/tiles/check`, and writes a
short answer from the demo data. It understands only a few kinds of question, and says so.

The mock API keeps dashboards in memory, with one sample dashboard, "Operations". A reload of the page resets them
([dashboards.md](dashboards.md)).

## Settings

| `config.json` | Meaning                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `assistUrl`   | fbmcp-assist's address, for example `http://localhost:5100`. Empty: no AI mode (except in mock mode). |

In fbmcp-docker, `ASSIST_URL` sets it.
