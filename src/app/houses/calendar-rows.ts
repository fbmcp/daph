// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CalendarHouse, CalendarStay } from '../data/models/houses';
import type { CalendarDays } from './houses-calendar.bloc';
import { dayRow, stayVia } from './stay';
import { addDays, day, monthLabel, weekday } from './words';

/** A row per house and a column per day, with the stays laid over them. */
@Component({
  selector: 'app-calendar-rows',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div #scroller class="scroll panel" [class.old]="waiting()" [attr.aria-busy]="waiting()">
      <div class="cal" [class.wide]="shown().days > 14" [style.--days]="shown().days">
        <div class="row">
          <span class="name faint"
            >{{ rows().length }} {{ rows().length === 1 ? 'house' : 'houses' }}</span
          >
          <div class="track dates">
            @for (d of days(); track d.iso) {
              <span
                class="date"
                [class.weekend]="d.weekend"
                [class.today]="d.iso === today()"
                [title]="dayText(d.iso)"
              >
                <small>{{ d.month }}</small>
                <small>{{ d.weekday }}</small>
                <i>{{ d.number }}</i>
              </span>
            }
          </div>
        </div>
        @for (h of rows(); track h.house.id) {
          <div class="row">
            <a
              class="name"
              [routerLink]="['/houses', h.house.id]"
              [queryParams]="{ tab: 'calendar' }"
              [title]="h.house.name"
              ><span>{{ h.house.name }}</span></a
            >
            <div class="track" [style.height.px]="h.lanes * 34 + 14">
              @for (d of days(); track d.iso; let i = $index) {
                @if (h.taken[i]) {
                  <span
                    class="cell"
                    [class.weekend]="d.weekend"
                    [class.today]="d.iso === today()"
                  ></span>
                } @else {
                  <!-- Not a tab stop, or a page would have hundreds: the Add buttons do the same. -->
                  <button
                    type="button"
                    class="cell free"
                    tabindex="-1"
                    [class.weekend]="d.weekend"
                    [class.today]="d.iso === today()"
                    [attr.data-day]="d.iso"
                    [title]="addText(h.house, d.iso)"
                    [attr.aria-label]="addText(h.house, d.iso)"
                    (click)="
                      dayPicked.emit({ kind: kindOf(h.house), houseId: h.house.id, on: d.iso })
                    "
                  ></button>
                }
              }
              @for (b of h.bars; track b.stay.id) {
                <button
                  type="button"
                  class="stay"
                  [class.tentative]="b.stay.tentative"
                  [class.tenancy]="b.stay.kind === 'tenancy'"
                  [class.doubled]="b.stay.doubleBooked"
                  [class.cont-l]="b.before"
                  [class.cont-r]="b.after"
                  [style.left.%]="(b.left / shown().days) * 100"
                  [style.width]="'calc(' + (b.width / shown().days) * 100 + '% - 2px)'"
                  [style.top.px]="b.lane * 34 + 10"
                  [title]="tip(b.stay)"
                  (click)="stayPicked.emit({ houseId: h.house.id, stay: b.stay })"
                >
                  <span
                    >{{ b.stay.name }} <span class="via">· {{ via(b.stay) }}</span></span
                  >
                </button>
              }
            </div>
          </div>
        }
      </div>
    </div>
    <ul class="legend faint">
      <li><i class="stay"></i>Booking</li>
      <li><i class="stay tentative"></i>Tentative</li>
      <li><i class="stay tenancy"></i>Tenant</li>
      <li><i class="stay doubled"></i>Double booked</li>
      <li>Click a booking to see it, or a free day to add one.</li>
    </ul>
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    .scroll {
      overflow-x: auto;
      padding: 0;
      transition: opacity 0.15s;
    }
    .scroll.old {
      opacity: 0.5;
    }
    .cal {
      --name: 180px;
      --day: 52px;
      min-width: calc(var(--name) + var(--days) * var(--day));
    }
    .cal.wide {
      --day: 40px;
    }
    .row {
      display: grid;
      grid-template-columns: var(--name) minmax(0, 1fr);
      border-bottom: 1px solid var(--line);
    }
    .row:last-child {
      border-bottom: 0;
    }
    .name {
      position: sticky;
      left: 0;
      z-index: 3;
      display: flex;
      align-items: center;
      min-width: 0;
      padding: 8px 12px;
      background: var(--surface);
      border-right: 1px solid var(--line);
      font-size: var(--fs-sm);
      text-decoration: none;
      color: var(--fg);
    }
    .name.faint {
      color: var(--fg-3);
      font-size: var(--fs-xs);
    }
    .name span {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
      overflow-wrap: anywhere;
    }
    a.name:hover {
      text-decoration: underline;
    }
    .track {
      position: relative;
      display: grid;
      grid-template-columns: repeat(var(--days), minmax(0, 1fr));
    }
    .date {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 6px 0;
      font-variant-numeric: tabular-nums;
      color: var(--fg-2);
    }
    .date small {
      min-height: 15px;
      line-height: 15px;
      font-size: var(--fs-2xs);
      color: var(--fg-3);
    }
    .date small:first-child {
      font-weight: var(--fw-strong);
      color: var(--fg);
    }
    .date i {
      min-width: 24px;
      line-height: 24px;
      text-align: center;
      font-style: normal;
      font-size: var(--fs-sm);
    }
    .date.today i {
      border-radius: var(--r-pill);
      background: var(--accent);
      color: var(--accent-fg);
    }
    .cell {
      padding: 0;
      border: 0;
      border-right: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
      background: transparent;
    }
    .weekend {
      background: color-mix(in srgb, var(--fg) 3%, transparent);
    }
    .cell.today {
      background: color-mix(in srgb, var(--accent) 7%, transparent);
    }
    .cell.free {
      cursor: copy;
    }
    .cell.free:hover {
      background: color-mix(in srgb, var(--fg) 9%, transparent);
    }
    .stay {
      position: absolute;
      z-index: 1;
      height: 28px;
      box-sizing: border-box;
      padding: 0 8px;
      border: 1px solid var(--accent);
      border-radius: var(--r-sm);
      background: var(--accent);
      color: var(--accent-fg);
      font: inherit;
      font-size: var(--fs-xs);
      text-align: left;
      cursor: pointer;
      /* Not "hidden": the name inside sticks beside the house names while scrolling. */
      overflow: clip;
    }
    .stay > span {
      position: sticky;
      left: calc(var(--name) + 8px);
      display: inline-block;
      max-width: 100%;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      vertical-align: middle;
    }
    .stay .via {
      opacity: 0.75;
    }
    .stay:hover {
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 30%, transparent);
    }
    .stay.tentative {
      background: var(--surface);
      color: var(--fg);
      border-style: dashed;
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
      border-top-left-radius: 0;
      border-bottom-left-radius: 0;
    }
    .stay.cont-r {
      border-top-right-radius: 0;
      border-bottom-right-radius: 0;
    }
    .stay:focus-visible,
    a.name:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    a.name:focus-visible {
      outline-offset: -2px;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2) var(--sp-4);
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-xs);
    }
    .legend li {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .legend .stay {
      position: static;
      width: 18px;
      height: 12px;
      padding: 0;
      border-radius: 4px;
      cursor: default;
    }
    @media (max-width: 720px) {
      .cal {
        --name: 104px;
        --day: 44px;
      }
      .name {
        padding: 6px 8px;
        font-size: var(--fs-xs);
      }
    }
  `,
})
export class CalendarRows {
  readonly shown = input.required<CalendarDays>();
  /** The data clock's today, ISO date; null until it is read. */
  readonly today = input.required<string | null>();
  /** Other days than these are being read. */
  readonly waiting = input(false);

  /** A free day was clicked: add what the house is let as, from it. */
  readonly dayPicked = output<{ kind: 'booking' | 'tenancy'; houseId: string; on: string }>();
  readonly stayPicked = output<{ houseId: string; stay: CalendarStay }>();

  protected readonly via = (s: CalendarStay): string => stayVia(s) || 'Tenant';
  protected readonly days = computed(() => {
    const shown = this.shown();
    return Array.from({ length: shown.days }, (_, i) => {
      const iso = addDays(shown.start, i);
      return {
        iso,
        number: Number(iso.slice(8)),
        weekday: weekday(iso),
        weekend: [0, 6].includes(new Date(iso + 'T00:00:00Z').getUTCDay()),
        month: i === 0 || iso.endsWith('-01') ? monthLabel(iso.slice(0, 7)) : '',
      };
    });
  });
  protected readonly rows = computed(() => {
    const { houses, start, days } = this.shown();
    return houses.map((house) => ({ house, ...dayRow(house.stays, start, days) }));
  });

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly firstDay = computed(() => this.shown().start);
  /** Other days start at their first one, not where the old ones were scrolled to. */
  private readonly backToStart = effect(() => {
    if (this.firstDay()) this.scrollToStart();
  });

  scrollToStart(): void {
    const el = this.scroller()?.nativeElement;
    if (el) el.scrollLeft = 0;
  }

  protected dayText(iso: string): string {
    return day(iso, this.today() ?? iso);
  }

  /** What a free day of the house adds. */
  protected kindOf(h: CalendarHouse): 'booking' | 'tenancy' {
    return h.rentalMode === 'long-let' ? 'tenancy' : 'booking';
  }

  protected addText(h: CalendarHouse, iso: string): string {
    const what = this.kindOf(h) === 'tenancy' ? 'tenant' : 'booking';
    return `Add a ${what} to ${h.name} from ${this.dayText(iso)}`;
  }

  protected tip(s: CalendarStay): string {
    return [
      s.name,
      `${this.dayText(s.from)} → ${s.to ? this.dayText(s.to) : 'no end'}`,
      this.via(s),
      s.doubleBooked ? 'double booked' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
}
