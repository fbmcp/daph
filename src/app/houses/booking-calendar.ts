// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { Booking } from '../data/models/houses';
import { day, exactMoney, label, monthGrid, monthTitle, shiftMonth } from './houses-model';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * A month of a house's bookings. It holds nothing itself: the page's BLoC keeps the month. A click on a free day asks
 * for a new booking from that day; a click on a booking asks to edit it.
 */
@Component({
  selector: 'app-booking-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="bar-head">
      <div class="nav">
        <button
          type="button"
          class="btn ghost small"
          aria-label="Previous month"
          (click)="monthPicked.emit(shift(-1))"
        >
          ←
        </button>
        <h3>{{ title() }}</h3>
        <button
          type="button"
          class="btn ghost small"
          aria-label="Next month"
          (click)="monthPicked.emit(shift(1))"
        >
          →
        </button>
      </div>
      @if (month() !== today().slice(0, 7)) {
        <button type="button" class="btn ghost small" (click)="monthPicked.emit(null)">
          This month
        </button>
      }
    </div>

    <div class="cal" role="grid" [attr.aria-label]="'Bookings in ' + title()">
      <div class="weekdays" role="row">
        @for (w of weekdays; track w) {
          <span role="columnheader" class="faint">{{ w }}</span>
        }
      </div>
      @for (week of weeks(); track week.days[0].iso) {
        <div
          class="week"
          role="row"
          [style.grid-template-rows]="'26px repeat(' + week.lanes + ', 24px) minmax(14px, 1fr)'"
        >
          @for (d of week.days; track d.iso; let i = $index) {
            <button
              type="button"
              class="day"
              role="gridcell"
              [class.out]="!d.inMonth"
              [class.today]="d.iso === today()"
              [style.grid-column]="i + 1"
              [attr.data-day]="d.iso"
              [attr.aria-label]="'Add a booking from ' + dayLabel(d.iso)"
              [title]="'Add a booking from ' + dayLabel(d.iso)"
              (click)="dayPicked.emit(d.iso)"
            >
              <span class="num">{{ dayOfMonth(d.iso) }}</span>
            </button>
          }
          @for (bar of week.bars; track bar.booking.id) {
            <button
              type="button"
              class="stay"
              [class.tentative]="bar.booking.status === 'tentative'"
              [class.cancelled]="bar.booking.status === 'cancelled'"
              [class.cont-l]="!bar.starts"
              [class.cont-r]="!bar.ends"
              [style.grid-column]="bar.col + 1 + ' / span ' + bar.span"
              [style.grid-row]="bar.lane + 2"
              [title]="tip(bar.booking)"
              (click)="bookingPicked.emit(bar.booking)"
            >
              {{ bar.booking.guestName }}
              @if (bar.starts && bar.span > 1) {
                <span class="meta"
                  >· {{ bar.booking.nights }}n · {{ label(bar.booking.channel) }}</span
                >
              }
            </button>
          }
        </div>
      }
    </div>
    <p class="faint legend">
      Click a free day to add a booking from it, or a booking to edit or delete it. The check-out
      day stays free for the next guest.
    </p>
  `,
  styles: `
    .bar-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
      margin-bottom: var(--sp-3);
    }
    .nav {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    h3 {
      margin: 0;
      min-width: 11em;
      text-align: center;
      font-size: var(--fs-lg);
    }
    .cal {
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      overflow: hidden;
    }
    .weekdays,
    .week {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
    }
    .weekdays span {
      padding: 6px 8px;
      font-size: var(--fs-xs);
      border-bottom: 1px solid var(--line);
    }
    .week {
      min-height: 92px;
      row-gap: 3px;
      border-bottom: 1px solid var(--line);
    }
    .week:last-child {
      border-bottom: 0;
    }
    .day {
      grid-row: 1 / -1;
      border: 0;
      border-right: 1px solid var(--line);
      background: transparent;
      color: var(--fg);
      text-align: left;
      align-self: stretch;
      padding: 4px 8px;
      display: flex;
      align-items: flex-start;
      cursor: copy;
      font: inherit;
    }
    .day:nth-of-type(7) {
      border-right: 0;
    }
    .day:hover {
      background: color-mix(in srgb, var(--fg) 4%, transparent);
    }
    .day.out {
      color: var(--fg-3);
      background: color-mix(in srgb, var(--fg) 2%, transparent);
    }
    .num {
      font-size: var(--fs-xs);
      font-variant-numeric: tabular-nums;
      line-height: 18px;
      min-width: 18px;
      text-align: center;
    }
    .day.today .num {
      border-radius: var(--r-pill);
      background: var(--accent);
      color: var(--accent-fg);
    }
    .stay {
      z-index: 1;
      margin: 0 3px;
      min-width: 0;
      padding: 0 8px;
      border: 1px solid var(--accent);
      border-radius: var(--r-sm);
      background: var(--accent);
      color: var(--accent-fg);
      font: inherit;
      font-size: var(--fs-xs);
      text-align: left;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      cursor: pointer;
    }
    .stay .meta {
      opacity: 0.75;
    }
    .stay.tentative {
      background: var(--surface);
      color: var(--fg);
      border-style: dashed;
    }
    .stay.cancelled {
      background: transparent;
      color: var(--fg-3);
      border-color: var(--line-strong);
      text-decoration: line-through;
    }
    .stay.cont-l {
      margin-left: 0;
      border-top-left-radius: 0;
      border-bottom-left-radius: 0;
    }
    .stay.cont-r {
      margin-right: 0;
      border-top-right-radius: 0;
      border-bottom-right-radius: 0;
    }
    .stay:focus-visible,
    .day:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    .legend {
      margin: var(--sp-2) 0 0;
      font-size: var(--fs-xs);
    }
  `,
})
export class BookingCalendar {
  readonly bookings = input.required<readonly Booking[]>();
  /** "2026-12". */
  readonly month = input.required<string>();
  /** The data clock's today, ISO date. */
  readonly today = input.required<string>();
  readonly currency = input('GBP');

  /** A free day was clicked: add a booking from it. */
  readonly dayPicked = output<string>();
  readonly bookingPicked = output<Booking>();
  /** Null: back to the month of today. */
  readonly monthPicked = output<string | null>();

  protected readonly weekdays = WEEKDAYS;
  protected readonly weeks = computed(() => monthGrid(this.month(), this.bookings()));
  protected readonly title = computed(() => monthTitle(this.month()));
  protected readonly label = label;

  protected shift(n: number): string {
    return shiftMonth(this.month(), n);
  }

  protected dayOfMonth(iso: string): number {
    return Number(iso.slice(8, 10));
  }

  protected dayLabel(iso: string): string {
    return day(iso, this.today());
  }

  protected tip(b: Booking): string {
    return `${b.guestName} · ${this.dayLabel(b.checkIn)} → ${this.dayLabel(b.checkOut)} · ${b.nights} nights · ${label(b.status)} · ${exactMoney(b.netAmount, this.currency())}`;
  }
}
