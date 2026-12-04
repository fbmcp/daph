# AI mode

AI mode is a second way to use daph. People ask questions in plain words, for example "which terminals had more
errors than last week?". The answer comes with tiles (small charts). People keep the tiles they like on their own
dashboards.

AI mode is separate from the classic pages. It has its own routes (`/ai`) and its own files (`src/app/ai/`). The
classic Graphs, Runs and Settings pages are unchanged.

## Switching modes

- The header has a **Classic | AI** switch (`app.ts`). It shows only when `assistUrl` is set in `config.json`, or in
  mock mode.
- In AI mode the Graphs, Runs and Settings links are hidden. Classic goes back to `/graphs`.
- The `/ai` routes need sign-in, a usable license and a configured assistant (`app.routes.ts`). Without an assistant
  they go to `/graphs`.
- The conversation is kept while the page is open, so switching modes and back keeps it.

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
4. daph reads each tile's data from fbmcp-c itself, with the user's token, through the same `DataService` cache as the
   classic graphs. So a tile always shows real, current numbers, and the user only sees data they may read.
5. "Add to my dashboard" saves the tile in the open dashboard.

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

## Tiles

| Kind            | Shows                                                           | Read from                       |
| --------------- | --------------------------------------------------------------- | ------------------------------- |
| `total`         | One number, its change on the period before, a daily sparkline  | `/summaries/totals?By=day`      |
| `timeline`      | Matches over time, split by workflow, terminal, archive or file | `/rows/histogram`               |
| `terminals`     | Terminals ranked by matches, with each one's change             | `/summaries/totals?By=terminal` |
| `categories`    | Values of one category, ranked                                  | `/categories`                   |
| `categoryTrend` | Values of one category per day                                  | `/categories/totals?By=day`     |
| `attribute`     | An attribute's avg, min, max or last value over time            | `/rows/series`                  |

- Ranges are resolved like fbmcp-query does: `last_7d` is the 7 most recent UTC calendar days including today;
  `last_24h` is the last 24 hours. "The period before" is the same number of days just before (`tile-data.ts`).
- Tiles read again when new data arrives (`DataService.version`).

## Working with the dashboard

- **Move**: drag a tile by its header. Tiles fill gaps on their own. The tile menu (⋯) also has "Move to the start"
  and "Move to the end".
- **Layout**: the dashboard is a grid of 12 columns and rows of 40 px.
  - Side by side: two half-width tiles (or three thirds) share a row.
  - Full row: a tile of width "Full row" takes the whole row.
  - Stacked (up and down): tiles span as many rows as they are tall, like a masonry wall. Make one tile tall, and
    shorter tiles beside it stack under each other next to it. Two tiles of 5 rows stacked are as tall as one of 10.
  - Tiles fill gaps on their own (`ai-page.ts`, `.grid.packed`). A tile with no set height spans the rows its content
    needs (`rowSpan` in `tile-data.ts`) and stretches to fill them, so tiles of a row line up.
- **Width**: drag the tile's right edge. It snaps to ¼, ⅓, ½, ⅔, ¾ or full row. The tile menu has the same widths.
- **Height**: drag the bottom edge (or the corner, for both). Height goes in rows of 40 px, from 4 to 24 rows.
  Charts fill the tile. "Fit height to content" in the tile menu makes it as tall as its content again.
- A badge shows the size while you drag; Esc cancels. Below 1100 px of width, tiles stack in one column.
- **Chart** (tile menu): draws the same data another way. Over time: bars, line, area, pie, donut, histogram,
  heatmap or table. A ranking (terminals, categories): bars, pie, donut, histogram or table. Attribute values: no
  pie or donut, since averages do not add up. Asking the assistant for "a line graph of ..." or "a pie of ..." sets
  it too (`chart` in the tile spec).
- **Expand** (⤢): shows the tile large. ← and → go to the other tiles; Esc closes.
- **Ask about this tile** (tile menu): starts a question about that tile in the chat.
- **Remove** (tile menu): the tile goes at once, and "Undo" (or ⌘Z / Ctrl+Z) puts it back for 6 seconds.
- Empty places at the end of the grid open the chat.
- One question can ask for several things ("an overview per terminal and a line graph of the exceptions"): the
  answer has one tile per part, and "Add all to my dashboard" keeps them together.
- Changes show at once and save one after the other (`dashboards.ts`). A failed save puts the dashboard back.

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

## Dashboards

- Dashboards are saved in fbmcp-c (`/api/v1/dashboards`), one owner each. Other users never see them.
- The URL holds the open dashboard (`/ai/<id>`), so a reload or a link opens it again.
- Double-click the title, or use Rename, to rename. Delete asks first.
- Every change is a `PUT` with `If-Match`. When another tab saved first (412), daph reads the dashboard again and
  applies the change once more (`dashboards.ts`).

## Files

| File                      | Responsibility                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| `ai-page.ts`              | The page: the dashboard grid (left) and the chat (right).                                  |
| `ai-chat.ts`              | The chat column and `ChatSession`, the conversation.                                       |
| `ai-tile.ts`              | One tile, on the dashboard or in an answer.                                                |
| `tile-loader.ts`          | Reads a tile spec's data from fbmcp-c.                                                     |
| `tile-data.ts`            | Pure logic: ranges, the period before, and turning answers into what a tile draws. Tested. |
| `assist.ts`               | The fbmcp-assist client: `/v1/info`, the `/v1/chat` event stream and the model settings.   |
| `dashboards.ts`           | `DashboardStore`: list, open, create, change and delete dashboards.                        |
| `mock-assist.ts`          | The demo assistant for mock mode.                                                          |
| `../settings/ai-model.ts` | Settings > AI model: the admin form for the model.                                         |

## Mock mode

In mock mode a scripted demo assistant answers instead of fbmcp-assist (`mock-assist.ts`). It picks a tile from words
in the question (terminals, faults, trend, latency, or a total), checks it at the mock `/tiles/check`, and writes a
short answer from the demo data. It understands only a few kinds of question, and says so.

The mock API keeps dashboards in memory, with one sample dashboard, "Operations". A reload of the page resets them.

## Settings

| `config.json` | Meaning                                                                                               |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| `assistUrl`   | fbmcp-assist's address, for example `http://localhost:5100`. Empty: no AI mode (except in mock mode). |

In fbmcp-docker, `ASSIST_URL` sets it.
