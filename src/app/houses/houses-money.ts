// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SegPill } from '../ui/seg-pill';
import { KpiRibbon } from '../ui/widgets/kpi-ribbon';
import { EDITOR_TITLES, FIELDS } from './fields';
import { day, exactMoney, label, when, wholeMoney } from './words';
import { HousesMoneyBloc } from './houses-money.bloc';
import { MONEY_PERIODS, moneyFigures, partLines, rangeText, rentsVerdict } from './money';
import { MoneyChart } from './money-chart';
import { RecordForm } from './record-form';
import { firstHouse, houseField } from './tasks';

/** How many entries are listed before "Show all". */
const FIRST_ENTRIES = 12;

/** The money of all houses: the rents to collect first, then a period's income, costs and profit. */
@Component({
  selector: 'app-houses-money',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HousesMoneyBloc],
  imports: [RouterLink, SegPill, KpiRibbon, MoneyChart, RecordForm],
  template: `
    <div class="dash">
      <header class="head">
        <div>
          <h1>Financials</h1>
          @if (rentsSay(); as says) {
            <p class="page-lead">{{ says }}</p>
          }
        </div>
        @if (houses().length) {
          <button type="button" class="btn primary" (click)="add()">+ Add income or a cost</button>
        }
      </header>

      @if (bloc.state().message; as m) {
        <p class="note" [class.ok]="m.ok" [class.bad]="!m.ok" role="status">{{ m.text }}</p>
      }

      @if (bloc.summary.error() || bloc.books.error()) {
        <div class="error-box">
          Your money could not be loaded.
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'refreshPressed' })"
          >
            Try again
          </button>
        </div>
      } @else if (bloc.summary.hasValue() && !houses().length) {
        <section class="surface">
          <p class="muted">Income, costs and rents show here once you have a house.</p>
          <a class="btn primary" routerLink="/houses" [queryParams]="{ add: 1 }">+ Add a house</a>
        </section>
      } @else {
        @if (bloc.tenancies.error()) {
          <p class="note bad">The rents could not be loaded.</p>
        }
        @if (bloc.rents().length) {
          <section class="block" aria-labelledby="rents-title">
            <div class="block-head"><h2 id="rents-title">Rents to collect</h2></div>
            <ul class="surface rents">
              @for (r of bloc.rents(); track r.tenancy.id + r.rent.dueOn) {
                <li>
                  <span class="dot" [class.late]="r.rent.overdue" aria-hidden="true"></span>
                  <div class="what">
                    <span>{{ r.tenancy.tenantName }}</span>
                    <a
                      class="faint"
                      [routerLink]="['/houses', r.tenancy.houseId]"
                      [queryParams]="{ tab: 'bookings' }"
                      >{{ r.houseName }}</a
                    >
                  </div>
                  <div class="what due">
                    <strong>{{ wholeMoney(r.rent.amount, r.currency) }}</strong>
                    <span class="faint" [class.bad]="r.rent.overdue"
                      >{{ r.rent.overdue ? 'overdue, was due' : 'due' }}
                      {{ when(r.rent.dueOn, bloc.asOf()!) }}</span
                    >
                  </div>
                  <button
                    type="button"
                    class="btn small"
                    [attr.aria-label]="
                      'Mark paid: ' + r.tenancy.tenantName + ', ' + day(r.rent.dueOn)
                    "
                    (click)="bloc.add({ type: 'rentPaidPressed', rent: r })"
                  >
                    Mark paid
                  </button>
                </li>
              }
            </ul>
          </section>
        }

        @if (bloc.money(); as m) {
          <section class="block" aria-labelledby="books-title" [attr.aria-busy]="stale()">
            <div class="block-head">
              <div>
                <h2 id="books-title">Income and costs</h2>
                <p class="sub faint">
                  {{ rangeText(bloc.shown()!.range) }}. Booked nights count in the month they are
                  in.
                </p>
              </div>
              <div class="picks">
                @if (bloc.shown()!.money.length > 1) {
                  <div class="seg" appSegPill role="group" aria-label="Money in">
                    @for (c of bloc.shown()!.money; track c.currency) {
                      <button
                        type="button"
                        [class.on]="c.currency === m.currency"
                        [attr.aria-pressed]="c.currency === m.currency"
                        (click)="bloc.add({ type: 'currencyPicked', currency: c.currency })"
                      >
                        {{ c.currency }}
                      </button>
                    }
                  </div>
                }
                <div class="seg" appSegPill role="group" aria-label="Period">
                  @for (p of periods; track p.id) {
                    <button
                      type="button"
                      [class.on]="p.id === bloc.state().period"
                      [attr.aria-pressed]="p.id === bloc.state().period"
                      (click)="bloc.add({ type: 'periodPicked', period: p.id })"
                    >
                      {{ p.label }}
                    </button>
                  }
                </div>
              </div>
            </div>
            <div class="books" [class.stale]="stale()">
              <app-kpi-ribbon [items]="figures()" />
              @if (m.months.length > 1) {
                <div class="surface">
                  <app-money-chart [months]="m.months" [currency]="m.currency" />
                </div>
              }
              <div class="two">
                @for (side of sides(); track side.title) {
                  <div class="surface">
                    <h3>{{ side.title }}</h3>
                    <ul class="parts">
                      @for (p of side.lines; track p.id) {
                        <li>
                          <span>{{ p.label }}</span>
                          <span class="num">{{ p.amount }}</span>
                          <i [class]="side.tone" [style.width.%]="p.share"></i>
                        </li>
                      } @empty {
                        <li class="muted">{{ side.none }}</li>
                      }
                    </ul>
                  </div>
                }
              </div>
              @if (m.houses.length > 1) {
                <div class="panel">
                  <table class="table" aria-label="Financials of each house">
                    <thead>
                      <tr>
                        <th>House</th>
                        <th class="num">Income</th>
                        <th class="num">Costs</th>
                        <th class="num">Profit</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (h of byProfit(); track h.id) {
                        <tr>
                          <td>
                            <a
                              [routerLink]="['/houses', h.id]"
                              [queryParams]="{ tab: 'financials' }"
                              >{{ h.name }}</a
                            >
                          </td>
                          <td class="num">{{ wholeMoney(h.income, m.currency) }}</td>
                          <td class="num">{{ wholeMoney(h.costs, m.currency) }}</td>
                          <td class="num" [class.bad]="h.net < 0">
                            {{ wholeMoney(h.net, m.currency) }}
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              }
            </div>
          </section>

          <section class="block" aria-labelledby="entries-title" [class.stale]="stale()">
            <div class="block-head">
              <div>
                <h2 id="entries-title">Rents, bills and other entries</h2>
                <p class="sub faint">Bookings count by themselves, so they are not listed here.</p>
              </div>
            </div>
            <div class="panel">
              <table class="table entries">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>What</th>
                    <th>House</th>
                    <th class="num">Amount</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  @for (e of shownEntries(); track e.id) {
                    <tr>
                      <td class="nowrap">{{ day(e.date, bloc.asOf()) }}</td>
                      <td>
                        {{ label(e.category) }}
                        @if (e.description) {
                          <span class="faint">· {{ e.description }}</span>
                        }
                      </td>
                      <td>{{ bloc.houses().get(e.houseId)?.name }}</td>
                      <td class="num" [class.in]="e.kind === 'income'">
                        {{ e.kind === 'income' ? '+' : '−' }}{{ exactMoney(e.amount, m.currency) }}
                      </td>
                      <td class="num">
                        <button
                          type="button"
                          class="btn ghost small"
                          [attr.aria-label]="'Edit: ' + label(e.category) + ', ' + day(e.date)"
                          (click)="bloc.add({ type: 'editPressed', entry: e })"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  } @empty {
                    <tr>
                      <td colspan="5" class="muted">Nothing was entered in this period.</td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            @if (bloc.entries().length > shownEntries().length) {
              <button
                type="button"
                class="btn ghost small more"
                (click)="bloc.add({ type: 'allEntriesPressed' })"
              >
                Show all {{ bloc.entries().length }}
              </button>
            }
          </section>
        } @else {
          <div class="skeleton" style="height: 96px"></div>
          <div class="skeleton" style="height: 280px"></div>
        }
      }
    </div>

    @if (bloc.state().editor; as ed) {
      <app-record-form
        [title]="titles[ed.id ? 1 : 0]"
        [fields]="ed.id ? fields : newFields()"
        [facts]="ed.id ? [{ label: 'House', value: houseName(ed.draft['house']) }] : []"
        [draft]="ed.draft"
        [problem]="ed.problem"
        [saving]="ed.saving"
        [deletable]="!!ed.id"
        (changed)="bloc.add({ type: 'fieldChanged', key: $event.key, value: $event.value })"
        (save)="bloc.add({ type: 'savePressed' })"
        (cancel)="bloc.add({ type: 'editorClosed' })"
        (remove)="remove(ed.draft['house'], ed.id!)"
      />
    }
  `,
  styles: `
    .head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-4);
    }
    .note {
      margin: 0;
    }
    .note.ok,
    td.in {
      color: var(--ok);
    }
    .bad,
    .faint.bad {
      color: var(--danger);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .rents {
      padding: var(--sp-2) var(--sp-5);
    }
    .rents li {
      display: grid;
      grid-template-columns: 8px minmax(0, 1fr) auto auto;
      align-items: center;
      gap: var(--sp-4);
      padding: var(--sp-3) 0;
      border-bottom: 1px solid var(--line);
    }
    .rents li:last-child {
      border-bottom: 0;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .dot.late {
      background: var(--danger);
    }
    .what {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .what .faint {
      font-size: var(--fs-sm);
    }
    .due {
      align-items: flex-end;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .picks {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-3);
    }
    .picks button {
      white-space: nowrap;
    }
    @media (max-width: 640px) {
      .picks button {
        padding-inline: 8px;
      }
    }
    .books {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .books,
    .block {
      transition: opacity var(--t-fast) var(--ease);
    }
    .stale {
      opacity: 0.5;
    }
    .two {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr));
      align-items: start;
      gap: var(--sp-4);
    }
    h3 {
      margin: 0 0 var(--sp-4);
      font-size: var(--fs-md);
    }
    .parts {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .parts li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 6px var(--sp-3);
    }
    .parts i {
      grid-column: 1 / -1;
      height: 4px;
      min-width: 2px;
      border-radius: 2px;
      background: var(--s1);
    }
    .parts i.costs {
      background: var(--s2, var(--fg-3));
    }
    .num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .nowrap {
      white-space: nowrap;
    }
    .more {
      align-self: flex-start;
    }
  `,
})
export class HousesMoney {
  protected readonly bloc = inject(HousesMoneyBloc);

  protected readonly houses = computed(() => [...this.bloc.houses().values()]);
  protected readonly rentsSay = computed(() => {
    const asOf = this.bloc.asOf();
    return asOf ? rentsVerdict(this.bloc.rents(), asOf) : null;
  });
  /** Another period's figures are on their way. */
  protected readonly stale = computed(() => !this.bloc.books.hasValue());
  protected readonly figures = computed(() => {
    const m = this.bloc.money();
    return m ? moneyFigures(m) : [];
  });
  protected readonly sides = computed(() => {
    const m = this.bloc.money();
    if (!m) return [];
    return [
      {
        title: 'Where it comes from',
        lines: partLines(m.incomeParts, m.currency),
        tone: 'income',
        none: 'No income in this period.',
      },
      {
        title: 'Where it goes',
        lines: partLines(m.costParts, m.currency),
        tone: 'costs',
        none: 'No costs in this period.',
      },
    ];
  });
  protected readonly byProfit = computed(() =>
    [...(this.bloc.money()?.houses ?? [])].sort((a, b) => b.net - a.net),
  );
  protected readonly shownEntries = computed(() => {
    const all = this.bloc.entries();
    return this.bloc.state().allEntries || all.length <= FIRST_ENTRIES + 1
      ? all
      : all.slice(0, FIRST_ENTRIES);
  });
  /** The form says each house's currency when they differ: the amount is in it. */
  protected readonly newFields = computed(() => {
    const houses = this.houses();
    return [houseField(houses, new Set(houses.map((h) => h.currency)).size > 1), ...FIELDS.entry];
  });

  protected readonly periods = MONEY_PERIODS;
  protected readonly fields = FIELDS.entry;
  protected readonly titles = EDITOR_TITLES.entry;
  protected readonly rangeText = rangeText;
  protected readonly wholeMoney = wholeMoney;
  protected readonly exactMoney = exactMoney;
  protected readonly label = label;
  protected readonly day = day;
  protected readonly when = when;

  protected add(): void {
    this.bloc.add({ type: 'addPressed', houseId: firstHouse(this.houses()) });
  }

  protected houseName(id: string | boolean | undefined): string {
    return this.bloc.houses().get(String(id))?.name ?? '';
  }

  protected remove(houseId: string | boolean | undefined, id: string): void {
    if (confirm('Delete this entry? This cannot be undone.'))
      this.bloc.add({ type: 'deletePressed', houseId: String(houseId), id });
  }
}
