// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HomeHousesBloc } from './home-houses.bloc';
import { change, money } from './houses-model';
import { UpcomingList } from './upcoming-list';

/**
 * Home's "Your houses": arrivals this week, maintenance that needs the user, this month's income, and the next few
 * things after today. Shown only when the user has at least one active house.
 */
@Component({
  selector: 'app-home-houses',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HomeHousesBloc],
  imports: [RouterLink, UpcomingList],
  template: `
    @if (summary(); as s) {
      @if (s.houseCount > 0) {
        <section class="section" aria-labelledby="houses-title">
          <div class="section-head row">
            <div>
              <span class="eyebrow">{{ eyebrow() }}</span>
              <h2 id="houses-title" class="section-title">Your houses</h2>
            </div>
            <a class="open muted" [routerLink]="['/w', slug(), 'houses']">Open My houses →</a>
          </div>
          <div class="wrap">
            <div class="figures">
              <div>
                <span class="figure">{{ s.checkInsWeek }}</span>
                <span class="faint"
                  >{{ s.checkInsWeek === 1 ? 'arrival' : 'arrivals' }} this week</span
                >
              </div>
              <div>
                <span class="figure" [class.bad]="s.overdueTasks > 0">{{
                  s.overdueTasks || s.dueSoonTasks
                }}</span>
                <span class="faint">
                  @if (s.overdueTasks) {
                    maintenance {{ s.overdueTasks === 1 ? 'task' : 'tasks' }} overdue
                  } @else {
                    maintenance {{ s.dueSoonTasks === 1 ? 'task' : 'tasks' }} due in 2 weeks
                  }
                </span>
              </div>
              <div>
                <span class="figure">{{ money(s.incomeMonth, currency()) }}</span>
                <span class="faint">
                  income this month
                  @if (vs(); as v) {
                    ·
                    <span [class.up]="v.tone === 'ok'" [class.bad]="v.tone === 'danger'">{{
                      v.text
                    }}</span>
                    on last month
                  }
                </span>
              </div>
            </div>
            @if (next().length || !s.upcoming.length) {
              <div class="next">
                <app-upcoming-list [items]="next()" [today]="s.asOf" [slug]="slug()" />
              </div>
            }
          </div>
        </section>
      }
    }
  `,
  styles: `
    .section {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .section-head.row {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: var(--sp-4);
    }
    .section-head .eyebrow {
      display: block;
      margin-bottom: var(--sp-1);
    }
    .section-title {
      font-size: var(--fs-xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
    }
    .open {
      text-decoration: none;
      font-size: var(--fs-sm);
    }
    .open:hover {
      color: var(--fg);
    }
    .wrap {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      gap: var(--sp-6);
      padding: var(--sp-5);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
    }
    @media (max-width: 900px) {
      .wrap {
        grid-template-columns: 1fr;
      }
    }
    .figures {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .figures > div {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .figures .faint {
      font-size: var(--fs-sm);
    }
    .bad {
      color: var(--danger);
    }
    .up {
      color: var(--ok);
    }
  `,
})
export class HomeHouses {
  protected readonly bloc = inject(HomeHousesBloc);

  /** The real-estate workspace, where My houses lives. */
  readonly slug = input.required<string>();
  readonly currency = input('GBP');
  readonly eyebrow = input('Houses');

  protected readonly summary = computed(() =>
    this.bloc.available && this.bloc.summary.hasValue() ? this.bloc.summary.value() : null,
  );
  /** What comes after today: Home's "Today" already lists the rest. */
  protected readonly next = computed(() => {
    const s = this.summary();
    return s ? s.upcoming.filter((u) => !u.overdue && u.date > s.asOf) : [];
  });
  protected readonly vs = computed(() => {
    const s = this.summary();
    return s ? change(s.incomeMonth, s.incomeLastMonth) : null;
  });
  protected readonly money = money;
}
