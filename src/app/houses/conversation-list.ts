// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MoreRows } from '../ui/more-rows';
import { MessagesBloc } from './messages.bloc';
import { aboutText, guestName, messageText, moment } from './messages-model';

/** The conversations, the latest first. The open one is in the address. */
@Component({
  selector: 'app-conversation-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MoreRows],
  template: `
    @if (bloc.conversations(); as page) {
      @if (page.items.length) {
        <ul class="surface rows">
          @for (c of page.items; track c.id) {
            <li>
              <a
                routerLink="/messages"
                [queryParams]="{ show: show(), booking: booking(), open: c.id }"
                [class.on]="c.id === open()"
                [attr.aria-current]="c.id === open() ? 'true' : null"
              >
                <span class="line">
                  <strong>{{ guestName(c) }}</strong>
                  <span class="faint small">{{ moment(c.lastAt) }}</span>
                </span>
                <span class="faint small">{{ about(c) }}</span>
                <span class="line">
                  <span class="last" [class.strong]="c.unread">
                    @if (c.last; as m) {
                      {{ m.from === 'owner' ? 'You: ' : '' }}{{ messageText(m) }}
                    }
                  </span>
                  @if (c.waiting) {
                    <span class="tag">{{
                      c.urgent ? 'Urgent' : c.unread ? 'New' : 'Waiting'
                    }}</span>
                  }
                </span>
              </a>
            </li>
          }
        </ul>
      } @else {
        <p class="surface muted empty">{{ nothing() }}</p>
      }
      <app-more-rows
        [shown]="page.items.length"
        [total]="page.total"
        [loading]="bloc.list.isLoading()"
        [words]="{ what: 'conversations' }"
        (more)="bloc.add({ type: 'morePressed' })"
      />
    } @else if (!bloc.list.error()) {
      <div class="skeleton" style="height: 280px" aria-label="Loading"></div>
    }
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    p {
      margin: 0;
    }
    .small {
      font-size: var(--fs-sm);
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      overflow: hidden;
    }
    .rows li + li {
      border-top: 1px solid var(--line);
    }
    .rows a {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: var(--sp-3) var(--sp-4);
      color: inherit;
      text-decoration: none;
    }
    .rows a:hover,
    .rows a.on {
      background: var(--bg);
    }
    .rows a.on {
      box-shadow: inset 3px 0 0 var(--accent);
    }
    .line {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: var(--sp-3);
      min-width: 0;
    }
    .line > .faint {
      flex: none;
    }
    .last {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--fs-sm);
      color: var(--fg-2);
    }
    .last.strong {
      color: var(--fg);
      font-weight: 600;
    }
    .tag {
      flex: none;
      font-size: var(--fs-xs);
      color: var(--danger);
    }
  `,
})
export class ConversationList {
  protected readonly bloc = inject(MessagesBloc);

  /** `waiting`: only the conversations that wait for an answer. */
  readonly show = input<string | undefined>(undefined);
  /** Only the conversations about this stay. */
  readonly booking = input<string | undefined>(undefined);
  /** The conversation that is open. */
  readonly open = input<string | undefined>(undefined);

  protected readonly nothing = computed(() => {
    if (this.booking()) return 'There are no messages about this stay.';
    if (this.show() === 'waiting') return 'Nobody waits for your answer.';
    return 'What guests write on the booking platforms shows here.';
  });

  protected readonly guestName = guestName;
  protected readonly messageText = messageText;
  protected readonly moment = moment;
  protected readonly about = aboutText;
}
