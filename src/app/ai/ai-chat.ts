// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  effect,
  computed,
  ElementRef,
  inject,
  Injectable,
  input,
  output,
  resource,
  signal,
  viewChild,
} from '@angular/core';
import { DashboardTile } from '../api/generated/models';
import { UsageTracker } from '../core/usage';
import { TileCard } from '../dashboards/tile';
import { SaveView } from '../graphs/save-view';
import { AssistService, ChatMessage, DashboardContext } from './assist';
import { followUps, parseChat, remembered, serializeChat, Turn, withoutNotes } from './chat-memory';

export type { Turn } from './chat-memory';

/** The error of an answer that ended without text or tiles. */
export const EMPTY_ANSWER = 'The assistant ended without an answer.';

/** A tile the user keeps, and where it was in the answer, so it can fly to the dashboard from there. */
export interface KeepEvent {
  tile: DashboardTile;
  from: DOMRect | null;
}

const CHAT_KEY = 'daph.chat';

function read(): string | null {
  try {
    return sessionStorage.getItem(CHAT_KEY);
  } catch {
    return null;
  }
}

function write(text: string): void {
  try {
    sessionStorage.setItem(CHAT_KEY, text);
  } catch {
    // Storage full or blocked: the chat works, it just does not survive a reload.
  }
}

/** Forgets the saved conversation, for sign-out. */
export function forgetChat(): void {
  try {
    sessionStorage.removeItem(CHAT_KEY);
  } catch {
    // Nothing to forget.
  }
}

/** The conversation; it lives as long as the tab is open, so switching pages or reloading keeps it. */
@Injectable({ providedIn: 'root' })
export class ChatSession {
  private readonly assist = inject(AssistService);
  private readonly usage = inject(UsageTracker);
  readonly turns = signal<Turn[]>([]);
  readonly busy = signal(false);
  private abort: AbortController | null = null;
  /** Stays the same for one conversation; the model's server may route and cache by it. */
  private conversationId: string = crypto.randomUUID();

  constructor() {
    // A reload keeps the conversation (for this tab only: sessionStorage ends with it).
    const saved = parseChat(read());
    if (saved) {
      this.conversationId = saved.id;
      this.turns.set(saved.turns);
    }
    effect(() => {
      const turns = this.turns();
      // Saved once an answer is done, not on every streamed word.
      if (!this.busy()) write(serializeChat(this.conversationId, turns));
    });
  }

  async ask(question: string, dashboard: DashboardContext | null): Promise<void> {
    if (this.busy() || !question.trim()) return;
    // Only that a question was asked, never its text.
    this.usage.action('ai.asked');
    // Questions that got no answer are left out: an assistant message of only notes teaches a small model to answer
    // with only notes again.
    const answered = this.turns().filter((t) => t.tiles.length || withoutNotes(t.text));
    const history: ChatMessage[] = answered.flatMap((t) => {
      const answer = remembered(t);
      return [
        { role: 'user' as const, content: t.question },
        ...(answer ? [{ role: 'assistant' as const, content: answer }] : []),
      ];
    });
    history.push({ role: 'user', content: question.trim() });
    // Send at most the last 40 messages, as fbmcp-assist allows.
    const messages = history.slice(-40);
    if (messages[0]?.role === 'assistant') messages.shift();

    this.turns.update((l) => [
      ...l,
      { question: question.trim(), steps: [], text: '', tiles: [], error: null, done: false },
    ]);
    const edit = (f: (t: Turn) => Turn) =>
      this.turns.update((l) => [...l.slice(0, -1), f(l[l.length - 1])]);

    this.busy.set(true);
    this.abort = new AbortController();
    try {
      for await (const e of this.assist.chat(
        messages,
        dashboard,
        this.conversationId,
        this.abort.signal,
      )) {
        if (e.type === 'step') edit((t) => ({ ...t, steps: [...t.steps, e.text] }));
        else if (e.type === 'text') edit((t) => ({ ...t, text: t.text + e.delta }));
        else if (e.type === 'tile') edit((t) => ({ ...t, tiles: [...t.tiles, e.tile] }));
        else if (e.type === 'error') edit((t) => ({ ...t, error: e.message }));
      }
    } catch (e) {
      const stopped = e instanceof DOMException && e.name === 'AbortError';
      edit((t) => ({ ...t, error: stopped ? 'Stopped.' : 'The assistant is not reachable.' }));
    } finally {
      // A small model sometimes ends with nothing but copies of the portal's notes, which the chat hides: say so,
      // instead of an answer that silently shows nothing.
      edit((t) =>
        !t.error && !t.tiles.length && !withoutNotes(t.text)
          ? { ...t, error: EMPTY_ANSWER, done: true }
          : { ...t, done: true },
      );
      this.busy.set(false);
      this.abort = null;
    }
  }

  stop(): void {
    this.abort?.abort();
  }

  /** Asks the last question again, in place of its failed answer. */
  async retry(dashboard: DashboardContext | null): Promise<void> {
    const last = this.turns().at(-1);
    if (this.busy() || !last) return;
    this.turns.update((l) => l.slice(0, -1));
    await this.ask(last.question, dashboard);
  }

  clear(): void {
    this.stop();
    this.turns.set([]);
    this.conversationId = crypto.randomUUID();
  }
}

/** The chat column: questions, the steps the assistant took, its answer, the tiles it proposes and follow-ups. */
@Component({
  selector: 'app-ai-chat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TileCard, SaveView],
  template: `
    <div class="panel-head">
      <span class="avatar" aria-hidden="true">
        <svg viewBox="0 0 16 16">
          <path d="M8 1.5 9.4 6.6 14.5 8 9.4 9.4 8 14.5 6.6 9.4 1.5 8 6.6 6.6Z" />
        </svg>
      </span>
      <div class="who">
        <span class="title">Assistant</span>
        @if (info.value(); as i) {
          <span
            class="where"
            [class.cloud]="i.cloud"
            [title]="(i.host ?? i.provider) + ' · ' + i.model"
          >
            Read-only · {{ i.cloud ? 'Cloud model' : 'Local model' }} ·
            <span class="mono">{{ i.model }}</span>
          </span>
        } @else if (info.error()) {
          <span class="where off">Assistant not reachable</span>
        } @else {
          <span class="where">Connecting…</span>
        }
      </div>
      @if (chat.turns().length) {
        <button class="icon" title="New chat" aria-label="New chat" (click)="chat.clear()">
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
        </button>
      }
      <button
        class="icon"
        title="Hide the chat"
        aria-label="Hide the chat"
        (click)="collapse.emit()"
      >
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.5 4.5 4.5L6 12.5" /></svg>
      </button>
    </div>

    @if (info.value()?.cloud) {
      <p class="notice">
        Questions, and the numbers the model reads to answer them, are sent to
        {{ info.value()!.host ?? info.value()!.provider }}.
      </p>
    }

    <div class="log" #log>
      @if (chat.turns().length === 0) {
        <div class="empty">
          <span class="avatar big" aria-hidden="true">
            <svg viewBox="0 0 16 16">
              <path d="M8 1.5 9.4 6.6 14.5 8 9.4 9.4 8 14.5 6.6 9.4 1.5 8 6.6 6.6Z" />
            </svg>
          </span>
          <p class="hello">Ask about your data.</p>
          <p class="muted">
            @if (dashboard()?.tiles?.length) {
              I can see the {{ dashboard()!.tiles.length }} tiles on “{{ dashboard()!.title }}”. Ask
              about them, or ask something new and keep the answer.
            } @else {
              Your dashboard is empty. Ask a question and keep the answers you want as tiles.
            }
          </p>
          <div class="suggestions">
            @for (s of suggestions; track s) {
              <button class="suggest-chip" (click)="send(s)">{{ s }}</button>
            }
          </div>
        </div>
      }
      @for (t of chat.turns(); track $index; let lastTurn = $last) {
        <div class="q fade-in">{{ t.question }}</div>
        <div class="a fade-in">
          @if (t.steps.length) {
            <details class="steps" [open]="!t.done">
              <summary>
                @if (t.done) {
                  <span class="mark ok" aria-hidden="true">✓</span>{{ stepSummary(t) }}
                } @else {
                  <span class="spinner" aria-hidden="true"></span>{{ t.steps[t.steps.length - 1] }}
                }
              </summary>
              <ul>
                @for (s of t.steps; track $index; let last = $last) {
                  <li>
                    <span class="mark" [class.ok]="t.done || !last" aria-hidden="true">{{
                      t.done || !last ? '✓' : '○'
                    }}</span>{{ s }}
                  </li>
                }
              </ul>
            </details>
          } @else if (!t.done) {
            <p class="thinking"><span class="spinner" aria-hidden="true"></span>Thinking…</p>
          }

          @if (t.text || t.tiles.length) {
            <div class="card" #card>
              @if (t.text) {
                <p class="text">
                  @for (part of bold(t.text); track $index) {
                    @if (part.strong) {
                      <strong>{{ part.text }}</strong>
                    } @else {
                      <span>{{ part.text }}</span>
                    }
                  }
                </p>
              }
              @if (unkept(t) > 1) {
                <button class="btn small keep" (click)="keepAll(t, card)">
                  + Add all {{ unkept(t) }} to my dashboard
                </button>
              }
              @for (tile of t.tiles; track tile.id) {
                <div class="proposal" #proposal>
                  <app-tile [tile]="tile" [height]="150" />
                  @if (kept().has(tile.id)) {
                    <button
                      class="kept"
                      title="Show it on the dashboard"
                      (click)="reveal.emit(tile.id)"
                    >
                      <span class="mark ok" aria-hidden="true">✓</span> On your dashboard
                    </button>
                  } @else {
                    <button class="btn primary small keep" (click)="keepTile(tile, proposal)">
                      + Add to my dashboard
                    </button>
                  }
                  @if (tile.spec.workflow) {
                    <app-save-view [options]="[{ label: tile.spec.title, spec: tile.spec }]" />
                  }
                </div>
              }
            </div>
          }
          @if (t.error) {
            <p class="error">
              {{ t.error }}
              @if (t.done && lastTurn && !chat.busy() && t.error !== 'Stopped.') {
                <button class="btn small retry" (click)="chat.retry(dashboard())">Try again</button>
              }
            </p>
          }
          @if (t.done && lastTurn && !chat.busy() && nextQuestions(t).length) {
            <div class="follow fade-in">
              <span class="faint">Suggested follow-up</span>
              @for (f of nextQuestions(t); track f) {
                <button class="suggest-chip" (click)="send(f)">{{ f }}</button>
              }
            </div>
          }
        </div>
      }
    </div>

    <form class="ask" (submit)="$event.preventDefault(); submit()">
      <div class="box" [class.busy]="chat.busy()">
        <textarea
          #box
          rows="1"
          maxlength="8000"
          [placeholder]="placeholder()"
          aria-label="Question"
          (input)="grow()"
          (keydown.enter)="enter($event)"
        ></textarea>
        @if (chat.busy()) {
          <button
            type="button"
            class="send stop"
            title="Stop"
            aria-label="Stop the answer"
            (click)="chat.stop()"
          >
            <i></i>
          </button>
        } @else {
          <button type="submit" class="send" title="Ask (Enter)" aria-label="Ask">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
            </svg>
          </button>
        }
      </div>
      <span class="hint faint">Enter to ask · Shift+Enter for a new line · / to focus</span>
    </form>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      border: 1px solid var(--line);
      border-radius: 14px;
      background: var(--surface);
      box-shadow: 0 8px 30px rgb(0 0 0 / 0.04);
      overflow: hidden;
    }
    svg {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .panel-head {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 10px 10px 14px;
      border-bottom: 1px solid var(--line);
    }
    .avatar {
      display: grid;
      place-items: center;
      flex: none;
      width: 28px;
      height: 28px;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: var(--bg);
    }
    .avatar.big {
      width: 48px;
      height: 48px;
      box-shadow: 0 6px 20px rgb(0 0 0 / 0.06);
    }
    .avatar.big svg {
      width: 20px;
      height: 20px;
    }
    .who {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .title {
      font-weight: 500;
      font-size: 13.5px;
    }
    .where {
      font-size: 11.5px;
      color: var(--fg-3);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .where.cloud,
    .where.off {
      color: var(--fg-2);
    }
    .icon {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      color: var(--fg-3);
      cursor: pointer;
    }
    .icon:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .notice {
      margin: 0;
      padding: 8px 14px;
      font-size: 12px;
      color: var(--fg-2);
      background: var(--hover);
      border-bottom: 1px solid var(--line);
    }
    .log {
      flex: 1;
      overflow-y: auto;
      padding: 16px 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      scroll-behavior: smooth;
    }
    .empty {
      margin: auto 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 8px;
      padding: 8px;
    }
    .empty p {
      margin: 0;
      font-size: 13px;
      max-width: 300px;
    }
    .hello {
      font-size: 16px !important;
      font-weight: 500;
    }
    .suggestions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 6px;
      margin-top: 10px;
      width: 100%;
    }
    .q {
      align-self: flex-end;
      max-width: 85%;
      padding: 8px 12px;
      border-radius: 14px 14px 4px 14px;
      background: var(--accent);
      color: var(--accent-fg);
      font-size: 13px;
      white-space: pre-wrap;
    }
    .a {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .steps {
      font-size: 12px;
      color: var(--fg-3);
    }
    .steps summary {
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      list-style: none;
    }
    .steps summary::-webkit-details-marker {
      display: none;
    }
    .steps summary:hover {
      color: var(--fg-2);
    }
    .steps ul {
      list-style: none;
      margin: 4px 0 0;
      padding: 0 0 0 4px;
      border-left: 1px solid var(--line);
    }
    .steps li {
      display: flex;
      gap: 6px;
      padding: 1px 0 1px 8px;
    }
    .mark {
      color: var(--fg-3);
    }
    .mark.ok {
      color: var(--ok);
    }
    .thinking {
      display: flex;
      align-items: center;
      gap: 6px;
      margin: 0;
      font-size: 12px;
      color: var(--fg-3);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 12px;
      border: 1px solid var(--line);
      border-radius: 12px;
      background: var(--bg);
    }
    .proposal {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
    }
    .proposal app-tile {
      align-self: stretch;
    }
    .keep {
      border-radius: 999px;
    }
    .kept {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 26px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      font: inherit;
      font-size: 12.5px;
      color: var(--fg-2);
      cursor: pointer;
    }
    .kept:hover {
      color: var(--fg);
      border-color: var(--line-strong);
    }
    .text {
      margin: 0;
      font-size: 13px;
      line-height: 1.55;
      white-space: pre-wrap;
    }
    .error {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin: 0;
      font-size: 13px;
      color: var(--danger);
    }
    .retry {
      border-radius: 999px;
    }
    .follow {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
      margin-top: 2px;
      font-size: 12px;
    }
    .ask {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 10px 12px 10px;
    }
    .box {
      display: flex;
      align-items: flex-end;
      gap: 8px;
      padding: 6px 6px 6px 14px;
      border: 1px solid var(--line-strong);
      border-radius: 20px;
      background: var(--surface);
      transition:
        border-color var(--t-fast) var(--ease),
        box-shadow var(--t-fast) var(--ease);
    }
    .box:focus-within {
      border-color: var(--fg-2);
      box-shadow: 0 0 0 3px var(--hover);
    }
    textarea {
      flex: 1;
      min-height: 28px;
      max-height: 160px;
      padding: 5px 0;
      border: 0;
      outline: none;
      resize: none;
      background: none;
      color: var(--fg);
      font: inherit;
      font-size: 13.5px;
      line-height: 18px;
    }
    .send {
      display: grid;
      place-items: center;
      flex: none;
      width: 28px;
      height: 28px;
      border: 0;
      border-radius: 50%;
      background: var(--accent);
      color: var(--accent-fg);
      cursor: pointer;
    }
    .send:hover {
      opacity: 0.88;
    }
    .send.stop i {
      width: 9px;
      height: 9px;
      border-radius: 2px;
      background: currentColor;
    }
    .hint {
      font-size: 11px;
      padding-left: 14px;
    }
  `,
})
export class AiChat {
  readonly dashboard = input<DashboardContext | null>(null);
  /** Tile ids already on the open dashboard. */
  readonly kept = input<Set<string>>(new Set());
  readonly keep = output<KeepEvent>();
  /** "On your dashboard" was clicked: show that tile. */
  readonly reveal = output<string>();
  readonly collapse = output<void>();

  protected readonly chat = inject(ChatSession);
  private readonly assist = inject(AssistService);
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('log');
  private readonly boxEl = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');

  protected readonly info = resource({ loader: () => this.assist.info() });

  protected readonly placeholder = computed(() =>
    this.chat.turns().length
      ? 'Ask a follow-up…'
      : this.dashboard()?.tiles.length
        ? 'Ask about this dashboard…'
        : 'Ask about your data…',
  );

  constructor() {
    // Follow the answer as it streams in.
    effect(() => {
      this.chat.turns();
      requestAnimationFrame(() => this.scrollDown());
    });
  }

  protected readonly suggestions = [
    'How many events this week, compared with last week?',
    'Which sources had more errors than last week?',
    'What are the most common categories?',
    'Show the trend per workflow this month',
  ];

  /** Starts a question in the box (for example about a tile) and puts the cursor at its end. */
  draft(text: string): void {
    const box = this.boxEl().nativeElement;
    if (text) box.value = text;
    this.grow();
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }

  protected send(question: string): void {
    void this.chat.ask(question, this.dashboard());
  }

  protected submit(): void {
    const box = this.boxEl().nativeElement;
    if (this.chat.busy() || !box.value.trim()) return;
    this.send(box.value);
    box.value = '';
    this.grow();
  }

  /** Enter asks; Shift+Enter is a new line. */
  protected enter(e: Event): void {
    if ((e as KeyboardEvent).shiftKey || (e as KeyboardEvent).isComposing) return;
    e.preventDefault();
    this.submit();
  }

  /** The box grows with the question, up to its max height. */
  protected grow(): void {
    const box = this.boxEl().nativeElement;
    box.style.height = 'auto';
    box.style.height = `${box.scrollHeight}px`;
  }

  protected keepTile(tile: DashboardTile, el: HTMLElement): void {
    const card = el.querySelector('app-tile');
    this.keep.emit({ tile, from: card?.getBoundingClientRect() ?? null });
  }

  protected unkept(t: Turn): number {
    const kept = this.kept();
    return t.tiles.filter((x) => !kept.has(x.id)).length;
  }

  /** Keeps every tile of an answer that is not on the dashboard yet, in the order they were shown. */
  protected keepAll(t: Turn, card: HTMLElement): void {
    const boxes = card.querySelectorAll<HTMLElement>('.proposal');
    t.tiles.forEach((tile, i) => {
      if (!this.kept().has(tile.id) && boxes[i]) this.keepTile(tile, boxes[i]);
    });
  }

  protected stepSummary(t: Turn): string {
    const reads = t.steps.length;
    return reads === 1 ? t.steps[0] : `Read the data in ${reads} steps`;
  }

  protected nextQuestions(t: Turn): string[] {
    return followUps(t.text);
  }

  /** Splits **bold** out of the answer, so it is drawn without HTML from the model. */
  protected bold(text: string): { text: string; strong: boolean }[] {
    return withoutNotes(text)
      .split(/\*\*(.+?)\*\*/g)
      .map((t, i) => ({ text: t, strong: i % 2 === 1 }));
  }

  private scrollDown(): void {
    const el = this.logEl()?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }
}
