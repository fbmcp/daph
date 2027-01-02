# Guests' Messages

`/messages` shows what guests write on Airbnb, Booking.com and other booking platforms, and sends the owner's answers. It exists only when `crudUrl` and `messagesUrl` are both set (`guestMessages(config)`).

## The Page (`Messages`, `MessagesBloc`, `messages-model.ts`)

`Messages` holds the page. `ConversationList` draws the list, `ConversationPane` the open conversation, and `SuggestedAnswer` what the AI suggests.

- The list has the latest conversation first, with the guest, the house, the platform, the stay and the last message. `New` marks what the owner has not opened, `Waiting` what they have not answered, and `Urgent` a guest who writes about a danger.
- The address says what is shown: `?show=waiting`, `?booking=<id>` for one stay, and `?open=<id>` for the open conversation. A link with `booking` opens the conversation when the stay has exactly one.
- Below 860 px either the list or the conversation shows.
- Opening a conversation marks it as seen and makes `fbmcp-messages` read it again.
- While the page is in view it is read again every 30 seconds. `Check for new messages` asks the platforms.
- `No answer needed` takes a conversation off the waiting ones without sending anything.

## Sending

- Nothing goes out but the text in the box, for the open conversation, when the owner presses `Send`.
- Each message has an id made in the browser. When a call fails without an answer, the same text again keeps its id, so it is not sent twice.
- The text stays in the box until it is sent. What is typed meanwhile stays too.
- When the platform does not confirm a message, the conversation says that it is being checked. It then turns into a sent message, or into `Not sent. Send it again if you still want to.`

## Suggested Answers

- Above the box is the answer that the AI suggests, its English translation, each question with what the owner wrote about it, and what to look at before sending.
- It exists only for owners who agreed that the AI reads their messages. `AiAgreement` asks for it above the list ([privacy.md](./privacy.md)).
- `Use this answer` copies it into the box. It never gets there by itself, and a later suggestion does not change the box.
- When the owner's AI limit for the month is used up, a sentence says so instead (`status` is `limit`), and asks them to read new messages themselves.
- When only the owner can answer, the open questions show without an answer. A danger shows a warning.
- While it is being written the page looks again every 10 seconds. The owner can answer without it.

## Files

A file is fetched with the user's session when they press `Open file`. PNG, JPEG, GIF and WebP pictures show in the page. Any other file can only be saved: a guest's file never opens inside the portal.

## Links to It

- **Home** lists how many guests wait first under `Needs you` (`messagesNeed` in `home.ts`), and says when one writes about a danger. Home works without it when `fbmcp-messages` cannot be reached.
- **A stay's details** have `Messages` for a booking of a platform.
- The menu and the command bar have `Messages`.

## Data

`MessagesRepository` (`src/app/data/messages.repository.ts`) calls `MessagesApi` with functions generated from `api/messages.openapi.json`.
