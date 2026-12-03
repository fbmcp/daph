// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  effect,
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
import { AiTile } from './ai-tile';
import { AssistService, ChatMessage, DashboardContext } from './assist';
import { remembered, Turn, withoutNotes } from './chat-memory';

export type { Turn } from './chat-memory';

/** The conversation; it lives as long as the page is open, so switching modes keeps it. */
@Injectable({ providedIn: 'root' })
export class ChatSession {
  private readonly assist = inject(AssistService);
  readonly turns = signal<Turn[]>([]);
  readonly busy = signal(false);
  private abort: AbortController | null = null;
  /** Stays the same for one conversation; the model's server may route and cache by it. */
  private conversationId = crypto.randomUUID();

  async ask(question: string, dashboard: DashboardContext | null): Promise<void> {
    if (this.busy() || !question.trim()) return;
    const history: ChatMessage[] = this.turns().flatMap((t) => {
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
      edit((t) => ({ ...t, done: true }));
      this.busy.set(false);
      this.abort = null;
    }
  }

  stop(): void {
    this.abort?.abort();
  }

  clear(): void {
    this.stop();
    this.turns.set([]);
    this.conversationId = crypto.randomUUID();
  }
}

/** The chat column: questions, the steps the assistant took, its answer and the tiles it proposes. */
@Component({
  selector: 'app-ai-chat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AiTile],
  template: `
    <div class="panel-head">
      <span class="title">Ask</span>
      @if (info.value(); as i) {
        <span
          class="where"
          [class.cloud]="i.cloud"
          [title]="(i.host ?? i.provider) + ' · ' + i.model"
        >
          {{ i.cloud ? 'Cloud model' : 'Local model' }} · <span class="mono">{{ i.model }}</span>
        </span>
      } @else if (info.error()) {
        <span class="where off">Assistant not reachable</span>
      }
      @if (chat.turns().length) {
        <button class="btn ghost small" (click)="chat.clear()">New chat</button>
      }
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
          <p class="muted">Ask about your data. The answer comes with tiles you can keep.</p>
          @for (s of suggestions; track s) {
            <button class="suggestion" (click)="send(s)">{{ s }}</button>
          }
        </div>
      }
      @for (t of chat.turns(); track $index) {
        <div class="q">{{ t.question }}</div>
        <div class="a fade-in">
          @if (t.steps.length) {
            <ul class="steps">
              @for (s of t.steps; track $index; let last = $last) {
                <li [class.running]="last && !t.done && !t.text && !t.tiles.length">
                  <span class="mark" aria-hidden="true">{{
                    last && !t.done && !t.text && !t.tiles.length ? '○' : '✓'
                  }}</span>{{ s }}
                </li>
              }
            </ul>
          } @else if (!t.done) {
            <p class="faint thinking">Thinking…</p>
          }
          @for (tile of t.tiles; track tile.id) {
            <div class="proposal">
              <app-ai-tile [tile]="tile" [height]="140" />
              @if (kept().has(tile.id)) {
                <span class="kept">✓ Kept: {{ tile.spec.title }}</span>
              } @else {
                <button class="btn small" (click)="keep.emit(tile)">+ Add to my dashboard</button>
              }
            </div>
          }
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
          @if (t.error) {
            <p class="error">{{ t.error }}</p>
          }
        </div>
      }
    </div>

    <form class="ask" (submit)="$event.preventDefault(); send(box.value); box.value = ''">
      <textarea
        #box
        class="input"
        rows="2"
        maxlength="8000"
        placeholder="Which terminals had more errors than last week?"
        aria-label="Question"
        (keydown.enter)="enter($event, box)"
      ></textarea>
      @if (chat.busy()) {
        <button type="button" class="btn" (click)="chat.stop()">Stop</button>
      } @else {
        <button type="submit" class="btn primary">Ask</button>
      }
    </form>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
    }
    .panel-head {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 12px 14px;
      border-bottom: 1px solid var(--line);
    }
    .title {
      font-weight: 500;
    }
    .where {
      flex: 1;
      font-size: 12px;
      color: var(--fg-3);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .where.cloud,
    .where.off {
      color: var(--fg-2);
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
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
    }
    .empty p {
      margin: 0 0 6px;
    }
    .suggestion {
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: none;
      color: var(--fg-2);
      padding: 6px 10px;
      font: inherit;
      font-size: 13px;
      text-align: left;
      cursor: pointer;
    }
    .suggestion:hover {
      color: var(--fg);
      background: var(--hover);
    }
    .q {
      align-self: flex-end;
      max-width: 85%;
      padding: 8px 12px;
      border-radius: var(--r-md);
      background: var(--fg);
      color: var(--bg);
      font-size: 13px;
      white-space: pre-wrap;
    }
    .a {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .steps {
      list-style: none;
      margin: 0;
      padding: 0;
      font-size: 12px;
      color: var(--fg-3);
    }
    .steps li {
      display: flex;
      gap: 6px;
    }
    .steps .mark {
      color: var(--ok);
    }
    .steps li.running .mark {
      color: var(--fg-3);
    }
    .thinking {
      margin: 0;
      font-size: 12px;
    }
    .proposal {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 6px;
    }
    .proposal app-ai-tile {
      align-self: stretch;
    }
    .kept {
      font-size: 12px;
      color: var(--ok);
    }
    .text {
      margin: 0;
      font-size: 13px;
      line-height: 1.5;
      white-space: pre-wrap;
    }
    .error {
      margin: 0;
      font-size: 13px;
      color: var(--danger);
    }
    .ask {
      display: flex;
      gap: 8px;
      align-items: flex-end;
      padding: 12px;
      border-top: 1px solid var(--line);
    }
    .ask textarea {
      flex: 1;
      resize: none;
      font: inherit;
      height: auto;
      padding: 8px 10px;
    }
  `,
})
export class AiChat {
  readonly dashboard = input<DashboardContext | null>(null);
  /** Tile ids already on the open dashboard. */
  readonly kept = input<Set<string>>(new Set());
  readonly keep = output<DashboardTile>();

  protected readonly chat = inject(ChatSession);
  private readonly assist = inject(AssistService);
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('log');

  protected readonly info = resource({ loader: () => this.assist.info() });

  constructor() {
    // Follow the answer as it streams in.
    effect(() => {
      this.chat.turns();
      requestAnimationFrame(() => this.scrollDown());
    });
  }

  protected readonly suggestions = [
    'How many ATM errors this week?',
    'Which terminals had more errors than last week?',
    'What are the most common printer faults?',
    'Show the trend per workflow this month',
  ];

  protected send(question: string): void {
    void this.chat.ask(question, this.dashboard());
  }

  /** Enter asks; Shift+Enter is a new line. */
  protected enter(e: Event, box: HTMLTextAreaElement): void {
    if ((e as KeyboardEvent).shiftKey) return;
    e.preventDefault();
    this.send(box.value);
    box.value = '';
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
