// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Conversation, ConversationDetail } from '../data/models/messages';
import { fileKey, MessagesBloc } from './messages.bloc';
import {
  aboutText,
  guestName,
  MAX_MESSAGE,
  messageText,
  moment,
  stateText,
} from './messages-model';
import { SuggestedAnswer } from './suggested-answer';

/** One conversation: its messages and the box for the owner’s answer. */
@Component({
  selector: 'app-conversation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, SuggestedAnswer],
  template: `
    @let d = detail();
    @let id = d.conversation.id;
    <div class="surface pane">
      <header>
        <div>
          <h2>{{ guestName(d.conversation) }}</h2>
          <p class="muted small">{{ about(d.conversation) }}</p>
        </div>
        <a
          class="btn small"
          [routerLink]="['/houses', d.conversation.houseId]"
          [queryParams]="{ tab: 'bookings' }"
          >Go to the house</a
        >
      </header>
      <div class="messages" #messages tabindex="0" role="log" aria-label="Messages">
        @if (d.total > d.messages.length) {
          @if (d.messages.length < 1000) {
            <button
              type="button"
              class="btn ghost small older"
              [disabled]="bloc.detail.isLoading()"
              (click)="bloc.add({ type: 'olderPressed' })"
            >
              Show older messages
            </button>
          } @else {
            <p class="faint small older">
              These are the latest 1,000. The older ones are on
              {{ d.conversation.platform }}.
            </p>
          }
        }
        @for (m of d.messages; track m.id) {
          <article [class]="m.from">
            <p class="words">{{ messageText(m) }}</p>
            @for (n of numbers(m.files); track n) {
              @let f = bloc.state().files[key(m.id, n)];
              @if (f && f !== 'loading' && f !== 'failed') {
                @if (f.picture) {
                  <img [src]="f.url" alt="Picture in this message" />
                }
                <a class="small" [href]="f.url" [download]="'file-' + (n + 1)">Save it</a>
              } @else {
                <button
                  type="button"
                  class="btn small"
                  [disabled]="f === 'loading'"
                  (click)="bloc.add({ type: 'filePressed', id, messageId: m.id, number: n })"
                >
                  {{
                    f === 'loading' ? 'Opening…' : 'Open file' + (m.files > 1 ? ' ' + (n + 1) : '')
                  }}
                </button>
                @if (f === 'failed') {
                  <span class="bad small">It could not be opened.</span>
                }
              }
            }
            <p class="faint when">
              {{ who(m.from, d.conversation) }} · {{ moment(m.at) }}
              @if (stateText(m, d.conversation.platform); as s) {
                · <span [class.bad]="m.state === 'not-sent'">{{ s }}</span>
              }
            </p>
          </article>
        }
      </div>
      @if (d.conversation.closed) {
        <p class="muted">
          {{ d.conversation.platform }} takes no more messages in this conversation.
        </p>
      } @else {
        @if (d.conversation.urgent) {
          <p class="danger" role="alert">
            This guest writes about something dangerous. Answer right away.
          </p>
        }
        @if (d.draft; as s) {
          <app-suggested-answer [id]="id" [draft]="s" />
        }
        <form (submit)="$event.preventDefault(); send(id, d.conversation.platform)">
          <label>
            <span class="muted small">Your answer</span>
            <textarea
              #box
              class="input"
              rows="3"
              [attr.maxlength]="maxMessage"
              [value]="bloc.state().written[id] ?? ''"
              (input)="bloc.add({ type: 'typed', id, text: box.value })"
            ></textarea>
          </label>
          <div class="acts">
            <button
              type="submit"
              class="btn primary small"
              [disabled]="!!bloc.state().busy || !(bloc.state().written[id] ?? '').trim()"
            >
              {{ bloc.state().busy === 'send' ? 'Sending…' : 'Send' }}
            </button>
            @if (d.conversation.waiting) {
              <button
                type="button"
                class="btn ghost small"
                [disabled]="!!bloc.state().busy"
                (click)="bloc.add({ type: 'donePressed', id })"
              >
                No answer needed
              </button>
            }
            <span class="faint small">
              {{ guestName(d.conversation) }} reads it on {{ d.conversation.platform }}.
            </span>
          </div>
        </form>
      }
    </div>
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    .pane > header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
    }
    p,
    h2 {
      margin: 0;
    }
    h2 {
      font-size: var(--fs-xl);
      overflow-wrap: anywhere;
    }
    .small {
      font-size: var(--fs-sm);
    }
    .bad {
      color: var(--danger);
    }
    .pane {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .pane > header .btn {
      flex: none;
    }
    .messages {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      max-height: max(260px, calc(100dvh - 520px));
      overflow-y: auto;
      overscroll-behavior: contain;
    }
    .older {
      align-self: center;
    }
    article {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      max-width: min(85%, 60ch);
      align-self: flex-start;
    }
    article.owner {
      align-self: flex-end;
      align-items: flex-end;
    }
    article.platform {
      align-self: center;
      align-items: center;
      text-align: center;
    }
    .words {
      padding: var(--sp-2) var(--sp-3);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--bg);
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .owner .words {
      border-color: var(--line-strong);
      background: var(--surface);
    }
    .platform .words {
      border: 0;
      background: none;
      color: var(--fg-2);
      font-size: var(--fs-sm);
    }
    img {
      max-width: 100%;
      max-height: 320px;
      border-radius: var(--r-sm);
    }
    .when {
      font-size: var(--fs-xs);
    }
    .danger {
      padding: var(--sp-2) var(--sp-3);
      border: 1px solid var(--danger);
      border-radius: var(--r-sm);
      color: var(--danger);
      font-weight: 600;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    textarea.input {
      width: 100%;
      box-sizing: border-box;
      height: auto;
      min-height: 5em;
      max-height: 40dvh;
      field-sizing: content;
      margin-top: 4px;
      padding-block: var(--sp-2);
      line-height: 1.5;
      resize: vertical;
    }
    .acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-3);
    }
    @media (max-width: 860px) {
      .messages {
        max-height: none;
      }
    }
  `,
})
export class ConversationPane {
  protected readonly bloc = inject(MessagesBloc);
  private readonly messages = viewChild<ElementRef<HTMLElement>>('messages');

  readonly detail = input.required<ConversationDetail>();

  protected readonly guestName = guestName;
  protected readonly messageText = messageText;
  protected readonly moment = moment;
  protected readonly stateText = stateText;
  protected readonly about = aboutText;
  protected readonly key = fileKey;
  protected readonly maxMessage = MAX_MESSAGE;

  /** Changes when another conversation opens and when a message is added at the end. */
  private readonly latest = computed(() => {
    const d = this.detail();
    return `${d.conversation.id} ${d.messages.at(-1)?.id}`;
  });
  private readonly showLatest = effect(() => {
    const box = this.messages()?.nativeElement;
    if (this.latest() && box)
      untracked(() => queueMicrotask(() => (box.scrollTop = box.scrollHeight)));
  });

  protected who(from: 'guest' | 'owner' | 'platform', c: Conversation): string {
    return from === 'owner' ? 'You' : from === 'guest' ? guestName(c) : c.platform;
  }

  protected numbers(count: number): number[] {
    return Array.from({ length: count }, (_, i) => i);
  }

  protected send(id: string, platform: string): void {
    this.bloc.add({ type: 'sendPressed', id, platform });
  }
}
