# AI mode

AI mode is the assistant: people ask questions in plain words, for example "which terminals had more errors than
last week?". The answer comes with tiles (small charts), and people keep the tiles they like on their dashboards.

The chat sits beside the dashboard grid on `/dashboards`. Dashboards themselves work without it; see
[dashboards.md](dashboards.md).

## On or off

AI mode is **off by default**. It is on only when `assistUrl` is set in `config.json` and fbmcp-assist has a model set
up. daph asks once per page load and remembers the answer.

While it is off, there is no Ask, no chat and no "Ask about this tile".

Admins switch it off for everyone in **Settings > AI model**. fbmcp-assist then stops running answers, closes its
connections to the model and wipes the saved address, model and API key. It stays off after a restart until an admin
saves a model again.

## Getting there

- The command bar (the top bar's search box, or Cmd-K / Ctrl-K) says "Search or ask" while AI mode is on. A typed
  question is its first line; Enter sends it and opens `/dashboards` with the chat beside the board, where the answer
  streams.
- The conversation is kept for the tab: going to another page and back, or reloading, keeps the last 20 answered
  questions. "New chat", closing the tab and signing out forget it. Nothing is stored on the server.

## How an answer works

```
daph ──POST /v1/chat (SSE)──▶ fbmcp-assist ──MCP──▶ fbmcp-query ──▶ fbmcp-c
  │                                 └──▶ model (local server or cloud)
  └── tile data: fbmcp-c /api/v1 with the user's own token
```

1. daph sends the conversation, a conversation id and the open dashboard (titles and kinds only) to fbmcp-assist.
2. fbmcp-assist lets the model read data through fbmcp-query's tools. Each tool call shows as a step.
3. The model proposes tiles. A tile is a **spec**: what to ask fbmcp-c, never the numbers. fbmcp-c checks every spec
   before daph sees it.
4. daph reads each tile's data from fbmcp-c itself, with the user's token. A tile always shows real, current numbers,
   and the user only sees data they may read.
5. "Add to my dashboard" saves the tile in the open dashboard ([dashboards.md](dashboards.md)).

## Local or cloud model

The chat header says where answers come from: "Local model" or "Cloud model", with the model's name. With a cloud
model, a notice says that questions, and the numbers the model reads, are sent to the provider.

## Choosing the model

Admins choose the model in **Settings > AI model**, which shows whenever `assistUrl` is set, also while AI mode is
off. Other users see whether AI mode is on and which model runs, but cannot change it.

- **Where the model runs**: a local server, a cloud API with the OpenAI chat format, or the Claude API.
- **Address**: the server's `/v1` address, with buttons for common ones.
- **API key**: write-only. daph only sees its last 4 characters. Leave the field empty to keep the saved key.
- **Model**: the name the server knows. "List models" asks the server for models that can call tools.
- **Try it** asks the model for one word, without saving. **Save** stores the settings in fbmcp-assist.
- **Switch AI mode off** turns the assistant off for everyone.

fbmcp-assist keeps these settings and checks the admin role itself.

## Working with tiles from the chat

- **Ask about this tile** starts a question about that tile in the chat.
- One question can ask for several things: the answer has one tile per part, and "Add all to my dashboard" keeps them
  together.
- Asking for "a line graph of ..." or "a pie of ..." sets the tile's chart.
- An answer shows the steps it took, the finding, and its tiles. The model ends with follow-up lines, which the chat
  shows as buttons.
- An answer that ends with no text and no tile offers "Try again".

## The chat panel

- Drag the line between the dashboard and the chat to change its width; double-click to reset. Hide the chat and bring
  it back with **Ask**; the browser remembers both.
- `/` puts the cursor in the question box. Enter asks; Shift+Enter is a new line.
- daph sends the open dashboard's tiles with each question, so the model can answer questions about it and does not
  propose a tile twice.

## Settings

| `config.json` | Meaning                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------- |
| `assistUrl`   | fbmcp-assist's address. Empty: no AI mode. With it, AI mode is on while fbmcp-assist has a model. |

In fbmcp-docker, `ASSIST_URL` sets it.
