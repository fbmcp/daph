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
import { KpiRibbon } from '../ui/widgets/kpi-ribbon';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import {
  EDITOR_TITLES,
  FIELDS,
  label,
  money,
  percent,
  summaryKpis,
  upcomingText,
  when,
} from './houses-model';
import { MoneyChart } from './money-chart';
import { MyHousesBloc } from './my-houses.bloc';
import { RecordForm } from './record-form';
import { UpcomingList } from './upcoming-list';

/**
 * My houses, the first sector of the real-estate workspace: the user's own houses at a glance. The answer first
 * (what needs them), then the money, what is coming up, and one card per house.
 */
@Component({
  selector: 'app-my-houses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [MyHousesBloc],
  imports: [RouterLink, KpiRibbon, MoneyChart, UpcomingList, RecordForm],
  template: `
    <div class="dash">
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
            <p class="verdict">{{ verdict() }}</p>
            <app-kpi-ribbon [items]="kpis()" />
          </section>

          <div class="two">
            <section class="block">
              <div class="block-head">
                <div>
                  <span class="eyebrow">01 · Money</span>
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
                <app-upcoming-list [items]="s.upcoming" [today]="s.asOf" [slug]="slug()" />
              </div>
            </section>
          </div>

          <section class="block">
            <div class="block-head">
              <div>
                <span class="eyebrow">03 · Houses</span>
                <h2>{{ s.houseCount }} {{ s.houseCount === 1 ? 'house' : 'houses' }}</h2>
              </div>
              <button
                type="button"
                class="btn primary small"
                (click)="bloc.add({ type: 'addPressed' })"
              >
                + Add a house
              </button>
            </div>
            <div class="cards">
              @for (h of s.houses; track h.id) {
                <a class="card surface" [routerLink]="['/w', slug(), 'houses', h.id]">
                  <div class="card-top">
                    <span class="eyebrow card-kind"
                      ><span class="truncate">{{ label(h.rentalMode) }}</span> ·
                      <span class="nowrap">{{ h.postcode }}</span></span
                    >
                    @if (h.overdueTasks) {
                      <span class="state bad"><i></i>{{ h.overdueTasks }} overdue</span>
                    } @else if (h.openTasks) {
                      <span class="state"><i></i>{{ h.openTasks }} open</span>
                    } @else {
                      <span class="state ok"><i></i>On track</span>
                    }
                  </div>
                  <h3>{{ h.name }}</h3>
                  <dl>
                    <div>
                      <dt class="faint">This month</dt>
                      <dd>{{ money(h.incomeMonth, currency()) }}</dd>
                    </div>
                    <div>
                      <dt class="faint">Occupancy</dt>
                      <dd>{{ percent(h.occupancyMonth) }}</dd>
                    </div>
                    <div>
                      <dt class="faint">Net, 12 months</dt>
                      <dd [class.neg]="h.net12m < 0">{{ money(h.net12m, currency()) }}</dd>
                    </div>
                    <div>
                      <dt class="faint">Yield</dt>
                      <dd>{{ percent(h.yield, 1) }}</dd>
                    </div>
                  </dl>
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
                  <a [routerLink]="['/w', slug(), 'houses', h.id]">{{ h.name }}</a>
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

  readonly workspace = input.required<WorkspaceDef>();

  protected readonly slug = computed(() => this.workspace().slug);
  protected readonly currency = computed(() => this.workspace().currency ?? 'GBP');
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

  /** One sentence on what needs the user, before any figure. */
  protected readonly verdict = computed(() => {
    const s = this.summary();
    if (!s) return '';
    const parts: string[] = [];
    if (s.overdueTasks)
      parts.push(
        `${s.overdueTasks} overdue maintenance ${s.overdueTasks === 1 ? 'task' : 'tasks'}`,
      );
    if (s.checkInsWeek)
      parts.push(
        `${s.checkInsWeek} ${s.checkInsWeek === 1 ? 'guest arrives' : 'guests arrive'} this week`,
      );
    if (s.dueSoonTasks)
      parts.push(
        `${s.dueSoonTasks} ${s.dueSoonTasks === 1 ? 'task is' : 'tasks are'} due within 2 weeks`,
      );
    if (!parts.length) return 'Nothing needs you this week.';
    const text = parts.join(', ');
    return text.charAt(0).toUpperCase() + text.slice(1) + '.';
  });

  protected readonly fields = FIELDS;
  protected readonly titles = EDITOR_TITLES;
  protected readonly label = label;
  protected readonly money = money;
  protected readonly percent = percent;
  protected readonly upcomingText = upcomingText;
  protected readonly when = when;

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', slug: this.slug() });
  }
}
