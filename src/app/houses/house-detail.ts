// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Booking, House, LedgerEntry, MaintenanceTask } from '../data/models/houses';
import { KpiRibbon } from '../ui/widgets/kpi-ribbon';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { HouseDetailBloc } from './house-detail.bloc';
import {
  day,
  EDITOR_TITLES,
  EditorKind,
  exactMoney,
  FIELDS,
  houseLocation,
  houseSize,
  label,
  money,
  percent,
  summaryKpis,
  versus,
} from './houses-model';
import { BookingCalendar } from './booking-calendar';
import { MoneyChart } from './money-chart';
import { RecordForm } from './record-form';
import { UpcomingList } from './upcoming-list';

export type HouseTab = 'overview' | 'bookings' | 'maintenance' | 'money';
const TABS: { id: HouseTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'money', label: 'Money' },
];

const BOOKING_VIEWS = [
  { id: 'list', label: 'List' },
  { id: 'calendar', label: 'Calendar' },
] as const;
const DELETE_WHAT: Record<EditorKind, string> = {
  house: 'this house',
  booking: 'this booking',
  task: 'this task',
  entry: 'this entry',
};

/** One of the user's houses. The tab is in the URL (`?tab=`), so a link opens the same view. */
@Component({
  selector: 'app-house-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HouseDetailBloc],
  imports: [RouterLink, KpiRibbon, MoneyChart, UpcomingList, RecordForm, BookingCalendar],
  template: `
    <div class="dash">
      <a class="back muted" [routerLink]="['/w', slug(), 'houses']">← All houses</a>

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
            </span>
            <h2>{{ h.name }}</h2>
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
            <button type="button" class="btn ghost small danger" (click)="deleteHouse(h.name)">
              Delete
            </button>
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
          @for (t of tabs; track t.id) {
            <a
              [routerLink]="[]"
              [queryParams]="{ tab: t.id === 'overview' ? null : t.id }"
              [class.on]="t.id === activeTab()"
            >
              {{ t.label }}
            </a>
          }
        </nav>

        @switch (activeTab()) {
          @case ('overview') {
            <div class="two">
              <section class="block">
                <div class="block-head">
                  <div>
                    <span class="eyebrow">Money</span>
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

            <section class="block">
              <div class="block-head">
                <div>
                  <span class="eyebrow">Market</span>
                  <h2>Sales around {{ h.postcodeDistrict }}</h2>
                  <p class="sub faint">From the ingested sales data, all years.</p>
                </div>
              </div>
              <div class="surface market">
                @if (bloc.market.isLoading()) {
                  <div class="skeleton" style="height: 48px"></div>
                } @else if (bloc.market.error()) {
                  <p class="muted">The market data could not be read.</p>
                } @else if (bloc.market.hasValue() ? bloc.market.value() : null; as mk) {
                  @if (mk.sales === 0) {
                    <p class="muted">No sales in {{ mk.district }} in the ingested data.</p>
                  } @else {
                    <div class="facts">
                      <div>
                        <span class="faint">Median sale in {{ mk.district }}</span>
                        <span class="figure-sm">{{ money(mk.median, currency()) }}</span>
                        <span class="faint">{{ mk.sales }} sales</span>
                      </div>
                      @if (mk.typeMedian !== null) {
                        <div>
                          <span class="faint">Median {{ mk.typeLabel }}</span>
                          <span class="figure-sm">{{ money(mk.typeMedian, currency()) }}</span>
                        </div>
                      }
                      @if (h.purchasePrice && (mk.typeMedian ?? mk.median); as ref) {
                        <div>
                          <span class="faint">You paid</span>
                          <span class="figure-sm">{{ money(h.purchasePrice, currency()) }}</span>
                          <span class="faint">{{ versus(h.purchasePrice, ref) }} the median</span>
                        </div>
                      }
                    </div>
                  }
                } @else {
                  <p class="muted">
                    This workspace's sales data has no postcode district to compare with.
                  </p>
                }
              </div>
            </section>

            @if (h.notes) {
              <section class="surface notes">
                <span class="eyebrow">Notes</span>
                <p>{{ h.notes }}</p>
              </section>
            }
          }

          @case ('bookings') {
            <section class="block">
              <div class="block-head">
                <h2>Bookings</h2>
                <div class="actions">
                  <div class="seg" role="group" aria-label="Show bookings as">
                    @for (v of bookingViews; track v.id) {
                      <button
                        type="button"
                        [class.on]="bloc.state().bookingsView === v.id"
                        [attr.aria-pressed]="bloc.state().bookingsView === v.id"
                        (click)="bloc.add({ type: 'bookingsViewPicked', view: v.id })"
                      >
                        {{ v.label }}
                      </button>
                    }
                  </div>
                  <button type="button" class="btn primary small" (click)="edit('booking', null)">
                    + Add a booking
                  </button>
                </div>
              </div>
              @if (bloc.state().bookingsView === 'calendar') {
                <div class="surface">
                  <app-booking-calendar
                    [bookings]="bookingsNewestFirst()"
                    [month]="calendarMonth()"
                    [today]="asOf()"
                    [currency]="currency()"
                    (dayPicked)="
                      bloc.add({ type: 'editPressed', kind: 'booking', record: null, on: $event })
                    "
                    (bookingPicked)="edit('booking', $event)"
                    (monthPicked)="bloc.add({ type: 'monthPicked', month: $event })"
                  />
                </div>
              } @else {
                <div class="panel">
                  <table class="table">
                    <thead>
                      <tr>
                        <th>Guest</th>
                        <th>Stay</th>
                        <th>Nights</th>
                        <th>Channel</th>
                        <th class="num">Net</th>
                        <th>Status</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (b of bookingsNewestFirst(); track b.id) {
                        <tr [class.dim]="b.status === 'cancelled'">
                          <td>{{ b.guestName }}</td>
                          <td class="mono">
                            {{ day(b.checkIn, asOf()) }} → {{ day(b.checkOut, asOf()) }}
                          </td>
                          <td>{{ b.nights }}</td>
                          <td>{{ label(b.channel) }}</td>
                          <td class="num mono">{{ exactMoney(b.netAmount, currency()) }}</td>
                          <td>{{ label(b.status) }}</td>
                          <td class="row-actions">
                            <button
                              type="button"
                              class="btn ghost small"
                              (click)="edit('booking', b)"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              class="btn ghost small danger"
                              (click)="remove('booking', b.id, 'this booking')"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="7" class="muted">No bookings yet.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </section>
          }

          @case ('maintenance') {
            <section class="block">
              <div class="block-head">
                <h2>Maintenance</h2>
                <button type="button" class="btn primary small" (click)="edit('task', null)">
                  + Add a task
                </button>
              </div>
              <div class="panel">
                <table class="table">
                  <thead>
                    <tr>
                      <th>Task</th>
                      <th>Due</th>
                      <th>Status</th>
                      <th>Repeats</th>
                      <th class="num">Cost</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (t of tasksOpenFirst(); track t.id) {
                      <tr [class.dim]="t.status === 'done' || t.status === 'cancelled'">
                        <td>
                          {{ t.title }}
                          <span class="faint"
                            >· {{ label(t.category) }}{{ t.vendor ? ' · ' + t.vendor : '' }}</span
                          >
                        </td>
                        <td class="mono" [class.bad]="t.overdue">
                          {{ day(t.dueDate, asOf()) }}{{ t.overdue ? ' · overdue' : '' }}
                        </td>
                        <td>{{ label(t.status) }}</td>
                        <td>{{ label(t.recurrence) }}</td>
                        <td class="num mono">
                          {{ exactMoney(t.actualCost ?? t.estimatedCost, currency()) }}
                        </td>
                        <td class="row-actions">
                          @if (t.status === 'planned' || t.status === 'in-progress') {
                            <button
                              type="button"
                              class="btn small"
                              (click)="bloc.add({ type: 'markDonePressed', task: t })"
                            >
                              Mark done
                            </button>
                          }
                          <button type="button" class="btn ghost small" (click)="edit('task', t)">
                            Edit
                          </button>
                          <button
                            type="button"
                            class="btn ghost small danger"
                            (click)="remove('task', t.id, 'this task')"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="6" class="muted">No maintenance yet.</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          }

          @case ('money') {
            <section class="block">
              <div class="block-head">
                <div>
                  <h2>Money</h2>
                  <p class="sub faint">
                    Rent, bills and other costs. Confirmed bookings count by themselves; a finished
                    task's cost is added here.
                  </p>
                </div>
                <button type="button" class="btn primary small" (click)="edit('entry', null)">
                  + Add income or a cost
                </button>
              </div>
              <div class="panel">
                <table class="table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Category</th>
                      <th>Description</th>
                      <th class="num">Amount</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (e of ledger(); track e.id) {
                      <tr>
                        <td class="mono">{{ day(e.date, asOf()) }}</td>
                        <td>{{ label(e.category) }}</td>
                        <td>
                          {{ e.description }}
                          @if (e.maintenanceTaskId) {
                            <span class="faint">· from maintenance</span>
                          }
                        </td>
                        <td class="num mono" [class.in]="e.kind === 'income'">
                          {{ e.kind === 'income' ? '+' : '−'
                          }}{{ exactMoney(e.amount, currency()) }}
                        </td>
                        <td class="row-actions">
                          <button type="button" class="btn ghost small" (click)="edit('entry', e)">
                            Edit
                          </button>
                          <button
                            type="button"
                            class="btn ghost small danger"
                            (click)="remove('entry', e.id, 'this entry')"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="5" class="muted">No income or costs recorded yet.</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </section>
          }
        }
      } @else {
        <div class="skeleton" style="height: 120px"></div>
        <div class="skeleton" style="height: 280px"></div>
      }
    </div>

    @if (bloc.state().editor; as ed) {
      <app-record-form
        [title]="titles[ed.kind][ed.id ? 1 : 0]"
        [fields]="fields[ed.kind]"
        [draft]="ed.draft"
        [problem]="ed.problem"
        [saving]="ed.saving"
        [deletable]="!!ed.id && ed.kind !== 'house'"
        (changed)="bloc.add({ type: 'fieldChanged', key: $event.key, value: $event.value })"
        (save)="bloc.add({ type: 'savePressed' })"
        (cancel)="bloc.add({ type: 'editorClosed' })"
        (remove)="remove(ed.kind, ed.id!, deleteWhat[ed.kind])"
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
    .head h2 {
      margin: var(--sp-1) 0 0;
      font-size: var(--fs-2xl);
    }
    .addr {
      margin: var(--sp-1) 0 0;
    }
    .actions,
    .row-actions {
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
    }
    .tabs a {
      text-decoration: none;
      padding: 6px 14px;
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
    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-7);
    }
    .facts > div {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .facts .faint {
      font-size: var(--fs-xs);
    }
    .figure-sm {
      font-size: var(--fs-2xl);
      font-weight: var(--fw-display);
      font-variant-numeric: tabular-nums;
    }
    .notes p {
      margin: var(--sp-2) 0 0;
      white-space: pre-wrap;
    }
    .num {
      text-align: right;
    }
    td.in {
      color: var(--ok);
    }
    tr.dim td {
      color: var(--fg-3);
    }
  `,
})
export class HouseDetail implements OnChanges {
  protected readonly bloc = inject(HouseDetailBloc);

  readonly workspace = input.required<WorkspaceDef>();
  readonly houseId = input.required<string>();
  readonly tab = input<string | undefined>(undefined);

  protected readonly tabs = TABS;
  protected readonly bookingViews = BOOKING_VIEWS;
  protected readonly deleteWhat = DELETE_WHAT;
  protected readonly calendarMonth = computed(
    () => this.bloc.state().month ?? this.asOf().slice(0, 7),
  );
  protected readonly activeTab = computed<HouseTab>(() => {
    const t = this.tab();
    return TABS.some((x) => x.id === t) ? (t as HouseTab) : 'overview';
  });
  protected readonly slug = computed(() => this.workspace().slug);
  protected readonly currency = computed(() => this.workspace().currency ?? 'GBP');
  protected readonly summary = computed(() =>
    this.bloc.summary.hasValue() ? this.bloc.summary.value() : null,
  );
  protected readonly asOf = computed(
    () => this.summary()?.asOf ?? new Date().toISOString().slice(0, 10),
  );
  protected readonly kpis = computed(() => {
    const s = this.summary();
    return s ? summaryKpis(s, this.currency(), true) : [];
  });
  protected readonly bookingsNewestFirst = computed(() =>
    [...(this.bloc.bookings.hasValue() ? this.bloc.bookings.value() : [])].sort((a, b) =>
      b.checkIn.localeCompare(a.checkIn),
    ),
  );
  protected readonly tasksOpenFirst = computed(() => {
    const open = (t: MaintenanceTask) =>
      t.status === 'planned' || t.status === 'in-progress' ? 0 : 1;
    return [...(this.bloc.maintenance.hasValue() ? this.bloc.maintenance.value() : [])].sort(
      (a, b) => open(a) - open(b) || a.dueDate.localeCompare(b.dueDate),
    );
  });
  protected readonly ledger = computed(() =>
    this.bloc.ledger.hasValue() ? this.bloc.ledger.value() : [],
  );

  protected readonly fields = FIELDS;
  protected readonly titles = EDITOR_TITLES;
  protected readonly label = label;
  protected readonly location = houseLocation;
  protected readonly size = houseSize;
  protected readonly money = money;
  protected readonly exactMoney = exactMoney;
  protected readonly percent = percent;
  protected readonly day = day;
  protected readonly versus = versus;

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', ws: this.workspace(), houseId: this.houseId() });
  }

  protected edit(
    kind: EditorKind,
    record: House | Booking | MaintenanceTask | LedgerEntry | null,
  ): void {
    this.bloc.add({ type: 'editPressed', kind, record });
  }

  protected remove(kind: EditorKind, id: string, what: string): void {
    if (confirm(`Delete ${what}? This cannot be undone.`))
      this.bloc.add({ type: 'deletePressed', kind, id });
  }

  protected deleteHouse(name: string): void {
    if (
      confirm(
        `Delete “${name}” with all its bookings, maintenance and money? This cannot be undone. Archive it instead to keep its history.`,
      )
    )
      this.bloc.add({ type: 'deletePressed', kind: 'house', id: this.houseId() });
  }
}
