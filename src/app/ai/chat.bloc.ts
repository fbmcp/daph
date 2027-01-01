// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, effect, inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import { UsageTracker } from '../core/usage';
import { iso } from '../dashboards/tile-data';
import { AssistRepository } from '../data/assist.repository';
import { AssistantRepository } from '../data/assistant.repository';
import type { ActionProposalStatus, ActionResult } from '../data/models/assistant';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { blocksFromAnswer, contentOf, emptyReport } from '../reports/report-blocks';
import { AssistEvent, ChatMessage, DashboardContext, ScopeContext } from './assist';
import { readSaved, toggled, writeSaved } from './saved-questions';
import { parseChat, remembered, serializeChat, Turn, withoutNotes } from './chat-memory';
import { readChat, writeChat } from './chat-storage';

/** The error of an answer that ended without text or tiles. */
export const EMPTY_ANSWER = 'The assistant ended without an answer.';

export interface VerticalConversation {
  conversationId: string;
  turns: Turn[];
}

export interface ChatState {
  turns: Turn[];
  busy: boolean;
  /** Stays the same for one conversation; the model's server may route and cache by it. */
  conversationId: string;
  /** Isolated conversation history per vertical MCP assistant. */
  buckets: Record<string, VerticalConversation>;
  /** Counts the questions sent, so a late word of an earlier answer is dropped. */
  run: number;
  /** Where the visible chat is: a workspace's vertical and what its page shows. Sent with each question. */
  scope: ScopeContext | null;
  /** Questions the user pinned. */
  saved: string[];
}

export type ChatEvent =
  | { type: 'opened' }
  | { type: 'asked'; question: string; dashboard: DashboardContext | null }
  | { type: 'retried'; dashboard: DashboardContext | null }
  | { type: 'stopped' }
  | { type: 'cleared'; conversationId: string }
  | { type: 'answered'; run: number; event: AssistEvent }
  | { type: 'ended'; run: number; failure: string | null }
  | { type: 'scoped'; scope: ScopeContext | null }
  | { type: 'rated'; index: number; rating: 'up' | 'down'; comment?: string }
  | { type: 'pinned'; question: string }
  | { type: 'reportMenuOpened' }
  | { type: 'addedToReport'; index: number; reportId: string | null }
  | {
      type: 'reported';
      index: number;
      report: { id: string; title: string } | null;
      error?: string;
    }
  | { type: 'actionConfirmed'; turnIndex: number; actionId: string }
  | { type: 'actionCancelled'; turnIndex: number; actionId: string }
  | {
      type: 'actionSettled';
      turnIndex: number;
      actionId: string;
      status: ActionProposalStatus;
      result?: ActionResult;
    };

const newTurn = (question: string): Turn => ({
  question,
  steps: [],
  text: '',
  tiles: [],
  error: null,
  done: false,
});

/** The state with turn `index` changed. */
const editAt = (state: ChatState, index: number, edit: (t: Turn) => Turn): ChatState =>
  state.turns[index]
    ? { ...state, turns: state.turns.map((t, i) => (i === index ? edit(t) : t)) }
    : state;

/** The state with the last turn changed. */
const editLast = (state: ChatState, edit: (t: Turn) => Turn): ChatState => ({
  ...state,
  turns: [...state.turns.slice(0, -1), edit(state.turns[state.turns.length - 1]!)],
});

function verticalKey(scope: ScopeContext | null): string {
  return scope?.preset ?? 'general';
}

function loadBucket(vertical: string): VerticalConversation {
  const saved =
    parseChat(readChat(vertical)) ?? (vertical === 'general' ? parseChat(readChat()) : null);
  return {
    conversationId: saved?.id ?? crypto.randomUUID(),
    turns: saved?.turns ?? [],
  };
}

function initial(): ChatState {
  // A reload keeps the conversation for the default vertical.
  const bucket = loadBucket('general');
  return {
    turns: bucket.turns,
    busy: false,
    conversationId: bucket.conversationId,
    buckets: { general: bucket },
    run: 0,
    scope: null,
    saved: readSaved(),
  };
}

/**
 * The conversation with the assistant. One for the whole app, not one per chat column: it lives as long as the tab,
 * so switching pages keeps it and an answer goes on streaming.
 */
@Injectable({ providedIn: 'root' })
export class ChatBloc extends Bloc<ChatEvent, ChatState> {
  private readonly assist = inject(AssistRepository);
  private readonly clock = inject(DataClock);
  private readonly usage = inject(UsageTracker);
  private readonly assistant = inject(AssistantRepository);
  private readonly reportsRepo = inject(ReportDocumentsRepository);

  readonly info = resource({ loader: () => this.assist.info() });
  /** The shipped verticals and the installation's own starter questions; both may be missing on older services. */
  readonly verticals = resource({ loader: () => this.assist.verticals().catch(() => []) });
  readonly prompts = resource({ loader: () => this.assistant.prompts().catch(() => []) });
  /** The user's reports, read when the "Add to report" menu first opens. */
  private readonly reportMenu = signal(false);
  readonly reports = resource({
    params: () => (this.reportMenu() ? {} : undefined),
    loader: () => this.reportsRepo.list(),
  });
  readonly scope = computed(() => this.state().scope);
  readonly saved = computed(() => this.state().saved);
  /** The starter questions of the chat's vertical: the installation's own, else the shipped ones. */
  readonly starters = computed(() => {
    const preset = this.scope()?.preset ?? 'general';
    const own = this.prompts.hasValue()
      ? this.prompts.value().find((p) => p.preset === preset)?.starters
      : null;
    if (own?.length) return own;
    const shipped = this.verticals.hasValue()
      ? this.verticals.value().find((v) => v.preset === preset)?.starters
      : null;
    return shipped ?? [];
  });
  readonly turns = computed(() => this.state().turns);
  readonly busy = computed(() => this.state().busy);
  private readonly conversationId = computed(() => this.state().conversationId);
  /** Dedicated vertical MCP assistant metadata for the active scope, if reported by fbmcp-assist. */
  readonly activeAssistant = computed(() => {
    const preset = verticalKey(this.scope());
    const list = this.info.hasValue() ? (this.info.value().assistants ?? []) : [];
    return list.find((a) => a.preset === preset) ?? null;
  });

  private abort: AbortController | null = null;
  private sent = 0;

  constructor() {
    super(initial());
    effect(() => {
      const turns = this.turns();
      const id = this.conversationId();
      const vertical = verticalKey(this.scope());
      // Saved once an answer is done, not on every streamed word.
      if (!this.busy()) writeChat(serializeChat(id, turns), vertical);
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
      case 'cleared': {
        const key = verticalKey(state.scope);
        const cleared = { conversationId: event.conversationId, turns: [] };
        return {
          ...state,
          turns: [],
          busy: false,
          conversationId: event.conversationId,
          buckets: { ...state.buckets, [key]: cleared },
        };
      }
      case 'scoped': {
        if (sameScope(state.scope, event.scope)) return state;
        const oldVertical = verticalKey(state.scope);
        const newVertical = verticalKey(event.scope);
        if (oldVertical !== newVertical && !state.busy) {
          const buckets: Record<string, VerticalConversation> = {
            ...state.buckets,
            [oldVertical]: { conversationId: state.conversationId, turns: state.turns },
          };
          const target = buckets[newVertical] ?? loadBucket(newVertical);
          buckets[newVertical] = target;
          return {
            ...state,
            scope: event.scope,
            turns: target.turns,
            conversationId: target.conversationId,
            buckets,
          };
        }
        // Another workspace within the same vertical starts a fresh conversation, so a follow-up never carries
        // the last workspace's answers. A change of page or filter in the same workspace keeps it.
        const moved = (state.scope?.workspace ?? null) !== (event.scope?.workspace ?? null);
        if (moved && state.turns.length && !state.busy) {
          const fresh = { conversationId: crypto.randomUUID(), turns: [] };
          return {
            ...state,
            scope: event.scope,
            turns: [],
            conversationId: fresh.conversationId,
            buckets: { ...state.buckets, [newVertical]: fresh },
          };
        }
        return { ...state, scope: event.scope };
      }
      case 'rated':
        return editAt(state, event.index, (t) => ({ ...t, rating: event.rating }));
      case 'pinned':
        return { ...state, saved: toggled(state.saved, event.question) };
      case 'reportMenuOpened':
      case 'addedToReport':
        return state;
      case 'reported':
        return editAt(state, event.index, (t) => ({
          ...t,
          report: event.report,
          error: event.error ?? t.error,
        }));
      case 'actionConfirmed':
        return editAt(state, event.turnIndex, (t) => ({
          ...t,
          proposals: (t.proposals ?? []).map((p) =>
            p.actionId === event.actionId ? { ...p, status: 'confirming' as const } : p,
          ),
        }));
      case 'actionCancelled':
        return editAt(state, event.turnIndex, (t) => ({
          ...t,
          proposals: (t.proposals ?? []).map((p) =>
            p.actionId === event.actionId ? { ...p, status: 'cancelled' as const } : p,
          ),
        }));
      case 'actionSettled':
        return editAt(state, event.turnIndex, (t) => ({
          ...t,
          proposals: (t.proposals ?? []).map((p) =>
            p.actionId === event.actionId
              ? { ...p, status: event.status, result: event.result }
              : p,
          ),
        }));
      case 'answered': {
        if (event.run !== state.run || !state.busy) return state;
        const e = event.event;
        if (e.type === 'step')
          return editLast(state, (t) => ({ ...t, steps: [...t.steps, e.text] }));
        if (e.type === 'text') return editLast(state, (t) => ({ ...t, text: t.text + e.delta }));
        if (e.type === 'tile')
          return editLast(state, (t) => ({ ...t, tiles: [...t.tiles, e.tile] }));
        if (e.type === 'proposal')
          return editLast(state, (t) => ({
            ...t,
            proposals: [...(t.proposals ?? []), e.proposal],
          }));
        if (e.type === 'error') return editLast(state, (t) => ({ ...t, error: e.message }));
        if (e.type === 'done' && e.notice)
          return editLast(state, (t) => ({ ...t, notice: e.notice }));
        return state;
      }
      case 'ended': {
        if (event.run !== state.run || !state.busy) return state;
        const done = editLast(state, (t) => {
          const error = event.failure ?? t.error;
          // A small model sometimes ends with nothing but copies of the portal's notes, which the chat hides: say
          // so, instead of an answer that silently shows nothing.
          const empty =
            !error && !t.tiles.length && !(t.proposals?.length ?? 0) && !withoutNotes(t.text);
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
      case 'rated':
        void this.rate(state, event.index, event.rating, event.comment);
        break;
      case 'pinned':
        writeSaved(this.state().saved);
        break;
      case 'reportMenuOpened':
        this.reportMenu.set(true);
        break;
      case 'addedToReport':
        void this.addToReport(state, event.index, event.reportId);
        break;
      case 'actionConfirmed':
        void this.confirmAction(event.turnIndex, event.actionId);
        break;
      case 'actionCancelled':
        void this.cancelAction(event.turnIndex, event.actionId);
        break;
    }
  }

  private async confirmAction(turnIndex: number, actionId: string): Promise<void> {
    try {
      const result = await this.assist.confirmAction(actionId);
      this.add({
        type: 'actionSettled',
        turnIndex,
        actionId,
        status: result.ok ? 'applied' : 'failed',
        result,
      });
    } catch {
      this.add({
        type: 'actionSettled',
        turnIndex,
        actionId,
        status: 'failed',
        result: { ok: false, summary: '', error: 'The action could not be completed.' },
      });
    }
  }

  private async cancelAction(turnIndex: number, actionId: string): Promise<void> {
    try {
      await this.assist.cancelAction(actionId);
    } catch {
      // Already marked cancelled locally.
    }
  }

  /** Sends the rating to fbmcp-c, with the question and the answer's text, so admins can improve the prompt. */
  private async rate(
    state: ChatState,
    index: number,
    rating: 'up' | 'down',
    comment?: string,
  ): Promise<void> {
    const t = state.turns[index];
    if (!t) return;
    try {
      await this.assistant.rate({
        rating,
        preset: state.scope?.preset ?? null,
        model: this.info.hasValue() ? this.info.value().model : null,
        question: t.question,
        answer: withoutNotes(t.text).slice(0, 4000),
        comment: comment?.trim() || null,
      });
    } catch {
      // A rating that does not arrive is not worth an error in the chat.
    }
  }

  /** Adds an answer to a report (a new one when `reportId` is null): its question, finding and charts. */
  private async addToReport(
    state: ChatState,
    index: number,
    reportId: string | null,
  ): Promise<void> {
    const t = state.turns[index];
    if (!t) return;
    const blocks = blocksFromAnswer(t.question, t.text, t.steps, t.tiles);
    try {
      const saved = reportId
        ? await this.reportsRepo
            .get(reportId)
            .then((r) =>
              this.reportsRepo.update(
                r.id,
                { ...contentOf(r), blocks: [...r.blocks, ...blocks] },
                r.eTag,
              ),
            )
        : await this.reportsRepo.create({
            ...emptyReport(t.question, state.scope?.preset ?? null),
            blocks,
          });
      this.add({ type: 'reported', index, report: { id: saved.id, title: saved.title } });
      this.reports.reload();
    } catch {
      this.add({
        type: 'reported',
        index,
        report: null,
        error: 'The answer could not be added to the report.',
      });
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
        { scope: state.scope, dataClock: iso(this.clock.at()) },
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

/** Two scopes ask the same thing. */
function sameScope(a: ScopeContext | null, b: ScopeContext | null): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
