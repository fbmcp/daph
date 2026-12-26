// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { CalendarHouse, CalendarStay } from '../data/models/houses';
import { CalendarSpan, HousesCalendarBloc } from './houses-calendar.bloc';
import { addDays, day, EDITOR_TITLES, FIELDS, monthLabel, weekday } from './houses-model';
import { RecordForm } from './record-form';
import { calendarHead, clashesWith, dayRow, platformForm, StayRecord, stayVia } from './stay';
import { StayDetails } from './stay-details';
import { firstHouse, houseField } from './tasks';

const SPAN_NAMES: { id: CalendarSpan; label: string }[] = [
  { id: 'weeks', label: '2 weeks' },
  { id: 'month', label: 'Month' },
];
const DELETE_WHAT = {
  booking: 'this booking',
  tenancy: 'this tenancy (the rent already paid stays in Money)',
};

/**
 * All houses in one calendar: a row per house, a column per day. A click on a stay opens its details here; a click on a
 * free day adds one from it.
 */
@Component({
  selector: 'app-houses-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HousesCalendarBloc],
  imports: [RouterLink, RecordForm, StayDetails],
  template: `
    <div class="dash">
      <header class="head">
        <h1>Calendar</h1>
        @if (bloc.shown()?.houses?.length && bloc.today(); as today) {
          <div class="acts">
            <button type="button" class="btn small" (click)="add('tenancy', onlyHouse(), today)">
              + Add a tenant
            </button>
            <button
              type="button"
              class="btn small primary"
              (click)="add('booking', onlyHouse(), today)"
            >
              + Add a booking
            </button>
          </div>
        }
      </header>

      <div class="bar-head">
        <h2 aria-live="polite">{{ title() }}</h2>
        <div class="acts">
          <button
            type="button"
            class="btn ghost small"
            aria-label="Earlier"
            [disabled]="!bloc.start()"
            (click)="bloc.add({ type: 'moved', by: -1 })"
          >
            ←
          </button>
          <button
            type="button"
            class="btn ghost small"
            [disabled]="!bloc.start()"
            (click)="goToday()"
          >
            Today
          </button>
          <button
            type="button"
            class="btn ghost small"
            aria-label="Later"
            [disabled]="!bloc.start()"
            (click)="bloc.add({ type: 'moved', by: 1 })"
          >
            →
          </button>
          <div class="seg" role="group" aria-label="Days to show">
            @for (s of spans; track s.id) {
              <button
                type="button"
                [class.on]="bloc.state().span === s.id"
                [attr.aria-pressed]="bloc.state().span === s.id"
                (click)="bloc.add({ type: 'spanPicked', span: s.id })"
              >
                {{ s.label }}
              </button>
            }
          </div>
        </div>
      </div>

      @if (bloc.state().message; as m) {
        <p class="note" [class.ok]="m.ok" [class.bad]="!m.ok" role="status">{{ m.text }}</p>
      }

      @if (bloc.houses.error()) {
        <div class="error-box">
          The calendar could not be loaded.
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'refreshPressed' })"
          >
            Try again
          </button>
        </div>
      } @else if (bloc.shown(); as shown) {
        @if (rows().length) {
          <div #scroller class="scroll panel" [class.old]="waiting()" [attr.aria-busy]="waiting()">
            <div class="cal" [class.wide]="shown.days > 14" [style.--days]="shown.days">
              <div class="row">
                <span class="name faint"
                  >{{ rows().length }} {{ rows().length === 1 ? 'house' : 'houses' }}</span
                >
                <div class="track dates">
                  @for (d of days(); track d.iso) {
                    <span
                      class="date"
                      [class.weekend]="d.weekend"
                      [class.today]="d.iso === bloc.today()"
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
                    [queryParams]="{ tab: 'bookings' }"
                    [title]="h.house.name"
                    ><span>{{ h.house.name }}</span></a
                  >
                  <div class="track" [style.height.px]="h.lanes * 34 + 14">
                    @for (d of days(); track d.iso; let i = $index) {
                      @if (h.taken[i]) {
                        <span
                          class="cell"
                          [class.weekend]="d.weekend"
                          [class.today]="d.iso === bloc.today()"
                        ></span>
                      } @else {
                        <!-- Not a tab stop, or a page would have hundreds: the Add buttons do the same. -->
                        <button
                          type="button"
                          class="cell free"
                          tabindex="-1"
                          [class.weekend]="d.weekend"
                          [class.today]="d.iso === bloc.today()"
                          [attr.data-day]="d.iso"
                          [title]="addText(h.house, d.iso)"
                          [attr.aria-label]="addText(h.house, d.iso)"
                          (click)="add(kindOf(h.house), h.house.id, d.iso)"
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
                        [style.left.%]="(b.left / shown.days) * 100"
                        [style.width]="'calc(' + (b.width / shown.days) * 100 + '% - 2px)'"
                        [style.top.px]="b.lane * 34 + 10"
                        [title]="tip(b.stay)"
                        (click)="
                          bloc.add({ type: 'stayPicked', houseId: h.house.id, stay: b.stay })
                        "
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
        } @else {
          <section class="surface">
            <p class="muted">There are no active houses yet.</p>
          </section>
        }
      } @else {
        <div class="skeleton" style="height: 280px"></div>
      }
    </div>

    @if (bloc.state().editor; as ed) {
      <app-record-form
        [title]="platform()?.title ?? titles[ed.kind][ed.id ? 1 : 0]"
        [fields]="platform()?.fields ?? fields()"
        [facts]="platform()?.facts ?? (ed.id ? [{ label: 'House', value: houseName() }] : [])"
        [elsewhere]="platform()?.elsewhere ?? null"
        [draft]="ed.draft"
        [problem]="ed.problem"
        [saving]="ed.saving"
        [deletable]="!!ed.id && !platform()"
        (changed)="bloc.add({ type: 'fieldChanged', key: $event.key, value: $event.value })"
        (save)="bloc.add({ type: 'savePressed' })"
        (cancel)="bloc.add({ type: 'editorClosed' })"
        (remove)="record() && remove(record()!)"
      />
    } @else if (open(); as o) {
      <app-stay-details
        [head]="o.head"
        [house]="o.house"
        [record]="record()"
        [reading]="reading()"
        [contact]="contact()"
        [clashes]="o.clashes"
        [currency]="currency()"
        [today]="bloc.today()!"
        [problem]="bloc.state().message?.ok === false ? bloc.state().message!.text : null"
        (closed)="closeDetails()"
        (retry)="bloc.add({ type: 'detailsRetried' })"
        (edit)="bloc.add({ type: 'editPressed', houseId: o.house.id, record: $event })"
        (remove)="remove($event)"
        (rentPaid)="
          bloc.add({ type: 'rentPaidPressed', tenancy: $event.tenancy, rent: $event.rent })
        "
      />
    }
  `,
  styles: `
    .head,
    .bar-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
    }
    .acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }
    h2 {
      margin: 0;
      font-size: var(--fs-xl);
    }
    .note {
      margin: 0;
    }
    .note.ok {
      color: var(--ok);
    }
    .bad {
      color: var(--danger);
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
export class HousesCalendar {
  protected readonly bloc = inject(HousesCalendarBloc);

  protected readonly spans = SPAN_NAMES;
  protected readonly titles = EDITOR_TITLES;
  protected readonly via = (s: CalendarStay): string => stayVia(s) || 'Tenant';

  /** "23 Dec 2026 – 5 Jan 2027", of the days that were asked for. */
  protected readonly title = computed(() => {
    const start = this.bloc.start();
    if (!start) return '';
    return `${this.dayText(start)} – ${this.dayText(addDays(start, this.bloc.days() - 1))}`;
  });
  /** Other days than the drawn ones are being read. */
  protected readonly waiting = computed(() => {
    const shown = this.bloc.shown();
    return !!shown && (shown.start !== this.bloc.start() || shown.days !== this.bloc.days());
  });
  protected readonly days = computed(() => {
    const shown = this.bloc.shown();
    if (!shown) return [];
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
    const shown = this.bloc.shown();
    return (shown?.houses ?? []).map((house) => ({
      house,
      ...dayRow(house.stays, shown!.start, shown!.days),
    }));
  });

  /** The picked stay, with what the calendar knows of it. */
  protected readonly open = computed(() => {
    const picked = this.bloc.state().stay;
    if (!picked) return null;
    const { stay, houseId } = picked;
    const house = this.bloc.shown()?.houses.find((h) => h.id === houseId);
    return {
      head: calendarHead(stay),
      house: { id: houseId, name: house?.name ?? '' },
      clashes: stay.doubleBooked ? clashesWith(stay, house?.stays ?? []) : [],
    };
  });
  protected readonly record = computed(() =>
    this.bloc.details.hasValue() ? (this.bloc.details.value() ?? null) : null,
  );
  protected readonly reading = computed(() => {
    if (this.bloc.details.error()) return 'failed';
    return this.bloc.details.isLoading() ? 'loading' : 'gone';
  });
  protected readonly contact = computed(() =>
    this.bloc.contact.hasValue() ? this.bloc.contact.value() : null,
  );
  /** The house of the open form or details. */
  private readonly houseId = computed(() => {
    const { editor, stay } = this.bloc.state();
    return editor ? String(editor.draft['house']) : (stay?.houseId ?? '');
  });
  protected readonly currency = computed(
    () => this.bloc.figures().find((h) => h.id === this.houseId())?.currency ?? 'EUR',
  );
  protected readonly houseName = computed(
    () => this.bloc.shown()?.houses.find((h) => h.id === this.houseId())?.name ?? '',
  );
  /** The form of a platform's booking: only its notes change here. */
  protected readonly platform = computed(() => {
    const r = this.record();
    return this.bloc.state().editor?.id && r?.kind === 'booking' && r.booking.source
      ? platformForm(r.booking, this.contact(), this.currency(), this.bloc.today()!)
      : null;
  });
  protected readonly fields = computed(() => {
    const ed = this.bloc.state().editor;
    if (!ed) return [];
    return ed.id ? FIELDS[ed.kind] : [houseField(this.choices()), ...FIELDS[ed.kind]];
  });
  private readonly choices = computed(() => this.bloc.shown()?.houses ?? []);
  /** The house a new record starts with: the only one, or none picked yet. */
  protected readonly onlyHouse = computed(() => firstHouse(this.choices()));

  private readonly scroller = viewChild<ElementRef<HTMLElement>>('scroller');
  private readonly firstDay = computed(() => this.bloc.shown()?.start);
  /** Other days start at their first one, not where the old ones were scrolled to. */
  private readonly backToStart = effect(() => {
    if (this.firstDay()) this.scrollToStart();
  });

  private scrollToStart(): void {
    const el = this.scroller()?.nativeElement;
    if (el) el.scrollLeft = 0;
  }

  /** Today's days may be the drawn ones already, but scrolled away. */
  protected goToday(): void {
    this.bloc.add({ type: 'todayPressed' });
    this.scrollToStart();
  }

  protected dayText(iso: string): string {
    return day(iso, this.bloc.today() ?? iso);
  }

  /** What a free day of the house adds. */
  protected kindOf(h: CalendarHouse): 'booking' | 'tenancy' {
    return h.rentalMode === 'long-let' ? 'tenancy' : 'booking';
  }

  protected addText(h: CalendarHouse, iso: string): string {
    const what = this.kindOf(h) === 'tenancy' ? 'tenant' : 'booking';
    return `Add a ${what} to ${h.name} from ${this.dayText(iso)}`;
  }

  protected add(kind: 'booking' | 'tenancy', houseId: string, on: string): void {
    this.bloc.add({ type: 'addPressed', kind, houseId, on });
  }

  protected closeDetails(): void {
    // A stay that is gone is still drawn.
    if (this.reading() === 'gone' && !this.record()) this.bloc.add({ type: 'refreshPressed' });
    this.bloc.add({ type: 'stayClosed' });
  }

  protected remove(record: StayRecord): void {
    if (confirm(`Delete ${DELETE_WHAT[record.kind]}? This cannot be undone.`))
      this.bloc.add({ type: 'deletePressed', houseId: this.houseId(), record });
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
