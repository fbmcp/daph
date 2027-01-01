// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { Night } from '../data/models/houses';
import { monthGrid, Stay } from './month-grid';
import { nightText } from './record-facts';
import { day, exactMoney, label, money, monthTitle, shiftMonth } from './words';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * A month of a house: its bookings and tenancies over their nights, and what each night costs. It holds nothing
 * itself: the page's BLoC keeps the month. A click on a free day asks for a new stay from that day; a click on a stay
 * asks for its details.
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
          [style.grid-template-rows]="
            'var(--day-head, 26px) repeat(' + week.lanes + ', 24px) minmax(14px, 1fr)'
          "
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
              [attr.aria-label]="dayTip(d.iso)"
              [title]="dayTip(d.iso)"
              (click)="dayPicked.emit(d.iso)"
            >
              <span class="num">{{ dayOfMonth(d.iso) }}</span>
              @if (d.inMonth && nights().get(d.iso); as n) {
                @if (n.price !== null) {
                  <span class="price" [class.own]="n.own"
                    ><span class="code">{{ codeOf(n.price) }}</span
                    >{{ amountOf(n.price) }}</span
                  >
                }
              }
            </button>
          }
          @for (bar of week.bars; track bar.stay.id) {
            <button
              type="button"
              class="stay"
              [class.tentative]="bar.stay.look === 'tentative'"
              [class.cancelled]="bar.stay.look === 'cancelled'"
              [class.tenancy]="bar.stay.look === 'tenancy'"
              [class.doubled]="bar.stay.doubled"
              [class.cont-l]="!bar.starts"
              [class.cont-r]="!bar.ends"
              [style.grid-column]="bar.col + 1 + ' / span ' + bar.span"
              [style.grid-row]="bar.lane + 2"
              [title]="tip(bar.stay)"
              (click)="stayPicked.emit(bar.stay)"
            >
              {{ bar.stay.name }}
              @if (bar.starts && bar.span > 1) {
                <span class="meta">· {{ bar.stay.meta }}</span>
              }
            </button>
          }
        </div>
      }
    </div>
    <p class="faint legend">
      Click a free day to add a {{ adds() }} from it, or a stay to see its details. The day a stay
      ends is free for the next one.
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
      justify-content: space-between;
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
    .price {
      font-size: var(--fs-2xs);
      line-height: 18px;
      color: var(--fg-3);
      font-variant-numeric: tabular-nums;
      white-space: pre;
    }
    .price.own {
      color: var(--fg);
      font-weight: var(--fw-strong);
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
    .stay.tenancy {
      background: color-mix(in srgb, var(--accent) 16%, var(--surface));
      color: var(--fg);
    }
    .stay.doubled {
      background: var(--danger);
      border-color: var(--danger);
      color: var(--bg);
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
    /* A phone's day is too narrow for both on one line. */
    @media (max-width: 640px) {
      .week {
        --day-head: 42px;
      }
      .day {
        flex-direction: column;
        align-items: center;
        justify-content: flex-start;
        padding: 4px 0;
        overflow: hidden;
      }
      .code {
        display: none;
      }
      .weekdays span {
        padding: 6px 0;
        text-align: center;
      }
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
  readonly stays = input.required<readonly Stay[]>();
  /** What the nights cost; empty until they are read. */
  readonly prices = input<readonly Night[]>([]);
  /** What a click on a free day adds. */
  readonly adds = input<'booking' | 'tenant'>('booking');
  /** "2026-12". */
  readonly month = input.required<string>();
  /** The data clock's today, ISO date. */
  readonly today = input.required<string>();
  readonly currency = input('GBP');

  /** A free day was clicked: add a stay from it. */
  readonly dayPicked = output<string>();
  readonly stayPicked = output<Stay>();
  /** Null: back to the month of today. */
  readonly monthPicked = output<string | null>();

  protected readonly weekdays = WEEKDAYS;
  protected readonly weeks = computed(() => monthGrid(this.month(), this.stays()));
  protected readonly title = computed(() => monthTitle(this.month()));
  protected readonly nights = computed(() => new Map(this.prices().map((n) => [n.night, n])));

  protected shift(n: number): string {
    return shiftMonth(this.month(), n);
  }

  /** The letters before an amount ("AED " of "AED 750"), which a phone leaves out; empty for a sign such as "£". */
  protected codeOf(price: number): string {
    return /^[A-Z]+\s*/.exec(money(price, this.currency()))?.[0] ?? '';
  }

  protected amountOf(price: number): string {
    return money(price, this.currency()).slice(this.codeOf(price).length);
  }

  protected dayOfMonth(iso: string): number {
    return Number(iso.slice(8, 10));
  }

  protected dayLabel(iso: string): string {
    return day(iso, this.today());
  }

  protected dayTip(iso: string): string {
    const price = nightText(this.nights().get(iso), this.currency());
    return `Add a ${this.adds()} from ${this.dayLabel(iso)}${price ? ` · ${price}` : ''}`;
  }

  protected tip(s: Stay): string {
    const to = s.to ? this.dayLabel(s.to) : 'no end';
    const r = s.record;
    const rest =
      r.kind === 'booking'
        ? `${r.booking.nights} nights · ${label(r.booking.status)} · ${exactMoney(r.booking.netAmount, r.booking.currency ?? this.currency())}${s.doubled ? ' · double booked' : ''}`
        : `${exactMoney(r.tenancy.monthlyRent, this.currency())} a month`;
    return `${s.name} · ${this.dayLabel(s.from)} → ${to} · ${rest}`;
  }
}
