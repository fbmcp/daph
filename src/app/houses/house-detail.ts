// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  OnChanges,
  untracked,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PORTAL_CONFIG, sharedHouses } from '../core/config';
import type { House } from '../data/models/houses';
import { KpiRibbon } from '../ui/widgets/kpi-ribbon';
import { HouseDetailBloc, HouseRecord } from './house-detail.bloc';
import { HousePlatforms } from './house-platforms';
import { HousePlatformsBloc } from './house-platforms.bloc';
import { EDITOR_TITLES, EditorKind, FIELDS } from './fields';
import { staysOf } from './month-grid';
import { summaryKpis } from './summary';
import { houseLocation, houseSize, label } from './words';
import { BookingCalendar } from './booking-calendar';
import { GoodToKnow } from './good-to-know';
import { MoneyChart } from './money-chart';
import { showsPlatforms } from './platforms-model';
import { RecordForm } from './record-form';
import { clashesWith, platformForm, stayHead, StayRecord } from './stay';
import { Reviews } from './reviews';
import { StayDetails } from './stay-details';
import { UpcomingList } from './upcoming-list';
import { HouseReturn } from './house-return';
import { HouseAgainstMarket } from './house-against-market';
import { HouseStayLists } from './house-stay-lists';
import { HouseMaintenance } from './house-maintenance';
import { HouseLedger } from './house-ledger';
import { HouseCodes } from './house-codes';

export type HouseTab =
  'overview' | 'calendar' | 'bookings' | 'platforms' | 'reviews' | 'maintenance' | 'financials';
const TABS: { id: HouseTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'platforms', label: 'Platforms' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'financials', label: 'Financials' },
];

const DELETE_WHAT: Record<EditorKind, string> = {
  house: 'this house',
  booking: 'this booking',
  tenancy: 'this tenancy (the rent already paid stays in Financials)',
  prices: 'these prices',
  task: 'this task',
  entry: 'this entry',
  fact: 'this entry',
};

/** One of the user's houses. The tab is in the URL (`?tab=`), so a link opens the same view. */
@Component({
  selector: 'app-house-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HouseDetailBloc, HousePlatformsBloc],
  imports: [
    NgTemplateOutlet,
    RouterLink,
    KpiRibbon,
    MoneyChart,
    UpcomingList,
    RecordForm,
    BookingCalendar,
    StayDetails,
    HouseReturn,
    HouseAgainstMarket,
    HouseStayLists,
    HouseMaintenance,
    HouseLedger,
    HousePlatforms,
    Reviews,
    GoodToKnow,
    HouseCodes,
  ],
  template: `
    <div class="dash">
      <a class="back muted" [routerLink]="['/houses']">← All houses</a>

      @if (bloc.house.error()) {
        <div class="error-box">
          This house could not be loaded. It may have been deleted, or it is not yours.
        </div>
      } @else if (bloc.house.hasValue() ? bloc.house.value() : null; as h) {
        <header class="head">
          <div>
            <span class="eyebrow">
              {{ label(h.rentalMode) }} · {{ label(h.type) }} · {{ label(h.tenure) }}
              @if (size(h); as sz) {
                · {{ sz }}
              }
              @if (h.archived) {
                · archived
              }
              @if (h.ownership) {
                · owned together
              }
            </span>
            <h1>{{ h.name }}</h1>
            <p class="muted addr">{{ location(h) }}</p>
          </div>
          <div class="actions">
            <button type="button" class="btn small" (click)="edit('house', h)">Edit</button>
            <button
              type="button"
              class="btn ghost small"
              (click)="bloc.add({ type: 'archiveToggled' })"
            >
              {{ h.archived ? 'Restore' : 'Archive' }}
            </button>
            @if (h.manages) {
              <button type="button" class="btn ghost small danger" (click)="deleteHouse(h)">
                Delete
              </button>
            }
          </div>
        </header>

        @if (bloc.state().message; as m) {
          <div
            class="note"
            [class.error-box]="m.kind === 'error'"
            [class.ok]="m.kind === 'ok'"
            role="status"
          >
            {{ m.text }}
          </div>
        }

        @if (summary(); as s) {
          <app-kpi-ribbon [items]="kpis()" />
        } @else {
          <div class="skeleton" style="height: 96px"></div>
        }

        <nav class="seg tabs" aria-label="House sections">
          @for (t of tabs(); track t.id) {
            <a
              [routerLink]="[]"
              [queryParams]="{ tab: t.id === 'overview' ? null : t.id }"
              [class.on]="t.id === activeTab()"
            >
              {{ t.label }}
              @if (t.id === 'platforms' && waitingGuests(); as n) {
                <span class="bad">· {{ n }}</span>
              }
            </a>
          }
        </nav>

        @switch (activeTab()) {
          @case ('overview') {
            <div class="two">
              <section class="block">
                <div class="block-head">
                  <div>
                    <span class="eyebrow">Financials</span>
                    <h2>The last 12 months</h2>
                  </div>
                </div>
                <div class="surface">
                  @if (summary(); as s) {
                    <app-money-chart [months]="s.months" [currency]="currency()" />
                  }
                </div>
              </section>
              <section class="block">
                <div class="block-head">
                  <div>
                    <span class="eyebrow">Coming up</span>
                    <h2>Next 30 days</h2>
                  </div>
                </div>
                <div class="surface">
                  @if (summary(); as s) {
                    <app-upcoming-list [items]="s.upcoming" [today]="s.asOf" [showHouse]="false" />
                  }
                </div>
              </section>
            </div>

            <app-good-to-know
              [facts]="bloc.facts.hasValue() ? bloc.facts.value() : null"
              [failed]="!!bloc.facts.error()"
              [all]="bloc.state().allFacts"
              (added)="edit('fact', null)"
              (edited)="edit('fact', $event)"
              (toggled)="bloc.add({ type: 'factsToggled' })"
              (retried)="bloc.add({ type: 'factsRetried' })"
            />

            @if (shared) {
              <app-house-codes [houseId]="h.id" />
            }

            @if (summary()?.roi; as r) {
              <app-house-return [roi]="r" [currency]="currency()" />
            }

            @if (bloc.places().length) {
              <app-house-against-market [house]="h" (editHouse)="edit('house', h)" />
            }

            @if (h.notes) {
              <section class="surface notes">
                <span class="eyebrow">Notes</span>
                <p>{{ h.notes }}</p>
              </section>
            }
          }

          @case ('calendar') {
            <section class="block">
              <div class="block-head">
                <h2>Calendar</h2>
                <div class="actions">
                  <button type="button" class="btn small" (click)="edit('prices', null)">
                    Set prices
                  </button>
                  <ng-container [ngTemplateOutlet]="addStay" />
                </div>
              </div>
              @if (staysFailed()) {
                <ng-container [ngTemplateOutlet]="failed" />
              } @else if (!staysRead() || !bloc.monthKnown()) {
                <div class="skeleton" style="height: 480px"></div>
              } @else {
                <div class="surface">
                  <app-booking-calendar
                    [stays]="stays()"
                    [prices]="prices()"
                    [adds]="adds()"
                    [month]="bloc.calendarMonth()"
                    [today]="asOf()"
                    [currency]="currency()"
                    (dayPicked)="edit(adds() === 'tenant' ? 'tenancy' : 'booking', null, $event)"
                    (stayPicked)="bloc.add({ type: 'stayPicked', id: $event.id })"
                    (monthPicked)="bloc.add({ type: 'monthPicked', month: $event })"
                  />
                </div>
              }
            </section>
          }

          @case ('bookings') {
            <section class="block">
              <div class="block-head">
                <h2>Bookings and tenants</h2>
                <div class="actions">
                  <ng-container [ngTemplateOutlet]="addStay" />
                </div>
              </div>
              @if (staysFailed()) {
                <ng-container [ngTemplateOutlet]="failed" />
              }
              <app-house-stay-lists
                [tenancies]="tenancies()"
                [currency]="currency()"
                [today]="asOf()"
                (edited)="editStay($event)"
                (removed)="removeStay($event)"
              />
            </section>
          }

          @case ('platforms') {
            <app-house-platforms [today]="asOf()" (editHouse)="edit('house', h)" />
          }

          @case ('reviews') {
            <app-reviews [houseId]="h.id" [topic]="topic()" [good]="good()" [show]="show()" />
          }

          @case ('maintenance') {
            <app-house-maintenance
              [currency]="currency()"
              [today]="asOf()"
              (edited)="edit('task', $event)"
              (removed)="remove('task', $event, deleteWhat.task)"
            />
          }

          @case ('financials') {
            <app-house-ledger
              [currency]="currency()"
              [today]="asOf()"
              (edited)="edit('entry', $event)"
              (removed)="remove('entry', $event, deleteWhat.entry)"
            />
          }
        }
      } @else {
        <div class="skeleton" style="height: 120px"></div>
        <div class="skeleton" style="height: 280px"></div>
      }
    </div>

    <ng-template #failed>
      <div class="error-box" role="alert">
        The {{ staysFailed() }} could not be loaded{{
          activeTab() === 'calendar' ? ', so the calendar cannot say which nights are free' : ''
        }}.
        <button type="button" class="btn small" (click)="bloc.add({ type: 'staysRetried' })">
          Try again
        </button>
      </div>
    </ng-template>

    <ng-template #addStay>
      <button
        type="button"
        class="btn small"
        [class.primary]="adds() === 'tenant'"
        (click)="edit('tenancy', null)"
      >
        + Add a tenant
      </button>
      <button
        type="button"
        class="btn small"
        [class.primary]="adds() === 'booking'"
        (click)="edit('booking', null)"
      >
        + Add a booking
      </button>
    </ng-template>

    @if (bloc.state().editor; as ed) {
      <app-record-form
        [title]="platform()?.title ?? titles[ed.kind][ed.id ? 1 : 0]"
        [fields]="platform()?.fields ?? fields[ed.kind]"
        [facts]="platform()?.facts ?? []"
        [elsewhere]="platform()?.elsewhere ?? null"
        [places]="bloc.places()"
        [draft]="ed.draft"
        [problem]="ed.problem"
        [saving]="ed.saving"
        [deletable]="!!ed.id && ed.kind !== 'house' && !platform()"
        (changed)="bloc.add({ type: 'fieldChanged', key: $event.key, value: $event.value })"
        (save)="bloc.add({ type: 'savePressed' })"
        (cancel)="bloc.add({ type: 'editorClosed' })"
        (remove)="remove(ed.kind, ed.id!, deleteWhat[ed.kind])"
      />
    } @else if (picked(); as p) {
      <app-stay-details
        [head]="p.head"
        [record]="p.record"
        [contact]="contact()"
        [contactFailed]="!!bloc.contact.error()"
        (samePerson)="bloc.add({ type: 'samePersonPressed', stayId: $event })"
        (otherPerson)="bloc.add({ type: 'otherPersonPressed' })"
        (personDeleted)="bloc.add({ type: 'personDeleted' })"
        [clashes]="p.clashes"
        [currency]="currency()"
        [today]="asOf()"
        [problem]="bloc.state().message?.kind === 'error' ? bloc.state().message!.text : null"
        (closed)="bloc.add({ type: 'stayClosed' })"
        (edit)="editStay($event)"
        (remove)="removeStay($event)"
        (rentPaid)="
          bloc.add({ type: 'rentPaidPressed', tenancy: $event.tenancy, rent: $event.rent })
        "
      />
    }
  `,
  styles: `
    .back {
      text-decoration: none;
      font-size: var(--fs-sm);
      margin-bottom: calc(-1 * var(--sp-4));
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: var(--sp-4);
      flex-wrap: wrap;
    }
    .head h1 {
      margin: var(--sp-1) 0 0;
      font-size: var(--fs-2xl);
    }
    .addr {
      margin: var(--sp-1) 0 0;
    }
    .actions {
      display: flex;
      gap: 6px;
      justify-content: flex-end;
    }
    .danger,
    .bad {
      color: var(--danger);
    }
    .note {
      padding: 10px 14px;
      border-radius: var(--r-sm);
      border: 1px solid var(--line);
    }
    .note.ok {
      color: var(--ok);
    }
    .tabs {
      align-self: flex-start;
      max-width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .tabs a {
      flex: none;
      text-decoration: none;
      padding: 6px 14px;
      border-radius: var(--r-pill);
      color: var(--fg-2);
    }
    .tabs a.on {
      background: var(--accent);
      color: var(--accent-fg);
    }
    .two {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      gap: var(--sp-6);
    }
    @media (max-width: 1100px) {
      .two {
        grid-template-columns: 1fr;
      }
    }
    .notes p {
      margin: var(--sp-2) 0 0;
      white-space: pre-wrap;
    }
  `,
})
export class HouseDetail implements OnChanges {
  protected readonly bloc = inject(HouseDetailBloc);
  /** Others can help with the houses, and get the codes of doors and lockers here. */
  protected readonly shared = sharedHouses(inject(PORTAL_CONFIG));

  readonly houseId = input.required<string>();
  readonly tab = input<string | undefined>(undefined);
  /** Which reviews the Reviews tab lists. */
  readonly topic = input<string | undefined>(undefined);
  readonly good = input<string | undefined>(undefined);
  readonly show = input<string | undefined>(undefined);

  private readonly platforms = inject(HousePlatformsBloc);
  /** Without a way to sell on platforms, or for a long let, there are no tabs for them and their reviews. */
  protected readonly tabs = computed(() => {
    const mode = this.bloc.house.hasValue() ? this.bloc.house.value()?.rentalMode : undefined;
    const shown = showsPlatforms(this.platforms.status(), mode);
    // A house that left the platforms keeps its reviews: a link to them still opens.
    return TABS.filter(
      (t) => shown || (t.id !== 'platforms' && (t.id !== 'reviews' || this.tab() === 'reviews')),
    );
  });
  protected readonly waitingGuests = computed(() => this.platforms.status()?.requests.length ?? 0);
  protected readonly deleteWhat = DELETE_WHAT;
  protected readonly activeTab = computed<HouseTab>(() => {
    const t = this.tab();
    // Until the platforms are read, a link to their tab opens it: it then says that it is loading, or why it cannot.
    return this.tabs().some((x) => x.id === t) || (t === 'platforms' && !this.platforms.status())
      ? (t as HouseTab)
      : 'overview';
  });
  protected readonly currency = computed(
    () => (this.bloc.house.hasValue() ? this.bloc.house.value()?.currency : null) ?? 'EUR',
  );
  protected readonly summary = computed(() =>
    this.bloc.summary.hasValue() ? this.bloc.summary.value() : null,
  );
  protected readonly asOf = this.bloc.asOf;
  protected readonly kpis = computed(() => {
    const s = this.summary();
    return s ? summaryKpis(s, this.currency(), true) : [];
  });
  protected readonly tenancies = computed(() =>
    this.bloc.tenancies.hasValue() ? this.bloc.tenancies.value() : [],
  );
  protected readonly stays = computed(() =>
    staysOf(
      this.bloc.calendarBookings.hasValue() ? this.bloc.calendarBookings.value() : [],
      this.tenancies(),
    ),
  );
  /** Without both lists, a taken night would look free. */
  protected readonly staysRead = computed(
    () => this.bloc.calendarBookings.hasValue() && this.bloc.tenancies.hasValue(),
  );
  /** Which of the two lists could not be read; empty when none failed. */
  protected readonly staysFailed = computed(() =>
    [
      (this.activeTab() === 'calendar' ? this.bloc.calendarBookings : this.bloc.bookings).error() &&
        'bookings',
      this.bloc.tenancies.error() && 'tenants',
    ]
      .filter(Boolean)
      .join(' and '),
  );
  protected readonly prices = computed(() =>
    this.bloc.prices.hasValue() ? this.bloc.prices.value() : [],
  );
  /** What this house is mostly let as: what a free day adds, and the main button. */
  protected readonly adds = computed(() =>
    this.bloc.house.hasValue() && this.bloc.house.value()?.rentalMode === 'long-let'
      ? 'tenant'
      : 'booking',
  );

  protected readonly contact = computed(() =>
    this.bloc.contact.hasValue() ? this.bloc.contact.value() : null,
  );
  /** The stay whose details are open, as the lists have it now. */
  protected readonly picked = computed(() => {
    const id = this.bloc.state().stayId;
    const stay = id ? this.stays().find((s) => s.id === id) : undefined;
    if (!stay) return null;
    const others = this.stays().filter((s) => s.look !== 'cancelled');
    return {
      record: stay.record,
      head: stayHead(stay),
      clashes: stay.doubled ? clashesWith(stay, others) : [],
    };
  });

  /** What the form shows of a platform's booking: all of it, with only the notes to change. */
  protected readonly platform = computed(() => {
    const b = this.bloc.platformBooking();
    if (!b) return null;
    return platformForm(b, this.contact(), this.currency(), this.asOf());
  });

  protected readonly fields = FIELDS;
  protected readonly titles = EDITOR_TITLES;
  protected readonly label = label;
  protected readonly location = houseLocation;
  protected readonly size = houseSize;

  private readonly open = effect(() => {
    const houseId = this.houseId();
    const calendar = this.activeTab() === 'calendar';
    untracked(() => this.bloc.add({ type: 'opened', houseId, calendar }));
  });

  /** A saved house may have the details the platforms were missing. */
  private readonly lookAgain = effect(() => {
    if (this.bloc.house.hasValue() && this.bloc.house.value())
      untracked(() => this.platforms.add({ type: 'ticked' }));
  });

  ngOnChanges(): void {
    this.platforms.add({ type: 'opened', houseId: this.houseId() });
  }

  /** @param on The day a new record starts on, instead of today. */
  protected edit(kind: EditorKind, record: HouseRecord | null, on?: string): void {
    const h: House | undefined = this.bloc.house.hasValue() ? this.bloc.house.value() : undefined;
    this.bloc.add({
      type: 'editPressed',
      kind,
      record,
      on,
      places: this.bloc.places(),
      usualRent: h?.monthlyRent,
    });
  }

  protected editStay(r: StayRecord): void {
    if (r.kind === 'booking') this.edit('booking', r.booking);
    else this.edit('tenancy', r.tenancy);
  }

  protected removeStay(r: StayRecord): void {
    const { id } = r.kind === 'booking' ? r.booking : r.tenancy;
    this.remove(r.kind, id, DELETE_WHAT[r.kind]);
  }

  protected remove(kind: EditorKind, id: string, what: string): void {
    if (confirm(`Delete ${what}? This cannot be undone.`))
      this.bloc.add({ type: 'deletePressed', kind, id });
  }

  protected deleteHouse({ name, ownership }: House): void {
    if (
      confirm(
        `Delete “${name}” with all its bookings, tenancies, prices, maintenance, money and what guests should know? ${
          ownership ? 'It is gone for its other owners too. ' : ''
        }This cannot be undone. Archive it instead to keep its history.`,
      )
    )
      this.bloc.add({ type: 'deletePressed', kind: 'house', id: this.houseId() });
  }
}
