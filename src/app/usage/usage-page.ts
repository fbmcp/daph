// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { getUsage } from '../api/generated/functions';
import { relativeTime } from '../settings/format';
import { SegPill } from '../ui/seg-pill';
import { actionLabel, duration, pageLabel, placeLabel } from './labels';
import { fillDays } from './usage-days';

const RANGES = [
  { id: '7d', label: '7 days', days: 7 },
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
] as const;

/** Admins only: how long each user was active in daph, where, and what they did (docs/features/usage.md). */
@Component({
  selector: 'app-usage-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, SegPill],
  template: `
    <div class="head">
      <div>
        <h2>Usage</h2>
        <p class="muted">
          Active time in daph: the tab was visible and the user was moving, clicking, scrolling or
          typing. Page names and ids only. No text the user typed is recorded.
        </p>
      </div>
      <div class="seg" appSegPill role="tablist" aria-label="Time range">
        @for (r of ranges; track r.id) {
          <button
            role="tab"
            [class.on]="rangeId() === r.id"
            [attr.aria-selected]="rangeId() === r.id"
            (click)="go({ range: r.id })"
          >
            {{ r.label }}
          </button>
        }
      </div>
    </div>

    @if (usage.hasValue()) {
      @let u = usage.value();
      @if (selected(); as who) {
        <div class="who">
          <a routerLink="." [queryParams]="{ user: null }" queryParamsHandling="merge"
            >‹ Everyone</a
          >
          <h2>{{ who.userName }}</h2>
        </div>
      }

      <div class="kpis">
        <div class="panel kpi">
          <span class="muted">Active time</span>
          <b>{{ time(u.totalSeconds) }}</b>
        </div>
        @if (!selected()) {
          <div class="panel kpi">
            <span class="muted">Active users</span>
            <b>{{ num(u.activeUsers) }}</b>
          </div>
        }
        <div class="panel kpi">
          <span class="muted">Sessions</span>
          <b>{{ num(u.sessions) }}</b>
        </div>
        <div class="panel kpi">
          <span class="muted">Per session</span>
          <b>{{ perSession() }}</b>
        </div>
      </div>

      <section class="panel">
        <div class="panel-head">
          <h2>Active time per day</h2>
          <span class="faint">UTC days</span>
        </div>
        <div
          class="days"
          role="img"
          [attr.aria-label]="'Active time per day, ' + dayBars().length + ' days'"
        >
          @if (hasActivity()) {
            @for (d of dayBars(); track d.day) {
              <div
                class="day"
                [title]="
                  d.day + ': ' + d.time + ', ' + d.users + (d.users === 1 ? ' user' : ' users')
                "
              >
                <div class="bar" [class.none]="!d.pct" [style.height.%]="d.pct"></div>
              </div>
            }
          } @else {
            <p class="muted empty">No activity in this range.</p>
          }
        </div>
      </section>

      @if (!selected()) {
        <section class="panel">
          <div class="panel-head">
            <h2>Users</h2>
            <span class="faint">Pick one to see where their time went</span>
          </div>
          <table class="table">
            <thead>
              <tr>
                <th>User</th>
                <th class="num">Active time</th>
                <th class="num">Sessions</th>
                <th class="num">Actions</th>
                <th>Most time on</th>
                <th>Last seen</th>
              </tr>
            </thead>
            <tbody>
              @for (r of u.users; track r.userId) {
                <tr
                  class="clickable"
                  tabindex="0"
                  (click)="go({ user: r.userId })"
                  (keydown.enter)="go({ user: r.userId })"
                >
                  <td class="mono">{{ r.userName }}</td>
                  <td class="num">{{ time(r.seconds) }}</td>
                  <td class="num">{{ num(r.sessions) }}</td>
                  <td class="num">{{ num(r.actions) }}</td>
                  <td>{{ r.topPage ? pageLabel(r.topPage) : '—' }}</td>
                  <td class="faint">{{ ago(r.lastSeen) }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="muted">Nobody was active in this range.</td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      }

      <div class="two">
        <section class="panel">
          <div class="panel-head">
            <h2>Where the time went</h2>
          </div>
          <table class="table">
            <thead>
              <tr>
                <th>Page</th>
                <th class="share"></th>
                <th class="num">Time</th>
                @if (!selected()) {
                  <th class="num">Users</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (p of pageRows(); track p.key) {
                <tr>
                  <td>{{ p.label }}</td>
                  <td class="share"><div class="share-bar" [style.width.%]="p.pct"></div></td>
                  <td class="num">{{ p.time }}</td>
                  @if (!selected()) {
                    <td class="num">{{ p.users }}</td>
                  }
                </tr>
              } @empty {
                <tr>
                  <td [attr.colspan]="selected() ? 3 : 4" class="muted">Nothing yet.</td>
                </tr>
              }
            </tbody>
          </table>
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2>What they did</h2>
          </div>
          <table class="table">
            <thead>
              <tr>
                <th>Action</th>
                <th>On</th>
                <th class="num">Times</th>
                @if (!selected()) {
                  <th class="num">Users</th>
                }
              </tr>
            </thead>
            <tbody>
              @for (a of u.actions; track a.name + '|' + a.target) {
                <tr>
                  <td>{{ label(a.name) }}</td>
                  <td class="mono faint">{{ a.target || '' }}</td>
                  <td class="num">{{ num(a.count) }}</td>
                  @if (!selected()) {
                    <td class="num">{{ num(a.users) }}</td>
                  }
                </tr>
              } @empty {
                <tr>
                  <td [attr.colspan]="selected() ? 3 : 4" class="muted">Nothing yet.</td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      </div>

      @if (selected() && u.recentSessions.length) {
        <section class="panel">
          <div class="panel-head">
            <h2>Recent sessions</h2>
            <span class="faint">One session is one browser tab, from open to close</span>
          </div>
          <table class="table">
            <thead>
              <tr>
                <th>Started</th>
                <th class="num">Active time</th>
                <th class="num">Pages</th>
                <th class="num">Actions</th>
                <th>Span</th>
              </tr>
            </thead>
            <tbody>
              @for (s of u.recentSessions; track s.sessionId) {
                <tr>
                  <td>{{ started(s.start) }}</td>
                  <td class="num">{{ time(s.seconds) }}</td>
                  <td class="num">{{ num(s.pages) }}</td>
                  <td class="num">{{ num(s.actions) }}</td>
                  <td class="faint">{{ span(s.start, s.end) }}</td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      }
    } @else if (usage.error()) {
      <div class="error-box">The usage could not be loaded.</div>
    } @else {
      <div class="skeleton" style="height: 320px"></div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .head p {
      max-width: 62ch;
      margin-top: 4px;
    }
    .who {
      display: flex;
      align-items: baseline;
      gap: 12px;
    }
    .who a {
      color: var(--fg-2);
      text-decoration: none;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: 12px;
    }
    .kpi {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 14px 16px;
    }
    .kpi b {
      font-size: 24px;
      font-weight: 500;
      letter-spacing: -0.02em;
    }
    .days {
      display: flex;
      align-items: flex-end;
      gap: 3px;
      height: 140px;
      padding: 16px;
    }
    .day {
      flex: 1;
      min-width: 2px;
      height: 100%;
      display: flex;
      align-items: flex-end;
    }
    .bar {
      width: 100%;
      min-height: 2px;
      border-radius: 2px 2px 0 0;
      background: var(--accent);
    }
    /* A day without activity: a faint stub, so the days still read as a row. */
    .bar.none {
      background: var(--line);
    }
    .empty {
      margin: auto;
    }
    .two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
    }
    @media (max-width: 1000px) {
      .two {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    th.num {
      text-align: right;
    }
    .share {
      width: 30%;
    }
    .share-bar {
      height: 6px;
      border-radius: 3px;
      background: var(--accent);
      opacity: 0.75;
    }
  `,
})
export class UsagePage {
  private readonly api = inject(Api);
  private readonly router = inject(Router);

  /** URL parameters: the range preset and the user picked. */
  readonly range = input<string>();
  readonly user = input<string>();

  protected readonly ranges = RANGES;
  protected readonly rangeId = computed(
    () => RANGES.find((r) => r.id === this.range())?.id ?? '30d',
  );

  protected readonly usage = resource({
    params: () => ({ range: this.rangeId(), user: this.user() }),
    loader: ({ params }) => {
      const days = RANGES.find((r) => r.id === params.range)!.days;
      const to = new Date();
      const from = new Date(to.getTime() - days * 86_400_000);
      return this.api.invoke(getUsage, {
        From: from.toISOString(),
        To: to.toISOString(),
        UserId: params.user,
      });
    },
  });

  /** The user whose usage is shown, when one is picked. */
  protected readonly selected = computed(() => {
    const id = this.user();
    if (!id || !this.usage.hasValue()) return null;
    return this.usage.value().users.find((u) => u.userId === id) ?? { userName: id };
  });

  protected readonly perSession = computed(() => {
    if (!this.usage.hasValue()) return '—';
    const u = this.usage.value();
    return Number(u.sessions) ? duration(Number(u.totalSeconds) / Number(u.sessions)) : '—';
  });

  protected readonly dayBars = computed(() => {
    if (!this.usage.hasValue()) return [];
    const range = RANGES.find((r) => r.id === this.rangeId())!.days;
    const days = fillDays(this.usage.value().days, range, Date.now());
    const max = Math.max(1, ...days.map((d) => d.seconds));
    return days.map((d) => ({
      day: d.day,
      pct: (d.seconds / max) * 100,
      time: duration(d.seconds),
      users: d.users,
    }));
  });

  protected readonly hasActivity = computed(() => this.dayBars().some((d) => d.pct > 0));

  protected readonly pageRows = computed(() => {
    if (!this.usage.hasValue()) return [];
    const pages = this.usage.value().pages;
    const max = Math.max(1, ...pages.map((p) => Number(p.seconds)));
    return pages.map((p) => ({
      key: p.page + '|' + p.section,
      label: placeLabel(p.page, p.section),
      pct: (Number(p.seconds) / max) * 100,
      time: duration(Number(p.seconds)),
      users: Number(p.users),
    }));
  });

  protected readonly pageLabel = pageLabel;
  protected readonly label = actionLabel;
  protected readonly ago = (iso: string) => relativeTime(iso);
  protected time(s: number | string): string {
    return duration(Number(s));
  }
  protected num(n: number | string): number {
    return Number(n);
  }
  protected started(iso: string): string {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  protected span(start: string, end: string): string {
    return duration((Date.parse(end) - Date.parse(start)) / 1000);
  }

  protected go(queryParams: Record<string, string | null>): void {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge' });
  }
}
