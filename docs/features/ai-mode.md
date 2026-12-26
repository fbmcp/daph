# AI mode

AI mode is the assistant: people ask questions in plain words, for example "which terminals had more errors than
last week?". The answer comes with tiles (small charts), and people keep the tiles they like on their dashboards.

The chat sits beside each workspace's dashboard (**✦ Ask** in the workspace header) and beside the custom boards on
`/dashboards`. Dashboards work without it; see [dashboards.md](dashboards.md). The assistant also drafts reports
([reports.md](reports.md)).

## On or off

AI mode is **off by default**. It is on only when `assistUrl` is set in `config.json` and fbmcp-assist has a model set
up. daph asks once per page load and remembers the answer.

While it is off, there is no Ask, no chat, no "Explain", no "Ask about this tile" and no drafting in reports.

Admins switch it off for everyone in **Settings > AI model**. fbmcp-assist then stops running answers, closes its
connections to the model and wipes the saved address, model and API key. It stays off after a restart until an admin
saves a model again.

## Getting there

- **✦ Ask** in a workspace's header opens the chat beside its dashboard. The browser remembers whether it is open.
- The command bar (the top bar's search box, or Cmd-K / Ctrl-K) says "Search or ask" while AI mode is on. A typed
  question is its first line; Enter sends it. In a workspace, the workspace's chat answers it; anywhere else, the chat
  beside the custom boards does. The command bar also lists the user's saved questions.
- **✦ Explain** next to each finding on Home ("Needs a look"), and **✦ Explain this** under the Monitoring verdict, ask
  what is behind it. A finding of a workspace opens that workspace, and its chat answers.
- The conversation is kept for the tab: going to another page and back, or reloading, keeps the last 20 answered
  questions. Moving to another workspace, or between a workspace and the custom boards, starts a new conversation, so a
  follow-up never carries answers about other data. "New chat", closing the tab and signing out forget it. Nothing is stored on the server.

## Questions about the user's own houses

In a portal for own houses, **✦ Ask** is in the top bar on Home, Houses, Calendar, Money and Tasks, for example for "Which
rents are unpaid?". The chat opens beside the page. The rest of this page is about the data chat; here is what differs:

- It reads only the user's own houses, through fbmcp-houses-mcp. The market's pages keep their own chat, about prices only.
  Going from one to the other starts a new conversation.
- It answers in words, with no charts, and changes nothing: it says where to do it.
- On a house's page it knows the house, so "When does the tenant leave?" is about that one.
- A question typed in the search is answered there. From Settings, Home opens with the answer.
- With a cloud model the notice says that what the answer needs about houses, guests and tenants is sent to the provider.
- There is no rating and no "Add to report": admins read ratings with the answer's text, and it may name guests and tenants.
- The questions show only when fbmcp-assist can read houses (`houses` in its `GET /v1/info`). There are no notes for them
  in Settings.

## How an answer works

```
daph ──POST /v1/chat (SSE)──▶ fbmcp-assist ──MCP──▶ fbmcp-query ──▶ fbmcp-c
  │                                 └──▶ model (local server or cloud)
  └── tile data: fbmcp-c /api/v1 with the user's own token
```

1. daph sends the conversation, a conversation id, and where the user is to fbmcp-assist: in a workspace, its vertical
   (monitoring, schools, hotels, financial, real estate), its title and workflows, and the page's period, filters and
   subject (`src/app/ai/scope.ts`); on the custom boards, the open dashboard (titles and kinds only).
2. fbmcp-assist lets the model read data through fbmcp-query's tools. Each tool call shows as a step.
3. The model proposes tiles. A tile is a **spec**: what to ask fbmcp-c, never the numbers. fbmcp-c checks every spec
   before daph sees it.
4. daph reads each tile's data from fbmcp-c itself, with the user's token. A tile always shows real, current numbers,
   and the user only sees data they may read.
5. "Add to my dashboard" saves the tile in the open dashboard ([dashboards.md](dashboards.md)).

## Verticals and the installation's notes

Each vertical has a description the model reads, shipped with fbmcp-assist, so it knows that occupancy is booked nights
over rooms, or that a grade below 10 is a fail. Operators add the installation's own notes in **Settings > AI prompts**
(`/settings/ai-prompts`):

- A tab per vertical, plus General for everything else.
- The shipped description, read-only, so it is clear what the model already knows.
- **Notes** (up to 2,000 characters): facts about this installation, for example "We have 120 rooms; the season runs
  April to October" or "A grade below 9.5 counts as a fail here".
- **Starter questions**: the questions an empty chat offers. Tick "Use our own starter questions" to replace the
  shipped ones: one per line, up to 6. "Reset to the shipped ones" clears the notes and the own questions.
- Save stores them in fbmcp-c with the version that was read; when someone else saved first, daph says so.

Everyone can read this page; operators and admins can change it. Admins also see the users' ratings there.

## Ratings and saved questions

- 👍 and 👎 under each answer rate it. A 👎 asks what was wrong (optional). The rating goes to fbmcp-c with the question,
  the answer's text, the vertical and the model, so admins can see where the notes need a line.
- **☆ Save question** pins a question. Saved questions show in an empty chat and in the command bar. The browser keeps
  them (at most 12).
- **Add to report** puts the answer in a report, new or existing: the question as a heading, the finding as text marked
  as the assistant's, and its tiles as charts ([reports.md](reports.md)).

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
- **Model size**: Automatic, Small, Medium or Large. It sets how much the model gets at once: short rules and a few
  summary tools, one at a time, for small local models; everything for large cloud models. Automatic is Large for a
  cloud model and Medium for a local one.
- **Try it** asks the model for one word, without saving. **Check the model** asks it a test question with a stand-in
  tool and shows four checks: it calls the tool, with the right arguments, uses the number it read, and writes the
  finding first. It then suggests a size; **Use** picks it. **Save** stores the settings in fbmcp-assist.
- **Switch AI mode off** turns the assistant off for everyone.

fbmcp-assist keeps these settings and checks the admin role itself.

## Usage

Admins see the assistant's use on the [Usage](usage.md) page: questions and model tokens per user, and each user's
daily limit when fbmcp-assist sets one (`Llm:DailyTokensPerUser`). A user past the limit gets a message until the next
UTC day.

## Working with tiles from the chat

- **Ask about this tile** starts a question about that tile in the chat.
- In a workspace there is no dashboard to add tiles to, so answers show their tiles without "Add to my dashboard";
  "Add to report" keeps them.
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
  propose a tile twice. In a workspace it sends the page's scope instead.
- An empty chat offers the vertical's starter questions: the installation's own, else the shipped ones.

## Settings

| `config.json` | Meaning                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------- |
| `assistUrl`   | fbmcp-assist's address. Empty: no AI mode. With it, AI mode is on while fbmcp-assist has a model. |

In fbmcp-docker, `ASSIST_URL` sets it.
