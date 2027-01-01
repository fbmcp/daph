// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Access } from '../core/access';
import { firstName, greeting } from '../workspaces/home-model';
import { homeFigures, messagesNeed, needLink, needQuery, needs, nextWeek } from './home';
import { firstTab, houseState, lateRents, verdict } from './summary';
import { label, wholeMoney } from './words';
import { HousesHomeBloc } from './houses-home.bloc';
import { UpcomingList } from './upcoming-list';

/** How many things that need the user are listed before "Show all". */
const FIRST_NEEDS = 5;

/**
 * Home of a portal for the user's own houses: what needs them, the money, the next days and each house. Nothing here
 * is about the market or about how data gets in.
 */
@Component({
  selector: 'app-houses-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HousesHomeBloc],
  imports: [RouterLink, UpcomingList],
  template: `
    <div class="dash">
      <header>
        <span class="eyebrow">{{ today }}</span>
        <h1>{{ hello() }}</h1>
        @if (summary(); as s) {
          @if (s.houseCount) {
            <p class="page-lead">{{ verdict(s) }}</p>
          }
        }
      </header>

      @if (bloc.summaries.error()) {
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
      } @else if (!summary()) {
        <div class="skeleton" style="height: 120px"></div>
        <div class="skeleton" style="height: 240px"></div>
      } @else if (summary(); as s) {
        @if (!s.houseCount) {
          <section class="surface first">
            <h2>Add your first house</h2>
            <p class="muted">
              Its guests, tenants, tasks and money then show here, with what needs you first.
            </p>
            <a class="btn primary" routerLink="/houses" [queryParams]="{ add: 1 }">+ Add a house</a>
          </section>
        } @else {
          @if (bloc.state().message; as m) {
            <p class="said" [class.bad]="!m.ok" role="status">
              {{ m.text }}
              @if (m.ok) {
                <a routerLink="/tasks">See your tasks</a>
              }
            </p>
          }
          @if (needs().length) {
            <section class="block" aria-labelledby="needs-title">
              <div class="block-head">
                <h2 id="needs-title">Needs you</h2>
              </div>
              <ul class="surface needs">
                @for (n of shownNeeds(); track n.id) {
                  <li>
                    <span class="dot" aria-hidden="true"></span>
                    <span class="what">
                      <span>{{ n.text }}</span>
                      <span class="faint"
                        >{{ n.houseName }}
                        @if (n.since) {
                          · {{ n.since }}
                        }
                      </span>
                    </span>
                    <a
                      class="btn small"
                      [routerLink]="needLink(n)"
                      [queryParams]="needQuery(n)"
                      [attr.aria-label]="n.action + ': ' + n.text + ', ' + n.houseName"
                      >{{ n.action }}</a
                    >
                    @if (n.topic) {
                      <button
                        type="button"
                        class="btn ghost small make"
                        [disabled]="!!bloc.state().making"
                        [attr.aria-label]="'Create a task: ' + n.text + ', ' + n.houseName"
                        (click)="bloc.add({ type: 'taskPressed', need: n })"
                      >
                        {{ bloc.state().making === n.id ? 'Saving…' : 'Create a task' }}
                      </button>
                    }
                  </li>
                }
                @if (needs().length > shownNeeds().length) {
                  <li class="more">
                    <button
                      type="button"
                      class="btn ghost small"
                      (click)="bloc.add({ type: 'allNeedsPressed' })"
                    >
                      Show all {{ needs().length }}
                    </button>
                  </li>
                }
              </ul>
            </section>
          }

          <section class="figures surface" aria-label="Your houses in numbers">
            @for (f of figures(); track f.id) {
              <div class="cell" [attr.data-id]="f.id">
                <span class="label muted">{{ f.label }}</span>
                @for (l of f.lines; track $index) {
                  <div class="line">
                    <span class="value" [class.bad]="l.tone === 'danger' && f.id === 'profit'">{{
                      l.value
                    }}</span>
                    @if (l.note) {
                      <span
                        class="faint note"
                        [class.up]="l.tone === 'ok'"
                        [class.bad]="l.tone === 'danger' && f.id === 'income'"
                        >{{ l.note }}</span
                      >
                    }
                  </div>
                }
              </div>
            }
          </section>

          <section class="block" aria-labelledby="week-title">
            <div class="block-head">
              <h2 id="week-title">Next 7 days</h2>
              <a class="btn ghost small" routerLink="/calendar">Open the calendar</a>
            </div>
            <div class="surface">
              <app-upcoming-list
                [items]="week()"
                [today]="s.asOf"
                [limit]="8"
                more="more this week"
                empty="No arrivals, departures, rents or tasks in the next 7 days."
              />
            </div>
          </section>

          <section class="block" aria-labelledby="houses-title">
            <div class="block-head">
              <h2 id="houses-title">Your houses</h2>
              <a class="btn ghost small" routerLink="/houses">See all figures</a>
            </div>
            <div class="cards">
              @for (h of s.houses; track h.id) {
                @let state = houseState(h, lateRents().get(h.id) ?? 0);
                <a
                  class="card surface"
                  [routerLink]="['/houses', h.id]"
                  [queryParams]="{ tab: firstTab(h) }"
                >
                  <div class="card-top">
                    <span class="eyebrow">{{ label(h.rentalMode) }}</span>
                    <span
                      class="state"
                      [class.ok]="state.tone === 'ok'"
                      [class.bad]="state.tone === 'bad'"
                      ><i></i>{{ state.text }}</span
                    >
                  </div>
                  <h3>{{ h.name }}</h3>
                  @if (bloc.now().get(h.id); as who) {
                    <p class="who">
                      {{ who.now }}
                      @if (who.next) {
                        <span class="faint">{{ who.next }}</span>
                      }
                    </p>
                  }
                  <p class="income">
                    <span class="faint">This month</span>
                    <strong>{{ wholeMoney(h.incomeMonth, h.currency) }}</strong>
                  </p>
                </a>
              }
            </div>
          </section>
        }
      }
    </div>
  `,
  styles: `
    header h1 {
      margin-top: var(--sp-2);
      font-size: var(--fs-3xl);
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
    .needs {
      list-style: none;
      margin: 0;
      padding-block: var(--sp-2);
    }
    .needs li {
      display: grid;
      grid-template-columns: 8px minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-2) 0;
      border-bottom: 1px solid var(--line);
    }
    .needs .make {
      grid-column: 3;
    }
    .said {
      margin: 0;
    }
    .needs li:last-child {
      border-bottom: 0;
    }
    .needs li.more {
      display: block;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--danger);
    }
    .what {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 2px var(--sp-3);
      min-width: 0;
    }
    .what .faint {
      font-size: var(--fs-sm);
    }
    .figures {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: var(--sp-5);
    }
    @media (max-width: 900px) {
      .figures {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .cell {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      min-width: 0;
    }
    .label {
      font-size: var(--fs-sm);
    }
    .line {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .value {
      font-size: var(--fs-2xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }
    @media (max-width: 640px) {
      .value {
        font-size: var(--fs-xl);
      }
    }
    .note {
      font-size: var(--fs-xs);
    }
    .up {
      color: var(--ok);
    }
    .bad {
      color: var(--danger);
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
    .state {
      display: inline-flex;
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
    .who {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin: 0;
    }
    .who .faint {
      font-size: var(--fs-sm);
    }
    .income {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin: auto 0 0;
      font-variant-numeric: tabular-nums;
    }
    .income .faint {
      font-size: var(--fs-xs);
    }
  `,
})
export class HousesHome {
  protected readonly bloc = inject(HousesHomeBloc);
  private readonly access = inject(Access);

  protected readonly today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  protected readonly hello = computed(() => {
    const name = firstName(this.access.userName());
    const hello = greeting(new Date().getHours());
    return name ? `${hello}, ${name}` : hello;
  });

  protected readonly summary = this.bloc.summary;
  protected readonly needs = computed(() => {
    const s = this.summary();
    const guests = messagesNeed(this.bloc.waitingGuests(), this.bloc.urgentGuests());
    return s ? [...(guests ? [guests] : []), ...needs(s)] : [];
  });
  /** One more than the first few is shown at once: a button for a single line would be as long as the line. */
  protected readonly shownNeeds = computed(() =>
    this.bloc.state().allNeeds || this.needs().length <= FIRST_NEEDS + 1
      ? this.needs()
      : this.needs().slice(0, FIRST_NEEDS),
  );
  protected readonly figures = computed(() =>
    this.bloc.summaries.hasValue()
      ? homeFigures(
          this.bloc.summaries.value(),
          this.bloc.rents.hasValue() ? (this.bloc.rents.value() ?? null) : null,
        )
      : [],
  );
  protected readonly week = computed(() => {
    const s = this.summary();
    return s ? nextWeek(s) : [];
  });
  protected readonly lateRents = computed(() => {
    const s = this.summary();
    return s ? lateRents(s) : new Map<string, number>();
  });

  protected readonly needLink = needLink;
  protected readonly needQuery = needQuery;
  protected readonly verdict = verdict;
  protected readonly houseState = houseState;
  protected readonly firstTab = firstTab;
  protected readonly label = label;
  protected readonly wholeMoney = wholeMoney;
}
