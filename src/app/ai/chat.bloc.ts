// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, effect, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { UsageTracker } from '../core/usage';
import { AssistRepository } from '../data/assist.repository';
import { AssistEvent, ChatMessage, DashboardContext } from './assist';
import { parseChat, remembered, serializeChat, Turn, withoutNotes } from './chat-memory';
import { readChat, writeChat } from './chat-storage';

/** The error of an answer that ended without text or tiles. */
export const EMPTY_ANSWER = 'The assistant ended without an answer.';

export interface ChatState {
  turns: Turn[];
  busy: boolean;
  /** Stays the same for one conversation; the model's server may route and cache by it. */
  conversationId: string;
  /** Counts the questions sent, so a late word of an earlier answer is dropped. */
  run: number;
}

export type ChatEvent =
  | { type: 'opened' }
  | { type: 'asked'; question: string; dashboard: DashboardContext | null }
  | { type: 'retried'; dashboard: DashboardContext | null }
  | { type: 'stopped' }
  | { type: 'cleared'; conversationId: string }
  | { type: 'answered'; run: number; event: AssistEvent }
  | { type: 'ended'; run: number; failure: string | null };

const newTurn = (question: string): Turn => ({
  question,
  steps: [],
  text: '',
  tiles: [],
  error: null,
  done: false,
});

/** The state with the last turn changed. */
const editLast = (state: ChatState, edit: (t: Turn) => Turn): ChatState => ({
  ...state,
  turns: [...state.turns.slice(0, -1), edit(state.turns[state.turns.length - 1]!)],
});

function initial(): ChatState {
  // A reload keeps the conversation.
  const saved = parseChat(readChat());
  return {
    turns: saved?.turns ?? [],
    busy: false,
    conversationId: saved?.id ?? crypto.randomUUID(),
    run: 0,
  };
}

/**
 * The conversation with the assistant. One for the whole app, not one per chat column: it lives as long as the tab,
 * so switching pages keeps it and an answer goes on streaming.
 */
@Injectable({ providedIn: 'root' })
export class ChatBloc extends Bloc<ChatEvent, ChatState> {
  private readonly assist = inject(AssistRepository);
  private readonly usage = inject(UsageTracker);

  readonly info = resource({ loader: () => this.assist.info() });
  readonly turns = computed(() => this.state().turns);
  readonly busy = computed(() => this.state().busy);
  private readonly conversationId = computed(() => this.state().conversationId);

  private abort: AbortController | null = null;
  private sent = 0;

  constructor() {
    super(initial());
    effect(() => {
      const turns = this.turns();
      const id = this.conversationId();
      // Saved once an answer is done, not on every streamed word.
      if (!this.busy()) writeChat(serializeChat(id, turns));
    });
  }

  protected reduce(state: ChatState, event: ChatEvent): ChatState {
    switch (event.type) {
      case 'opened':
      case 'stopped':
        return state;
      case 'asked': {
        const question = event.question.trim();
        if (state.busy || !question) return state;
        return {
          ...state,
          turns: [...state.turns, newTurn(question)],
          busy: true,
          run: state.run + 1,
        };
      }
      case 'retried': {
        const last = state.turns.at(-1);
        if (state.busy || !last) return state;
        return {
          ...state,
          turns: [...state.turns.slice(0, -1), newTurn(last.question)],
          busy: true,
          run: state.run + 1,
        };
      }
      case 'cleared':
        return {
          turns: [],
          busy: false,
          conversationId: event.conversationId,
          run: state.run,
        };
      case 'answered': {
        if (event.run !== state.run || !state.busy) return state;
        const e = event.event;
        if (e.type === 'step')
          return editLast(state, (t) => ({ ...t, steps: [...t.steps, e.text] }));
        if (e.type === 'text') return editLast(state, (t) => ({ ...t, text: t.text + e.delta }));
        if (e.type === 'tile')
          return editLast(state, (t) => ({ ...t, tiles: [...t.tiles, e.tile] }));
        if (e.type === 'error') return editLast(state, (t) => ({ ...t, error: e.message }));
        return state;
      }
      case 'ended': {
        if (event.run !== state.run || !state.busy) return state;
        const done = editLast(state, (t) => {
          const error = event.failure ?? t.error;
          // A small model sometimes ends with nothing but copies of the portal's notes, which the chat hides: say
          // so, instead of an answer that silently shows nothing.
          const empty = !error && !t.tiles.length && !withoutNotes(t.text);
          return { ...t, error: empty ? EMPTY_ANSWER : error, done: true };
        });
        return { ...done, busy: false };
      }
    }
  }

  protected override handle(event: ChatEvent, state: ChatState): void {
    switch (event.type) {
      case 'opened':
        this.info.reload();
        break;
      case 'asked':
      case 'retried':
        if (state.run !== this.sent) void this.answer(state, event.dashboard);
        break;
      case 'stopped':
      case 'cleared':
        this.abort?.abort();
        break;
    }
  }

  /** Sends the last question and feeds what streams back into its turn. */
  private async answer(state: ChatState, dashboard: DashboardContext | null): Promise<void> {
    const run = (this.sent = state.run);
    // Only that a question was asked, never its text.
    this.usage.action('ai.asked');
    const abort = (this.abort = new AbortController());
    let failure: string | null = null;
    try {
      for await (const event of this.assist.chat(
        messagesOf(state.turns),
        dashboard,
        state.conversationId,
        abort.signal,
      )) {
        this.add({ type: 'answered', run, event });
      }
    } catch (e) {
      const stopped = e instanceof DOMException && e.name === 'AbortError';
      failure = stopped ? 'Stopped.' : 'The assistant is not reachable.';
    }
    this.add({ type: 'ended', run, failure });
  }
}

/** The conversation as the model gets it: the answered turns, then the question being asked. */
function messagesOf(turns: readonly Turn[]): ChatMessage[] {
  // Questions that got no answer are left out: an assistant message of only notes teaches a small model to answer
  // with only notes again.
  const answered = turns.slice(0, -1).filter((t) => t.tiles.length || withoutNotes(t.text));
  const history: ChatMessage[] = answered.flatMap((t) => {
    const answer = remembered(t);
    return [
      { role: 'user' as const, content: t.question },
      ...(answer ? [{ role: 'assistant' as const, content: answer }] : []),
    ];
  });
  history.push({ role: 'user', content: turns.at(-1)!.question });
  // Send at most the last 40 messages, as fbmcp-assist allows.
  const messages = history.slice(-40);
  if (messages[0]?.role === 'assistant') messages.shift();
  return messages;
}
