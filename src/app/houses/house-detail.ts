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
import type { House } from '../data/models/houses';
import { MoreRows } from '../ui/more-rows';
import { KpiRibbon } from '../ui/widgets/kpi-ribbon';
import { HouseDetailBloc, HouseRecord } from './house-detail.bloc';
import { HousePlatforms } from './house-platforms';
import { HousePlatformsBloc } from './house-platforms.bloc';
import {
  channelText,
  day,
  EDITOR_TITLES,
  EditorKind,
  exactMoney,
  FIELDS,
  houseLocation,
  houseSize,
  label,
  money,
  nextRent,
  percent,
  rentText,
  roiLabel,
  staysOf,
  summaryKpis,
} from './houses-model';
import { BookingCalendar } from './booking-calendar';
import { RangeBar } from '../charts/range-bar';
import { moveText, shortMoney, signedPercent } from './house-market';
import { MoneyChart } from './money-chart';
import { showsPlatforms } from './platforms-model';
import { RecordForm } from './record-form';
import { clashesWith, platformForm, stayHead, StayRecord } from './stay';
import { Reviews } from './reviews';
import { StayDetails } from './stay-details';
import { UpcomingList } from './upcoming-list';

export type HouseTab =
  'overview' | 'calendar' | 'bookings' | 'platforms' | 'reviews' | 'maintenance' | 'money';
const TABS: { id: HouseTab; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'bookings', label: 'Bookings' },
  { id: 'platforms', label: 'Platforms' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'money', label: 'Money' },
];

const DELETE_WHAT: Record<EditorKind, string> = {
  house: 'this house',
  booking: 'this booking',
  tenancy: 'this tenancy (the rent already paid stays in Money)',
  prices: 'these prices',
  task: 'this task',
  entry: 'this entry',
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
    MoreRows,
    MoneyChart,
    UpcomingList,
    RecordForm,
    BookingCalendar,
    StayDetails,
    RangeBar,
    HousePlatforms,
    Reviews,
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

            @if (summary()?.roi; as r) {
              <section class="block">
                <div class="block-head">
                  <div>
                    <span class="eyebrow">Return</span>
                    <h2>{{ percent(r.rate, 1) }} {{ roiLabel(r) }}</h2>
                    <p class="sub faint">The last 12 full months, against what you paid.</p>
                  </div>
                </div>
                <div class="surface">
                  <dl class="roi">
                    <div>
                      <dt>Income</dt>
                      <dd>{{ money(r.income, currency()) }}</dd>
                    </div>
                    @if (r.costs) {
                      <div>
                        <dt>Running costs</dt>
                        <dd>{{ money(-r.costs, currency()) }}</dd>
                      </div>
                      <div class="total">
                        <dt>Net</dt>
                        <dd [class.bad]="r.net < 0">{{ money(r.net, currency()) }}</dd>
                      </div>
                    }
                    <div>
                      <dt>Purchase price</dt>
                      <dd>{{ money(r.purchasePrice, currency()) }}</dd>
                    </div>
                    @if (r.mortgage) {
                      <div class="total">
                        <dt>Mortgage paid</dt>
                        <dd>{{ money(-r.mortgage, currency()) }}</dd>
                      </div>
                      <div>
                        <dt>Left after the mortgage</dt>
                        <dd [class.bad]="r.net < r.mortgage">
                          {{ money(r.net - r.mortgage, currency()) }}
                        </dd>
                      </div>
                    }
                  </dl>
                </div>
              </section>
            }

            @if (bloc.places().length) {
              <section class="block">
                <div class="block-head">
                  <div>
                    <span class="eyebrow">Market</span>
                    <h2>Against similar homes</h2>
                  </div>
                </div>
                <div class="surface market">
                  @if (!hasPlace()) {
                    <p class="muted flat">
                      Say which market area this house is in to see what similar homes sell and rent
                      for.
                    </p>
                    <button type="button" class="btn small" (click)="edit('house', h)">
                      Pick the area
                    </button>
                  } @else if (h.type === 'other') {
                    <p class="muted flat">There is no market to compare this type of house with.</p>
                  } @else if (bloc.market.error()) {
                    <p class="muted flat">The market figures could not be read.</p>
                  } @else if (bloc.market.isLoading()) {
                    <div class="skeleton" style="height: 96px"></div>
                  } @else if (bloc.market.hasValue() ? bloc.market.value() : null; as mk) {
                    <p class="says">{{ mk.verdict }}</p>
                    <div class="sides">
                      @for (side of [mk.sale, mk.rent]; track $index) {
                        @if (side) {
                          <div>
                            <span class="faint">{{ side.title }}</span>
                            @if (side.against; as a) {
                              <span class="figure-sm">{{
                                amount(a.mine, mk.currency, a.perMetre)
                              }}</span>
                              @if (a.low !== null && a.high !== null) {
                                <app-range-bar
                                  [low]="a.low"
                                  [median]="a.median"
                                  [high]="a.high"
                                  [value]="a.mine"
                                  [format]="formatOf(mk.currency)"
                                />
                              } @else {
                                <span class="faint"
                                  >middle {{ amount(a.median, mk.currency, a.perMetre) }}</span
                                >
                              }
                            } @else {
                              <span class="figure-sm">{{
                                money(side.similar.median, mk.currency)
                              }}</span>
                              @if (side.similar.p25 !== null && side.similar.p75 !== null) {
                                <app-range-bar
                                  [low]="side.similar.p25"
                                  [median]="side.similar.median!"
                                  [high]="side.similar.p75"
                                  [format]="formatOf(mk.currency)"
                                />
                              }
                            }
                            <span class="faint">{{ side.group }}</span>
                          </div>
                        }
                      }
                      @if (mk.since; as s) {
                        <div>
                          <span class="faint">Prices here since {{ s.year }}</span>
                          <span class="figure-sm">{{ moveText(s.market) }}</span>
                          @if (s.mine !== null) {
                            <span class="muted">Yours: {{ signed(s.mine) }}</span>
                          } @else if (s.atMarket !== null) {
                            <span class="muted"
                              >What you paid would be about
                              {{ money(s.atMarket, mk.currency) }} today</span
                            >
                          }
                        </div>
                      }
                    </div>
                    @if (!mk.sale?.against && h.currentValue === null) {
                      <button type="button" class="btn ghost small" (click)="edit('house', h)">
                        Add what yours is worth
                      </button>
                    }
                    @if (mk.credit) {
                      <p class="credit">{{ mk.credit }}</p>
                    }
                  } @else {
                    <p class="muted flat">There are too few similar homes to compare with.</p>
                  }
                </div>
              </section>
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
              @if (tenancies().length) {
                <div class="panel">
                  <table class="table tenants">
                    <thead>
                      <tr>
                        <th>Tenant</th>
                        <th>Lives there</th>
                        <th class="num">Rent a month</th>
                        <th class="num">Deposit</th>
                        <th>Next rent</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (t of tenancies(); track t.id) {
                        <tr [class.dim]="t.endsOn && t.endsOn <= asOf()">
                          <td>{{ t.tenantName }}</td>
                          <td class="mono">
                            {{ day(t.startsOn, asOf()) }} →
                            {{ t.endsOn ? day(t.endsOn, asOf()) : 'no end' }}
                          </td>
                          <td class="num mono">{{ exactMoney(t.monthlyRent, currency()) }}</td>
                          <td class="num mono">{{ exactMoney(t.deposit, currency()) }}</td>
                          <td class="mono" [class.bad]="nextRent(t)?.overdue">
                            {{ rentText(t, asOf()) || '—' }}
                          </td>
                          <td class="row-actions">
                            @if (nextRent(t); as r) {
                              <button
                                type="button"
                                class="btn small"
                                (click)="bloc.add({ type: 'rentPaidPressed', tenancy: t, rent: r })"
                              >
                                Mark paid
                              </button>
                            }
                            <button
                              type="button"
                              class="btn ghost small"
                              (click)="edit('tenancy', t)"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              class="btn ghost small danger"
                              (click)="remove('tenancy', t.id, deleteWhat.tenancy)"
                            >
                              Delete
                            </button>
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
              @if (bloc.bookings.page()) {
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
                          <td>{{ channelText(b) }}</td>
                          <td class="num mono">
                            {{ exactMoney(b.netAmount, b.currency ?? currency()) }}
                          </td>
                          <td [class.bad]="b.doubleBooked">
                            {{ label(b.status) }}{{ b.doubleBooked ? ' · double booked' : '' }}
                          </td>
                          <td class="row-actions">
                            <button
                              type="button"
                              class="btn ghost small"
                              (click)="edit('booking', b)"
                            >
                              {{ b.source ? 'Open' : 'Edit' }}
                            </button>
                            @if (!b.source) {
                              <button
                                type="button"
                                class="btn ghost small danger"
                                (click)="remove('booking', b.id, 'this booking')"
                              >
                                Delete
                              </button>
                            }
                          </td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="7" class="muted">No bookings yet.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                  <app-more-rows
                    [shown]="bookingsNewestFirst().length"
                    [total]="bloc.bookings.page()?.total ?? 0"
                    [loading]="bloc.bookings.loading()"
                    [words]="{ what: 'bookings' }"
                    (more)="bloc.add({ type: 'morePressed', list: 'booking' })"
                  />
                </div>
              } @else if (!bloc.bookings.error()) {
                <div class="skeleton" style="height: 280px"></div>
              }
            </section>
          }

          @case ('platforms') {
            <app-house-platforms [today]="asOf()" (editHouse)="edit('house', h)" />
          }

          @case ('reviews') {
            <app-reviews [houseId]="h.id" [topic]="topic()" [good]="good()" [show]="show()" />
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
                <app-more-rows
                  [shown]="tasksOpenFirst().length"
                  [total]="bloc.maintenance.page()?.total ?? 0"
                  [loading]="bloc.maintenance.loading()"
                  [words]="{ what: 'tasks' }"
                  (more)="bloc.add({ type: 'morePressed', list: 'task' })"
                />
              </div>
            </section>
          }

          @case ('money') {
            <section class="block">
              <div class="block-head">
                <div>
                  <h2>Money</h2>
                  <p class="sub faint">
                    Rent, bills and other costs. Confirmed bookings count by themselves; a paid rent
                    and a finished task's cost are added here.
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
                <app-more-rows
                  [shown]="ledger().length"
                  [total]="bloc.ledger.page()?.total ?? 0"
                  [loading]="bloc.ledger.loading()"
                  [words]="{ what: 'entries' }"
                  (more)="bloc.add({ type: 'morePressed', list: 'entry' })"
                />
              </div>
            </section>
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
    .market {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--sp-4);
    }
    .flat,
    .says,
    .credit {
      margin: 0;
    }
    .says {
      font-size: var(--fs-lg);
      font-weight: var(--fw-strong);
    }
    .sides {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: var(--sp-6);
      width: 100%;
    }
    .sides > div {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .sides .faint,
    .sides .muted {
      font-size: var(--fs-xs);
    }
    .credit {
      align-self: flex-end;
      font-size: var(--fs-2xs);
      color: var(--fg-3);
    }
    .figure-sm {
      font-size: var(--fs-2xl);
      font-weight: var(--fw-display);
      font-variant-numeric: tabular-nums;
    }
    .roi {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      max-width: 420px;
      margin: 0;
    }
    .roi > div {
      display: flex;
      justify-content: space-between;
      gap: var(--sp-4);
    }
    .roi dt {
      color: var(--fg-2);
    }
    .roi dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }
    .roi .total {
      padding-top: var(--sp-2);
      border-top: 1px solid var(--line);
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
  protected readonly bookingsNewestFirst = computed(() => this.bloc.bookings.page()?.items ?? []);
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
  protected readonly tasksOpenFirst = computed(() => this.bloc.maintenance.page()?.items ?? []);
  protected readonly ledger = computed(() => this.bloc.ledger.page()?.items ?? []);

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
  protected readonly channelText = channelText;
  protected readonly location = houseLocation;
  protected readonly size = houseSize;
  protected readonly money = money;
  protected readonly exactMoney = exactMoney;
  protected readonly percent = percent;
  protected readonly roiLabel = roiLabel;
  protected readonly day = day;
  protected readonly nextRent = nextRent;
  protected readonly rentText = rentText;
  protected readonly signed = signedPercent;
  protected readonly moveText = moveText;
  protected readonly hasPlace = computed(() => {
    const id = this.bloc.house.hasValue() ? this.bloc.house.value()?.placeId : null;
    return this.bloc.places().some((p) => p.id === id);
  });

  protected amount(v: number | null, currency: string, perMetre: boolean): string {
    return perMetre && v !== null ? `${shortMoney(v, currency)} per m²` : money(v, currency);
  }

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

  private readonly formats = new Map<string, (v: number) => string>();
  /** One function per currency, so the chart's input does not change on every check. */
  protected formatOf(currency: string): (v: number) => string {
    let f = this.formats.get(currency);
    if (!f) this.formats.set(currency, (f = (v) => shortMoney(v, currency)));
    return f;
  }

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

  protected deleteHouse(name: string): void {
    if (
      confirm(
        `Delete “${name}” with all its bookings, tenancies, prices, maintenance and money? This cannot be undone. Archive it instead to keep its history.`,
      )
    )
      this.bloc.add({ type: 'deletePressed', kind: 'house', id: this.houseId() });
  }
}
