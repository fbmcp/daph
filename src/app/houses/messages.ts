// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MessagesBloc } from './messages.bloc';
import { AiAgreement } from './ai-agreement';
import { ConversationList } from './conversation-list';
import { ConversationPane } from './conversation';

/**
 * What guests write on the booking platforms, and the owner's answers. The open conversation and the list are in the
 * address, so a link opens the same view. On a narrow screen one of them shows at a time.
 */
@Component({
  selector: 'app-messages',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [MessagesBloc],
  imports: [RouterLink, AiAgreement, ConversationList, ConversationPane],
  template: `
    <div class="dash">
      <header class="top" [class.behind]="!!open()">
        <div>
          <h1>Messages</h1>
          <p class="page-lead">{{ lead() }}</p>
        </div>
        @if (bloc.counts()?.on !== false) {
          <button
            type="button"
            class="btn small"
            [disabled]="!!bloc.state().busy"
            (click)="bloc.add({ type: 'checkPressed' })"
          >
            {{ bloc.state().busy === 'check' ? 'Checking…' : 'Check for new messages' }}
          </button>
        }
      </header>

      @if (bloc.state().message; as m) {
        <p class="said" [class.bad]="!m.ok" role="status">{{ m.text }}</p>
      }
      @if (bloc.list.error() || bloc.detail.error()) {
        <div class="error-box" role="alert">
          The messages could not be read.
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'refreshPressed' })"
          >
            Try again
          </button>
        </div>
      }

      @if (bloc.counts()?.on) {
        <div class="asks" [class.behind]="!!open()">
          <app-ai-agreement kind="messages" (saved)="bloc.add({ type: 'refreshPressed' })" />
        </div>
      }

      <div class="panes" [class.reading]="!!open()">
        <section class="list" aria-label="Conversations">
          @if (booking()) {
            <p class="about muted">
              About one stay.
              <a routerLink="/messages">Show all messages</a>
            </p>
          } @else {
            <nav class="seg" aria-label="Which conversations">
              <a routerLink="/messages" [class.on]="!waiting()">All</a>
              <a routerLink="/messages" [queryParams]="{ show: 'waiting' }" [class.on]="waiting()">
                Waiting for you{{ bloc.counts()?.waiting ? ' · ' + bloc.counts()!.waiting : '' }}
              </a>
            </nav>
          }
          <app-conversation-list [show]="show()" [booking]="booking()" [open]="open()" />
        </section>

        <section class="talk" aria-label="Conversation">
          @if (open()) {
            <a class="back" routerLink="/messages" [queryParams]="{ show: show(), booking: null }"
              >‹ All messages</a
            >
            @if (bloc.conversation(); as d) {
              <app-conversation [detail]="d" />
            } @else if (!bloc.detail.error()) {
              <div class="skeleton" style="height: 420px" aria-label="Loading"></div>
            }
          } @else if (bloc.conversations()?.items?.length) {
            <p class="surface muted empty">Pick a conversation to read it.</p>
          }
        </section>
      </div>
    </div>
  `,
  styles: `
    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
    }
    .top {
      flex-wrap: wrap;
    }
    p {
      margin: 0;
    }
    .bad {
      color: var(--danger);
    }
    .panes {
      display: grid;
      grid-template-columns: minmax(260px, 360px) minmax(0, 1fr);
      gap: var(--sp-5);
      align-items: start;
    }
    .list,
    .talk {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      min-width: 0;
    }
    .seg {
      align-self: flex-start;
      max-width: 100%;
    }
    .seg a {
      padding: 6px 14px;
      border-radius: var(--r-pill);
      font-size: var(--fs-sm);
      color: var(--fg-2);
      text-decoration: none;
      white-space: nowrap;
    }
    .seg a.on {
      background: var(--accent);
      color: var(--accent-fg);
    }
    .back {
      display: none;
      font-size: var(--fs-sm);
    }
    @media (max-width: 860px) {
      .panes {
        grid-template-columns: minmax(0, 1fr);
      }
      .panes.reading .list,
      .top.behind,
      .asks.behind,
      .panes:not(.reading) .talk {
        display: none;
      }
      .back {
        display: block;
      }
    }
  `,
})
export class Messages {
  protected readonly bloc = inject(MessagesBloc);
  private readonly router = inject(Router);

  /** `waiting`: only the conversations that wait for an answer. */
  readonly show = input<string | undefined>(undefined);
  /** Only the conversations about this stay. */
  readonly booking = input<string | undefined>(undefined);
  /** The conversation that is open. */
  readonly open = input<string | undefined>(undefined);

  protected readonly waiting = computed(() => this.show() === 'waiting');
  protected readonly lead = computed(() => {
    const s = this.bloc.counts();
    if (!s) return 'What guests write on the booking platforms.';
    if (s.on === false) return 'Reading guests’ messages is switched off here.';
    if (!s.waiting) return 'Nobody waits for your answer.';
    const waits =
      s.waiting === 1
        ? '1 guest waits for your answer.'
        : `${s.waiting} guests wait for your answer.`;
    return s.urgent
      ? `${waits} ${s.urgent} of them ${s.urgent === 1 ? 'writes' : 'write'} about a danger.`
      : waits;
  });

  constructor() {
    effect(() =>
      this.bloc.add({
        type: 'opened',
        waiting: this.waiting(),
        booking: this.booking() ?? null,
        open: this.open() ?? null,
      }),
    );
    // A stay has one conversation as a rule: a link to its messages opens it.
    effect(() => {
      const items = this.bloc.conversations()?.items;
      if (this.booking() && !this.open() && items?.length === 1)
        void this.router.navigate(['/messages'], {
          queryParams: { booking: this.booking(), open: items[0]!.id },
          replaceUrl: true,
        });
    });
  }
}
