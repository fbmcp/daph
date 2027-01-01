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
import { SegPill } from '../ui/seg-pill';
import { KpiRibbon } from '../ui/widgets/kpi-ribbon';
import { EDITOR_TITLES, FIELDS } from './fields';
import {
  firstTab,
  houseState,
  lateRents,
  roiLabel,
  summaryKpis,
  upcomingText,
  verdict,
} from './summary';
import { label, money, percent, when } from './words';
import { MoneyChart } from './money-chart';
import { MyHousesBloc } from './my-houses.bloc';
import { RecordForm } from './record-form';
import { UpcomingList } from './upcoming-list';

/**
 * The user's own houses at a glance. The answer first
 * (what needs them), then the money, what is coming up, and one card per house.
 */
@Component({
  selector: 'app-my-houses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [MyHousesBloc],
  imports: [RouterLink, KpiRibbon, MoneyChart, UpcomingList, RecordForm, SegPill],
  template: `
    <div class="dash">
      <h1>Houses</h1>
      @if (bloc.summary.error()) {
        <div class="error-box">
          Your houses could not be loaded.
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'refreshPressed' })"
          >
            Try again
          </button>
        </div>
      } @else if (!bloc.summary.hasValue()) {
        <div class="skeleton" style="height: 96px"></div>
        <div class="skeleton" style="height: 280px"></div>
      } @else if (summary(); as s) {
        @if (s.houseCount === 0) {
          <section class="surface first">
            <h2>Add your first house</h2>
            <p class="muted">
              Keep its bookings, maintenance and money here. The figures and what is coming up
              appear as soon as it has any.
            </p>
            <button type="button" class="btn primary" (click)="bloc.add({ type: 'addPressed' })">
              + Add a house
            </button>
          </section>
        } @else {
          <section class="answer">
            <div class="top">
              <p class="verdict">{{ verdict() }}</p>
              @if (s.currencies.length > 1) {
                <div class="seg" appSegPill role="group" aria-label="Money in">
                  @for (c of s.currencies; track c) {
                    <button
                      type="button"
                      [class.on]="c === s.currency"
                      [attr.aria-pressed]="c === s.currency"
                      (click)="bloc.add({ type: 'currencyPicked', currency: c })"
                    >
                      {{ c }}
                    </button>
                  }
                </div>
              }
            </div>
            <app-kpi-ribbon [items]="kpis()" />
          </section>

          <div class="two">
            <section class="block">
              <div class="block-head">
                <div>
                  <span class="eyebrow">01 · Financials</span>
                  <h2>The last 12 months</h2>
                  <p class="sub faint">Confirmed bookings and other income, against costs.</p>
                </div>
              </div>
              <div class="surface">
                <app-money-chart [months]="s.months" [currency]="currency()" />
              </div>
            </section>

            <section class="block">
              <div class="block-head">
                <div>
                  <span class="eyebrow">02 · Coming up</span>
                  <h2>Next 30 days</h2>
                </div>
              </div>
              <div class="surface">
                <app-upcoming-list [items]="s.upcoming" [today]="s.asOf" />
              </div>
            </section>
          </div>

          <section class="block">
            <div class="block-head">
              <div>
                <span class="eyebrow">03 · Houses</span>
                <h2>{{ s.houseCount }} {{ s.houseCount === 1 ? 'house' : 'houses' }}</h2>
              </div>
              <div class="actions">
                <a class="btn small" [routerLink]="'/calendar'">Calendar</a>
                <button
                  type="button"
                  class="btn primary small"
                  (click)="bloc.add({ type: 'addPressed' })"
                >
                  + Add a house
                </button>
              </div>
            </div>
            <div class="cards">
              @for (h of s.houses; track h.id) {
                <a
                  class="card surface"
                  [routerLink]="['/houses', h.id]"
                  [queryParams]="{ tab: firstTab(h) }"
                >
                  <div class="card-top">
                    <span class="eyebrow card-kind"
                      ><span class="truncate">{{ label(h.rentalMode) }}</span>
                      @if (placeName(h.placeId) ?? h.postcode; as where) {
                        · <span class="nowrap">{{ where }}</span>
                      }
                    </span>
                    @let state = houseState(h, lateRents().get(h.id) ?? 0);
                    <span
                      class="state"
                      [class.ok]="state.tone === 'ok'"
                      [class.bad]="state.tone === 'bad'"
                      ><i></i>{{ state.text }}</span
                    >
                  </div>
                  <h3>{{ h.name }}</h3>
                  <dl>
                    <div>
                      <dt class="faint">This month</dt>
                      <dd>{{ money(h.incomeMonth, h.currency) }}</dd>
                    </div>
                    <div>
                      <dt class="faint">Occupancy</dt>
                      <dd>{{ percent(h.occupancyMonth) }}</dd>
                    </div>
                    <div>
                      <dt class="faint">
                        {{ h.roi?.mortgage ? 'Net before mortgage' : 'Net, 12 months' }}
                      </dt>
                      @let net = h.roi?.net ?? h.net12m;
                      <dd [class.neg]="net < 0">{{ money(net, h.currency) }}</dd>
                    </div>
                    @if (h.roi; as r) {
                      <div>
                        <dt class="faint">{{ roiLabel(r) }}</dt>
                        <dd [class.neg]="r.rate < 0">{{ percent(r.rate, 1) }}</dd>
                      </div>
                    }
                  </dl>
                  @if (hints()?.get(h.id); as hint) {
                    <p class="hint">{{ hint }}</p>
                  }
                  <p class="next faint">
                    @if (h.next; as n) {
                      Next: {{ upcomingText(n) }} {{ when(n.date, s.asOf) }}
                    } @else {
                      Nothing in the next 30 days
                    }
                  </p>
                </a>
              }
            </div>
          </section>
        }

        @if (archivedHouses().length) {
          <details class="archived">
            <summary class="muted">{{ archivedHouses().length }} archived</summary>
            <ul>
              @for (h of archivedHouses(); track h.id) {
                <li>
                  <a [routerLink]="['/houses', h.id]">{{ h.name }}</a>
                  <span class="faint">{{ h.postcode }}</span>
                </li>
              }
            </ul>
          </details>
        }
      }
    </div>

    @if (bloc.state().editor; as ed) {
      <app-record-form
        [title]="titles[ed.kind][ed.id ? 1 : 0]"
        [fields]="fields[ed.kind]"
        [places]="bloc.places()"
        [draft]="ed.draft"
        [problem]="ed.problem"
        [saving]="ed.saving"
        (changed)="bloc.add({ type: 'fieldChanged', key: $event.key, value: $event.value })"
        (save)="bloc.add({ type: 'savePressed' })"
        (cancel)="bloc.add({ type: 'editorClosed' })"
      />
    }
  `,
  styles: `
    .verdict {
      margin: 0;
      font-size: var(--fs-xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
    }
    .first {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--sp-3);
      padding: var(--sp-7);
    }
    .first h2,
    .first p {
      margin: 0;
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
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: var(--sp-4);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      text-decoration: none;
      transition: border-color var(--t-fast) var(--ease);
    }
    .card:hover {
      border-color: var(--fg-3);
    }
    .card h3 {
      margin: 0;
      font-size: var(--fs-lg);
    }
    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-2);
    }
    .actions {
      display: flex;
      gap: var(--sp-2);
    }
    .card-kind {
      min-width: 0;
    }
    .truncate {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .nowrap {
      white-space: nowrap;
    }
    .state {
      display: inline-flex;
      flex-shrink: 0;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .state i {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--warn);
    }
    .state.ok i {
      background: var(--ok);
    }
    .state.bad {
      color: var(--danger);
    }
    .state.bad i {
      background: var(--danger);
    }
    dl {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--sp-2) var(--sp-4);
      margin: 0;
    }
    dt {
      font-size: var(--fs-xs);
    }
    dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
      font-weight: var(--fw-medium);
    }
    dd.neg {
      color: var(--danger);
    }
    .hint {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-4);
      flex-wrap: wrap;
    }
    .next {
      margin: 0;
      font-size: var(--fs-xs);
    }
    .archived summary {
      cursor: pointer;
    }
    .archived ul {
      margin: var(--sp-2) 0 0;
      padding-left: var(--sp-5);
    }
    .archived li {
      display: flex;
      gap: var(--sp-2);
    }
  `,
})
export class MyHouses implements OnChanges {
  protected readonly bloc = inject(MyHousesBloc);

  /** Query param `add`: Home's "Add your first house" opens the form. */
  readonly add = input<string | undefined>(undefined);

  protected readonly currency = computed(
    () => this.summary()?.currency ?? this.bloc.homeCurrency(),
  );
  protected readonly summary = computed(() =>
    this.bloc.summary.hasValue() ? this.bloc.summary.value() : null,
  );
  protected readonly archivedHouses = computed(() =>
    this.bloc.archived.hasValue() ? this.bloc.archived.value() : [],
  );
  protected readonly kpis = computed(() => {
    const s = this.summary();
    return s ? summaryKpis(s, this.currency()) : [];
  });

  protected readonly hints = computed(() =>
    this.bloc.hints.hasValue() ? this.bloc.hints.value() : null,
  );

  /** The name of a house's area, without its city. */
  protected placeName(id: string | null): string | null {
    const p = id ? this.bloc.places().find((x) => x.id === id) : undefined;
    return p ? p.label.slice(0, -p.city.length - 2) : null;
  }

  protected readonly lateRents = computed(() => {
    const s = this.summary();
    return s ? lateRents(s) : new Map<string, number>();
  });
  protected readonly verdict = computed(() => {
    const s = this.summary();
    return s ? verdict(s) : '';
  });

  protected readonly firstTab = firstTab;
  protected readonly houseState = houseState;
  protected readonly fields = FIELDS;
  protected readonly titles = EDITOR_TITLES;
  protected readonly label = label;
  protected readonly money = money;
  protected readonly percent = percent;
  protected readonly roiLabel = roiLabel;
  protected readonly upcomingText = upcomingText;
  protected readonly when = when;

  ngOnChanges(): void {
    if (this.add()) this.bloc.add({ type: 'addLinked' });
  }
}
