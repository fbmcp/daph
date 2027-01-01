// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { UpcomingItem } from '../data/models/portfolio';
import { upcomingText } from './summary';
import { day, when } from './words';

/** What is coming up: guests and tenants arriving and leaving, rent and maintenance due. Overdue first, then by day. */
@Component({
  selector: 'app-upcoming-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <ul class="list">
      @for (u of shown(); track u.kind + u.itemId + u.date) {
        <li>
          <span
            class="dot"
            [attr.data-kind]="u.kind"
            [class.overdue]="u.overdue"
            aria-hidden="true"
          ></span>
          <span class="date mono">{{ day(u.date, today()) }}</span>
          <span class="what">
            {{ text(u) }}
            @if (showHouse()) {
              ·
              <a [routerLink]="['/houses', u.houseId]" [queryParams]="{ tab: tabOf(u) }">{{
                u.houseName
              }}</a>
            }
          </span>
          <span class="when" [class.bad]="u.overdue">{{ when(u.date, today()) }}</span>
        </li>
      } @empty {
        <li class="empty muted">{{ empty() }}</li>
      }
      @if (hidden() > 0) {
        <li class="more faint">+ {{ hidden() }} {{ more() }}</li>
      }
    </ul>
  `,
  styles: `
    .list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
    }
    li {
      display: grid;
      grid-template-columns: 10px 64px minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--sp-3);
      padding: 10px 0;
      border-bottom: 1px solid var(--line);
    }
    li:last-child {
      border-bottom: 0;
    }
    li.empty,
    li.more {
      display: block;
    }
    li.more {
      font-size: var(--fs-xs);
      padding: 10px 0 0;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .dot[data-kind='check-in'],
    .dot[data-kind='move-in'] {
      background: var(--ok);
    }
    .dot[data-kind='check-out'],
    .dot[data-kind='move-out'] {
      background: var(--s1);
    }
    .dot[data-kind='rent'],
    .dot[data-kind='maintenance'] {
      background: var(--warn);
    }
    .dot.overdue {
      background: var(--danger);
    }
    .date {
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .what {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    @media (max-width: 640px) {
      li {
        grid-template-columns: 10px 48px minmax(0, 1fr) auto;
      }
      .what {
        white-space: normal;
      }
    }
    .when {
      font-size: var(--fs-xs);
      color: var(--fg-3);
    }
    .when.bad {
      color: var(--danger);
    }
  `,
})
export class UpcomingList {
  readonly items = input.required<readonly UpcomingItem[]>();
  readonly today = input.required<string>();
  /** Name each line's house, with a link to it. */
  readonly showHouse = input(true);
  /** How many lines to show. The rest are counted in a single "more" line. */
  readonly limit = input(5);
  /** What the hidden lines are, after their count. */
  readonly more = input('more in the next 30 days');

  readonly empty = input('Nothing in the next 30 days.');

  protected readonly shown = computed(() => this.items().slice(0, this.limit()));
  protected readonly hidden = computed(() => Math.max(0, this.items().length - this.limit()));

  protected readonly day = day;
  protected readonly when = when;
  protected readonly text = upcomingText;
  protected tabOf(u: UpcomingItem): string {
    return u.kind === 'maintenance' ? 'maintenance' : 'bookings';
  }
}
