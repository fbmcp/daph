// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { listAgents, listDashboards, listWork } from '../api/generated/functions';
import { DataService } from '../core/data';
import { LiveService } from '../core/live';
import { DAY, isoParam, newestDataEnd } from '../graphs/view';
import { workState } from '../runs/status';
import { Sparkline } from '../ui/sparkline';
import { OverviewNumbers, WorkflowCard } from './overview-numbers';
import { olderData } from '../dashboards/spec';
import { ago, BASELINE_DAYS, isOnline, workflowRows } from './attention';

const numberFormat = new Intl.NumberFormat();

/**
 * The landing page, and the top of the drill-down: is the system working (the status strip), and which workflow
 * looks unusual (one list, the most unusual first, the rest folded away). Every number compares the last 24 hours
 * with the usual day (docs/features/overview.md).
 */
@Component({
  selector: 'app-overview-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Sparkline],
  template: `
    <div class="head">
      <h1>Overview</h1>
      <p class="muted sub">The last 24 hours, compared with the usual day</p>
    </div>

    <section class="status" aria-label="System status">
      <a class="item" routerLink="/settings/agents" [title]="offlineText()">
        <span class="dot" [attr.data-tone]="agentTone()"></span>
        @if (agentCounts(); as a) {
          <span
            ><b class="data">{{ a.online }}</b> of <span class="data">{{ a.enabled }}</span> agents
            online</span
          >
        } @else {
          <span class="faint">Agents…</span>
        }
      </a>
      <a class="item" routerLink="/runs">
        <span class="dot" [attr.data-tone]="runCounts()?.running ? 'run' : 'idle'"></span>
        @if (runCounts(); as r) {
          <span
            ><b class="data">{{ r.running }}</b>
            {{ r.running === 1 ? 'run' : 'runs' }} running</span
          >
        } @else {
          <span class="faint">Runs…</span>
        }
      </a>
      <a class="item" routerLink="/runs">
        <span class="dot" [attr.data-tone]="runCounts()?.failed ? 'bad' : 'ok'"></span>
        @if (runCounts(); as r) {
          <span
            ><b class="data">{{ r.failed }}</b> failed in the last 24 hours</span
          >
        } @else {
          <span class="faint">Failed runs…</span>
        }
      </a>
      <span class="item" [title]="'The newest event the server has: ' + (newest() ?? 'none')">
        <span class="dot" [attr.data-tone]="stale() ? 'warn' : 'ok'"></span>
        <span>Newest data: {{ newestAgo() }}</span>
      </span>
    </section>

    @if (rows(); as list) {
      @if (list.length) {
        @if (older(); as o) {
          <p class="lead">
            No data in the last {{ BASELINE_DAYS + 1 }} days. The newest data is from {{ o.label }}.
            <a
              class="older"
              routerLink="/explore"
              [queryParams]="{ from: o.from, to: o.to }"
              >Explore the 7 days up to {{ o.label }} ›</a
            >
          </p>
        } @else {
          <p class="lead">{{ lead() }}</p>
        }
        <section class="panel list" aria-label="Workflows">
          @if (list.length > SEARCH_FROM) {
            <div class="list-head">
              <input
                class="input small"
                type="search"
                placeholder="Find a workflow…"
                aria-label="Find a workflow"
                [value]="query()"
                (input)="query.set($any($event.target).value)"
              />
            </div>
          }
          <ol class="rows">
            @for (r of shown(); track r.id) {
              <li [class.unusual]="r.score > 0">
                <a
                  class="main"
                  routerLink="/explore"
                  [queryParams]="{ wf: r.id, range: '24h' }"
                  [title]="r.description || 'Explore ' + r.id"
                >
                  <span class="dot" [attr.data-tone]="r.score > 0 ? 'bad' : 'idle'"></span>
                  <span class="name mono">{{ r.id }}</span>
                  <span class="num"
                    ><b class="data">{{ fmt(r.last24h) }}</b> <span class="faint">events</span></span
                  >
                  <span class="cmp">
                    @if (r.compare; as c) {
                      <span
                        class="change"
                        [class.up]="c.tone === 'up'"
                        [class.down]="c.tone === 'down'"
                        [title]="c.title + ' a day'"
                        >{{ c.label === 'new' ? 'new' : c.label + ' usual' }}</span
                      >
                    }
                  </span>
                  <app-sparkline
                    class="spark"
                    [class.bad]="r.compare?.tone === 'up'"
                    [values]="r.spark"
                  />
                  <span class="open faint" aria-hidden="true">›</span>
                </a>
                @if (r.reasons.length) {
                  <ul class="reasons">
                    @for (i of r.reasons; track i.short) {
                      <li>
                        <a
                          [routerLink]="i.link.path"
                          [queryParams]="i.link.query ?? {}"
                          [title]="i.text + ' · ' + i.why"
                          ><span class="mark" [attr.data-kind]="i.kind" aria-hidden="true">{{
                            mark(i.kind)
                          }}</span
                          >{{ i.short }}</a
                        >
                      </li>
                    }
                  </ul>
                }
              </li>
            } @empty {
              <li class="none faint">No workflow matches “{{ query() }}”.</li>
            }
          </ol>
          @if (hiddenCount(); as n) {
            <button class="more" (click)="showAll.set(true)">
              {{ n }} more {{ n === 1 ? 'workflow' : 'workflows' }} as usual
              <span class="faint">· Show</span>
            </button>
          }
        </section>
      } @else {
        <section class="panel empty-state">
          <h2>No workflows yet</h2>
          <p class="muted">A workflow says which log lines to look for. Add one to start.</p>
          <a class="btn small" routerLink="/settings/workflows">Open workflows</a>
        </section>
      }
    } @else if (error(); as e) {
      <div class="error-box">{{ e }}</div>
    } @else {
      <div class="skeleton lead-skel"></div>
      <section class="panel list">
        @for (i of [1, 2, 3]; track i) {
          <div class="skeleton row-skel"></div>
        }
      </section>
    }

    @if (dashboards(); as list) {
      <div class="section-head">
        <h2>Your dashboards</h2>
      </div>
      <div class="dashboards">
        @for (d of list; track d.id) {
          <a
            class="btn small"
            [routerLink]="['/dashboards', d.id]"
            [title]="d.mine ? '' : 'Shared by ' + d.ownerName + ', read-only'"
            >{{ d.title }}
            @if (!d.mine) {
              <span class="faint">· {{ d.ownerName }}</span>
            }
          </a>
        }
        <a class="btn small ghost" routerLink="/dashboards" [queryParams]="{ add: 1 }"
          >+ Add a tile</a
        >
      </div>
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: baseline;
      gap: 12px;
      flex-wrap: wrap;
    }
    .sub {
      margin: 0;
      font-size: 13px;
    }
    .status {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin: 16px 0;
    }
    .status .item {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      color: var(--fg-2);
      font-size: 13px;
      text-decoration: none;
    }
    .status a.item:hover {
      color: var(--fg);
      border-color: var(--line-strong);
    }
    .status b {
      font-weight: 500;
      color: var(--fg);
    }
    .dot {
      display: inline-block;
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .dot[data-tone='ok'] {
      background: var(--ok);
    }
    .dot[data-tone='bad'] {
      background: var(--danger);
    }
    .dot[data-tone='warn'] {
      background: var(--s5);
    }
    .dot[data-tone='run'] {
      background: var(--focus);
    }
    .hint {
      font-size: 12px;
      text-decoration: none;
    }
    .lead {
      margin: 8px 0 12px;
      font-size: 15px;
      color: var(--fg);
    }
    .older {
      margin-left: 4px;
      font-size: 13px;
      white-space: nowrap;
    }
    .lead-skel {
      height: 20px;
      width: 320px;
      margin: 8px 0 12px;
    }
    .list {
      overflow: hidden;
    }
    .list-head {
      padding: 10px 16px;
      border-bottom: 1px solid var(--line);
    }
    .list-head input {
      width: 220px;
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .rows > li + li {
      border-top: 1px solid var(--line);
    }
    .rows .none {
      padding: 14px 16px;
      font-size: 13px;
    }
    .main {
      display: grid;
      grid-template-columns: 8px minmax(0, 1fr) auto 96px 120px 10px;
      align-items: center;
      gap: 14px;
      padding: 12px 16px;
      color: var(--fg);
      text-decoration: none;
    }
    .main:hover,
    .reasons a:hover {
      background: var(--hover);
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
    }
    .num {
      display: inline-flex;
      justify-content: flex-end;
      gap: 4px;
      font-size: 13px;
      white-space: nowrap;
      text-align: right;
    }
    .num b {
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }
    .cmp {
      text-align: right;
    }
    .change {
      font-size: 12px;
      padding: 1px 8px;
      border-radius: 999px;
      background: var(--hover);
      color: var(--fg-2);
      white-space: nowrap;
    }
    .change.up {
      background: color-mix(in srgb, var(--danger) 10%, transparent);
      color: var(--danger);
    }
    .change.down {
      background: color-mix(in srgb, var(--ok) 10%, transparent);
      color: var(--ok);
    }
    .spark {
      height: 22px;
      color: var(--fg-3);
    }
    .spark.bad {
      color: var(--danger);
    }
    .open {
      font-size: 14px;
    }
    .reasons {
      list-style: none;
      margin: -6px 0 0;
      padding: 0 0 8px;
    }
    .reasons a {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 16px 4px 38px;
      font-size: 13px;
      color: var(--fg-2);
      text-decoration: none;
    }
    .mark {
      display: grid;
      place-items: center;
      flex: none;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      font-size: 10px;
      background: color-mix(in srgb, var(--danger) 10%, transparent);
      color: var(--danger);
    }
    .more {
      display: block;
      width: 100%;
      padding: 10px 16px;
      border: 0;
      border-top: 1px solid var(--line);
      background: none;
      color: var(--fg-2);
      font: inherit;
      font-size: 13px;
      text-align: left;
      cursor: pointer;
    }
    .more:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .row-skel {
      height: 24px;
      margin: 12px 16px;
    }
    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      margin: 24px 0 10px;
    }
    .section-head h2 {
      font-size: 15px;
    }
    .empty-state {
      padding: 16px;
    }
    .empty-state p {
      margin: 6px 0 12px;
    }
    .dashboards {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .dashboards a {
      text-decoration: none;
    }
    @media (max-width: 640px) {
      .main {
        grid-template-columns: 8px minmax(0, 1fr) auto auto;
        gap: 10px;
      }
      .spark,
      .open {
        display: none;
      }
      .reasons a {
        padding-left: 34px;
      }
    }
  `,
})
export class OverviewPage {
  private readonly data = inject(DataService);
  private readonly api = inject(Api);
  private readonly overviewNumbers = inject(OverviewNumbers);
  private readonly live = inject(LiveService);

  /** Now, in epoch seconds; moved on by refresh, so every number of one load shares it. */
  private readonly now = signal(Math.floor(Date.now() / 1000));

  private readonly agents = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.api.invoke(listAgents),
  });
  private readonly work = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.api.invoke(listWork, { PageSize: 200 }).then((p) => p.items),
  });

  /** Every workflow's events and rules: the baseline days and the last 24 hours. */
  private readonly numbers = resource({
    params: () => ({ v: this.data.version(), now: this.now() }),
    loader: ({ params }) => this.overviewNumbers.load(params.now),
  });

  protected readonly error = computed(() => {
    const e = this.numbers.error();
    return e
      ? 'The numbers could not be loaded. ' + ((e as { message?: string }).message ?? '')
      : null;
  });

  /** The cards, kept while the next load runs so a refresh does not flash skeletons. */
  protected readonly cards = signal<WorkflowCard[] | null>(null);

  /** One row per workflow, the most unusual first (overview/attention.ts, workflowRows). */
  protected readonly rows = computed(() => {
    const cards = this.cards();
    return cards ? workflowRows(cards) : null;
  });
  /** More workflows than this get a search box. */
  protected readonly SEARCH_FROM = 8;
  protected readonly query = signal('');
  protected readonly showAll = signal(false);
  /**
   * What the list shows: the unusual workflows, and the others folded away under "N more as usual". With nothing
   * unusual, the first SEARCH_FROM. A search shows every match.
   */
  protected readonly shown = computed(() => {
    const list = this.rows() ?? [];
    const q = this.query().trim().toLowerCase();
    if (q) return list.filter((r) => r.id.toLowerCase().includes(q));
    if (this.showAll()) return list;
    const unusual = list.filter((r) => r.score > 0);
    return unusual.length ? unusual : list.slice(0, this.SEARCH_FROM);
  });
  protected readonly hiddenCount = computed(() =>
    this.query().trim() ? 0 : (this.rows()?.length ?? 0) - this.shown().length,
  );
  /** One sentence that answers "is anything wrong?" before any number. */
  protected readonly lead = computed(() => {
    const list = this.rows() ?? [];
    const n = list.filter((r) => r.score > 0).length;
    if (n === 0)
      return list.length === 1
        ? 'The workflow looks as usual in the last 24 hours.'
        : `All ${list.length} workflows look as usual in the last 24 hours.`;
    if (list.length === 1) return 'The workflow looks unusual in the last 24 hours.';
    return `${n} of ${list.length} workflows look unusual in the last 24 hours.`;
  });

  protected readonly agentCounts = computed(() => {
    if (!this.agents.hasValue()) return null;
    const enabled = this.agents.value().filter((a) => !a.disabled);
    return {
      enabled: enabled.length,
      online: enabled.filter((a) => isOnline(a, this.now())).length,
    };
  });
  /** The offline agents, by name, for the status strip's tooltip. */
  protected readonly offlineText = computed(() => {
    if (!this.agents.hasValue()) return '';
    const off = this.agents
      .value()
      .filter((a) => !a.disabled && !isOnline(a, this.now()))
      .map((a) => a.displayName || a.id);
    return off.length ? `Offline: ${off.join(', ')}` : 'Every enabled agent is online';
  });
  protected readonly agentTone = computed(() => {
    const a = this.agentCounts();
    return !a ? 'idle' : a.online === a.enabled ? 'ok' : a.online === 0 ? 'bad' : 'warn';
  });

  protected readonly runCounts = computed(() => {
    if (!this.work.hasValue()) return null;
    const list = this.work.value();
    const now = this.now();
    return {
      running: list.filter((w) => w.status === 'claimed').length,
      failed: list.filter(
        (w) =>
          !!w.finishedAt &&
          Date.parse(w.finishedAt) / 1000 >= now - DAY &&
          workState(w).tone === 'bad',
      ).length,
    };
  });

  /** Where the newest data of any workflow ends, however old: the cards only read the last 15 days. */
  private readonly newestEnd = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => newestDataEnd(this.data),
  });
  protected readonly newest = computed(() => {
    const recent = this.cards()?.reduce<string | null>(
      (m, c) => (c.lastTs && (!m || c.lastTs > m) ? c.lastTs : m),
      null,
    );
    if (recent) return recent;
    const end = this.newestEnd.value();
    return end ? new Date(end * 1000).toISOString() : null;
  });
  protected readonly BASELINE_DAYS = BASELINE_DAYS;
  /**
   * When no workflow has any data in the usual days or the last 24 hours (archives of old logs), "as usual" would be
   * wrong: the page says where the newest data is instead, and links to Explore on its last 7 days.
   */
  protected readonly older = computed(() => {
    const rows = this.rows();
    if (!rows?.length || rows.some((r) => r.last24h > 0 || r.usual > 0)) return null;
    const end = this.newestEnd.value() ?? null;
    const o = olderData(end, this.now() - (BASELINE_DAYS + 1) * DAY, 7);
    if (!o) return null;
    return {
      label: o.label,
      from: isoParam(Date.parse(`${o.from}T00:00:00Z`) / 1000),
      to: isoParam(Date.parse(`${o.to}T00:00:00Z`) / 1000 + DAY),
    };
  });
  protected readonly newestAgo = computed(() =>
    this.cards() ? ago(this.newest(), this.now()) : '…',
  );
  /** No new data for an hour: worth a look, even if nothing else is wrong. */
  protected readonly stale = computed(() => {
    const n = this.newest();
    return !!this.cards() && (!n || this.now() - Date.parse(n) / 1000 > 3600);
  });

  /** Shortcuts to the user's dashboards. */
  private readonly dashboardList = resource({
    loader: () => this.api.invoke(listDashboards),
  });
  protected readonly dashboards = computed(() =>
    this.dashboardList.hasValue() ? this.dashboardList.value() : null,
  );

  constructor() {
    effect(() => {
      if (this.numbers.hasValue()) {
        const v = this.numbers.value();
        untracked(() => this.cards.set(v));
      }
    });
    // Read again when a run finishes, and every minute while the page shows.
    let seen = this.live.finished();
    effect(() => {
      const n = this.live.finished();
      if (n !== seen) untracked(() => this.refresh());
      seen = n;
    });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.refresh();
    }, 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  private refresh(): void {
    this.data.invalidate();
    this.now.set(Math.floor(Date.now() / 1000));
  }









  protected fmt(n: number): string {
    return numberFormat.format(Math.round(n));
  }

  protected mark(kind: string): string {
    return kind === 'agent' ? '⏻' : kind === 'run' ? '✕' : kind === 'slow' ? '◷' : '▲';
  }
}
