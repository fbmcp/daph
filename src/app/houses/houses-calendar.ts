// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { CalendarSpan, HousesCalendarBloc } from './houses-calendar.bloc';
import { EDITOR_TITLES, FIELDS } from './fields';
import { addDays, day } from './words';
import { RecordForm } from './record-form';
import { calendarHead, clashesWith, platformForm, StayRecord } from './stay';
import { StayDetails } from './stay-details';
import { firstHouse, houseField } from './tasks';
import { CalendarRows } from './calendar-rows';

const SPAN_NAMES: { id: CalendarSpan; label: string }[] = [
  { id: 'weeks', label: '2 weeks' },
  { id: 'month', label: 'Month' },
];
const DELETE_WHAT = {
  booking: 'this booking',
  tenancy: 'this tenancy (the rent already paid stays in Financials)',
};

/**
 * All houses in one calendar: a row per house, a column per day. A click on a stay opens its details here; a click on a
 * free day adds one from it.
 */
@Component({
  selector: 'app-houses-calendar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HousesCalendarBloc],
  imports: [CalendarRows, RecordForm, StayDetails],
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
        @if (shown.houses.length) {
          <app-calendar-rows
            [shown]="shown"
            [today]="bloc.today()"
            [waiting]="waiting()"
            (dayPicked)="add($event.kind, $event.houseId, $event.on)"
            (stayPicked)="
              bloc.add({ type: 'stayPicked', houseId: $event.houseId, stay: $event.stay })
            "
          />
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
        [contactFailed]="!!bloc.contact.error()"
        (samePerson)="bloc.add({ type: 'samePersonPressed', stayId: $event })"
        (otherPerson)="bloc.add({ type: 'otherPersonPressed' })"
        (personDeleted)="bloc.add({ type: 'personDeleted' })"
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
  `,
})
export class HousesCalendar {
  protected readonly bloc = inject(HousesCalendarBloc);

  protected readonly spans = SPAN_NAMES;
  protected readonly titles = EDITOR_TITLES;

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

  private readonly calendar = viewChild(CalendarRows);

  /** Today's days may be the drawn ones already, but scrolled away. */
  protected goToday(): void {
    this.bloc.add({ type: 'todayPressed' });
    this.calendar()?.scrollToStart();
  }

  protected dayText(iso: string): string {
    return day(iso, this.bloc.today() ?? iso);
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
}
