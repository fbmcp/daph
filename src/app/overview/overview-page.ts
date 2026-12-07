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
import { listAgents, listWork } from '../api/generated/functions';
import { DataService } from '../core/data';
import { DataClock, last24hName } from '../core/data-clock';
import { LiveService } from '../core/live';
import { DAY, isoParam, newestDataEnd } from '../graphs/view';
import { workState } from '../runs/status';
import { Sparkline } from '../ui/sparkline';
import { OverviewNumbers, WorkflowCard } from './overview-numbers';
import { olderData } from '../dashboards/spec';
import {
  AttentionKind,
  ago,
  BASELINE_DAYS,
  compareToUsual,
  isOnline,
  workflowRows,
} from './attention';

const numberFormat = new Intl.NumberFormat();
const compactFormat = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/**
 * The landing page, and the top of the drill-down: one sentence that answers "is anything wrong?", the system's
 * numbers as cards, the workflows that need a look (each with what changed), and a table of the rest. Every number compares the last 24 hours
 * with the usual day (docs/features/overview.md).
 */
@Component({
  selector: 'app-overview-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Sparkline],
  template: `
    <header class="head">
      <h1>Overview</h1>
      <p class="muted sub">
        {{ windowTitle() }}, compared with the usual day: the average of the
        {{ BASELINE_DAYS }} days before.
      </p>
    </header>

    @if (rows(); as list) {
      @if (list.length) {
        <section class="verdict" [attr.data-tone]="verdictTone()" aria-live="polite">
          <span class="verdict-icon" aria-hidden="true">
            @switch (verdictTone()) {
              @case ('bad') {
                <svg viewBox="0 0 20 20"><path d="M10 6v5M10 14h.01" /></svg>
              }
              @case ('idle') {
                <svg viewBox="0 0 20 20"><path d="M10 6v4l3 2" /></svg>
              }
              @default {
                <svg viewBox="0 0 20 20"><path d="m6 10.5 2.5 2.5L14 7.5" /></svg>
              }
            }
          </span>
          <div class="verdict-text">
            @if (older(); as o) {
              <p class="verdict-title">No data in the last {{ BASELINE_DAYS + 1 }} days</p>
              <p class="verdict-sub">
                The newest data is from {{ o.label }}.
                <a routerLink="/explore" [queryParams]="{ from: o.from, to: o.to }"
                  >Explore the 7 days up to {{ o.label }} ›</a
                >
              </p>
            } @else {
              <p class="verdict-title">{{ lead() }}</p>
              <p class="verdict-sub">
                @if (unusual().length) {
                  Each one below says what changed. Click a line to see it in Explore.
                } @else {
                  Nothing needs a look right now. Click a workflow to explore it.
                }
              </p>
            }
          </div>
        </section>
      }
    } @else if (!error()) {
      <div class="skeleton verdict-skel"></div>
    }

    <section class="kpis" aria-label="System status">
      <a
        class="kpi"
        routerLink="/explore"
        [queryParams]="{ range: '24h' }"
        title="Every workflow's events in {{ windowName() }}"
      >
        <span class="kpi-label">Events · latest 24 hours</span>
        @if (totals(); as t) {
          <span class="kpi-value data">{{ compactFmt(t.last24h) }}</span>
          <span class="kpi-sub">
            @if (t.compare; as c) {
              <span
                class="change"
                [class.up]="c.tone === 'up'"
                [class.down]="c.tone === 'down'"
                [title]="c.title"
                >{{ c.label === 'new' ? 'new' : c.label + ' usual' }}</span
              >
            }
            <span class="faint">usually {{ compactFmt(t.usual) }}</span>
          </span>
        } @else {
          <span class="skeleton kpi-skel"></span>
        }
      </a>
      <a class="kpi" routerLink="/settings/agents" [title]="offlineText()">
        <span class="kpi-label"
          ><span class="dot" [attr.data-tone]="agentTone()"></span>Agents online</span
        >
        @if (agentCounts(); as a) {
          <span class="kpi-value data"
            >{{ a.online }}<span class="of">/{{ a.enabled }}</span></span
          >
          <span class="kpi-sub" [class.warn]="a.online < a.enabled">
            {{ a.online === a.enabled ? 'All online' : offlineShort() }}
          </span>
        } @else {
          <span class="skeleton kpi-skel"></span>
        }
      </a>
      <a class="kpi" routerLink="/runs">
        <span class="kpi-label"
          ><span class="dot" [attr.data-tone]="runCounts()?.failed ? 'bad' : 'ok'"></span>Failed
          runs · last 24 hours</span
        >
        @if (runCounts(); as r) {
          <span class="kpi-value data">{{ r.failed }}</span>
          <span class="kpi-sub"
            >{{ r.running }} {{ r.running === 1 ? 'run' : 'runs' }} running now</span
          >
        } @else {
          <span class="skeleton kpi-skel"></span>
        }
      </a>
      <div class="kpi" [title]="'The newest event the server has: ' + (newest() ?? 'none')">
        <span class="kpi-label"
          ><span class="dot" [attr.data-tone]="stale() ? 'warn' : 'ok'"></span>Newest data</span
        >
        <span class="kpi-value">{{ newestAgo() }}</span>
        <span class="kpi-sub" [class.warn]="stale()">
          {{ stale() ? 'No new data for over an hour' : 'Data is arriving' }}
        </span>
      </div>
    </section>

    @if (rows(); as list) {
      @if (list.length) {
        @if (list.length > SEARCH_FROM) {
          <div class="search">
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

        @if (unusual().length) {
          <section class="block" aria-label="Workflows that need a look">
            <h2 class="block-head">
              Needs a look <span class="count">{{ unusual().length }}</span>
            </h2>
            <div class="cards">
              @for (r of unusual(); track r.id) {
                <article class="wf-card">
                  <a
                    class="wf-top"
                    routerLink="/explore"
                    [queryParams]="{ wf: r.id, range: '24h' }"
                    [title]="'Explore ' + r.id + ', ' + windowName()"
                  >
                    <span class="wf-name">
                      <span class="mono name">{{ r.id }}</span>
                      @if (r.description) {
                        <span class="faint desc">{{ r.description }}</span>
                      }
                    </span>
                    <span class="wf-num">
                      <b class="data">{{ fmt(r.last24h) }}</b>
                      <span class="faint">events</span>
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
                  </a>
                  <div class="wf-spark" [class.bad]="r.compare?.tone === 'up'">
                    <app-sparkline [values]="r.spark" />
                    <span class="faint axis"
                      ><span>{{ BASELINE_DAYS }} days ago</span><span>latest 24 h</span></span
                    >
                  </div>
                  <ul class="signals">
                    @for (i of r.reasons; track i.short) {
                      <li>
                        <a
                          [routerLink]="i.link.path"
                          [queryParams]="i.link.query ?? {}"
                          [title]="i.text + ' · ' + i.why"
                        >
                          <span class="tag" [attr.data-kind]="i.kind">{{ kindName(i.kind) }}</span>
                          <span class="sig-text">{{ i.short }}</span>
                          <span class="open faint" aria-hidden="true">›</span>
                        </a>
                      </li>
                    }
                  </ul>
                </article>
              }
            </div>
          </section>
        }

        <section class="block" aria-label="Workflows as usual">
          <h2 class="block-head">
            {{ unusual().length ? 'As usual' : 'Workflows' }}
            <span class="count">{{ usual().length }}</span>
          </h2>
          @if (usual().length) {
            <div class="panel table">
              <div class="tr th" aria-hidden="true">
                <span>Workflow</span>
                <span class="r">Events · 24 h</span>
                <span class="r">Against usual</span>
                <span class="trend">Last {{ BASELINE_DAYS + 1 }} days</span>
                <span></span>
              </div>
              @for (r of usualShown(); track r.id) {
                <a
                  class="tr"
                  routerLink="/explore"
                  [queryParams]="{ wf: r.id, range: '24h' }"
                  [title]="r.description || 'Explore ' + r.id"
                >
                  <span class="mono name">{{ r.id }}</span>
                  <span class="r data">{{ fmt(r.last24h) }}</span>
                  <span class="r">
                    @if (r.compare; as c) {
                      <span
                        class="change"
                        [class.up]="c.tone === 'up'"
                        [class.down]="c.tone === 'down'"
                        [title]="c.title + ' a day'"
                        >{{ c.label === 'new' ? 'new' : c.label }}</span
                      >
                    } @else {
                      <span class="faint">—</span>
                    }
                  </span>
                  <app-sparkline class="trend spark" [values]="r.spark" />
                  <span class="open faint" aria-hidden="true">›</span>
                </a>
              }
              @if (hiddenCount(); as n) {
                <button class="more" (click)="showAll.set(true)">
                  Show {{ n }} more {{ n === 1 ? 'workflow' : 'workflows' }}
                </button>
              }
            </div>
          } @else {
            <p class="faint none">
              {{
                query().trim()
                  ? 'No workflow matches “' + query() + '”.'
                  : 'None: every workflow needs a look.'
              }}
            </p>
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
      <section class="block">
        <div class="panel table">
          @for (i of [1, 2, 3]; track i) {
            <div class="skeleton row-skel"></div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .head h1 {
      margin: 0;
    }
    .sub {
      margin: 4px 0 0;
      font-size: 13px;
    }
    .verdict {
      display: flex;
      align-items: flex-start;
      gap: 14px;
      margin: 20px 0 16px;
      padding: 16px 18px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      --tone: var(--ok);
    }
    .verdict[data-tone='bad'] {
      --tone: var(--danger);
      border-color: color-mix(in srgb, var(--danger) 35%, var(--line));
      background: color-mix(in srgb, var(--danger) 5%, var(--surface));
    }
    .verdict[data-tone='idle'] {
      --tone: var(--fg-3);
    }
    .verdict-icon {
      display: grid;
      place-items: center;
      flex: none;
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--tone) 14%, transparent);
      color: var(--tone);
    }
    .verdict-icon svg {
      width: 20px;
      height: 20px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .verdict-title {
      margin: 0;
      font-size: 16px;
      font-weight: 500;
      color: var(--fg);
    }
    .verdict-sub {
      margin: 2px 0 0;
      font-size: 13px;
      color: var(--fg-2);
    }
    .verdict-skel {
      height: 66px;
      margin: 20px 0 16px;
      border-radius: var(--r-lg);
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 28px;
    }
    .kpi {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
      padding: 14px 16px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      color: var(--fg);
      text-decoration: none;
      box-shadow: var(--shadow-card);
    }
    a.kpi:hover {
      border-color: var(--line-strong);
    }
    .kpi-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--fg-2);
    }
    .kpi-value {
      font-size: 24px;
      font-weight: 500;
      line-height: 1.2;
      font-variant-numeric: tabular-nums;
    }
    .kpi-value .of {
      font-size: 16px;
      color: var(--fg-3);
    }
    .kpi-sub {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: var(--fg-2);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .kpi-sub.bad {
      color: var(--danger);
    }
    .kpi-sub.warn {
      color: var(--s5);
    }
    .kpi-skel {
      height: 44px;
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
    .search {
      margin: -12px 0 16px;
    }
    .search input {
      width: 240px;
      max-width: 100%;
    }
    .block {
      margin-bottom: 28px;
    }
    .block-head {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0 0 10px;
      font-size: 15px;
      font-weight: 500;
    }
    .count {
      padding: 0 7px;
      border-radius: 999px;
      background: var(--hover);
      color: var(--fg-2);
      font-size: 12px;
      font-weight: 400;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
      gap: 12px;
    }
    .wf-card {
      display: flex;
      flex-direction: column;
      min-width: 0;
      border: 1px solid var(--line);
      border-left: 3px solid var(--danger);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-card);
      overflow: hidden;
    }
    .wf-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px 6px;
      color: var(--fg);
      text-decoration: none;
    }
    .wf-top:hover .name {
      text-decoration: underline;
    }
    .wf-name {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 500;
    }
    .desc {
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .wf-num {
      display: inline-flex;
      align-items: baseline;
      gap: 6px;
      flex: none;
      font-size: 13px;
      white-space: nowrap;
    }
    .wf-num b {
      font-size: 18px;
      font-weight: 500;
    }
    .wf-spark {
      padding: 4px 16px 8px;
      color: var(--fg-3);
    }
    .wf-spark.bad {
      color: var(--danger);
    }
    .wf-spark app-sparkline {
      height: 36px;
    }
    .axis {
      display: flex;
      justify-content: space-between;
      margin-top: 2px;
      font-size: 11px;
    }
    .signals {
      list-style: none;
      margin: 0;
      padding: 4px 0;
      border-top: 1px solid var(--line);
    }
    .signals a {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 7px 16px;
      font-size: 13px;
      color: var(--fg);
      text-decoration: none;
    }
    .signals a:hover {
      background: var(--hover);
    }
    .sig-text {
      flex: 1;
      min-width: 0;
    }
    .tag {
      flex: none;
      min-width: 64px;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: 11px;
      text-align: center;
      background: color-mix(in srgb, var(--danger) 10%, transparent);
      color: var(--danger);
    }
    .tag[data-kind='slow'] {
      background: color-mix(in srgb, var(--s5) 16%, transparent);
      color: var(--s5);
    }
    .tag[data-kind='terminal'] {
      background: color-mix(in srgb, var(--s2) 14%, transparent);
      color: var(--s2);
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
    .table {
      overflow: hidden;
    }
    .tr {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 120px 110px 160px 12px;
      align-items: center;
      gap: 16px;
      padding: 11px 16px;
      color: var(--fg);
      text-decoration: none;
    }
    .tr + .tr {
      border-top: 1px solid var(--line);
    }
    a.tr:hover {
      background: var(--hover);
    }
    .th {
      padding-top: 9px;
      padding-bottom: 9px;
      font-size: 12px;
      color: var(--fg-3);
      background: color-mix(in srgb, var(--hover) 50%, transparent);
    }
    .r {
      text-align: right;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }
    .spark {
      height: 22px;
      color: var(--fg-3);
    }
    .open {
      font-size: 14px;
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
    .none {
      margin: 0;
      font-size: 13px;
    }
    .row-skel {
      height: 24px;
      margin: 12px 16px;
    }
    .empty-state {
      padding: 16px;
    }
    .empty-state p {
      margin: 6px 0 12px;
    }
    @media (max-width: 900px) {
      .kpis {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    @media (max-width: 640px) {
      .tr {
        grid-template-columns: minmax(0, 1fr) auto auto;
        gap: 10px;
      }
      .trend,
      .tr .open {
        display: none;
      }
      .cards {
        grid-template-columns: minmax(0, 1fr);
      }
      .wf-top {
        flex-direction: column;
      }
    }
  `,
})
export class OverviewPage {
  private readonly data = inject(DataService);
  private readonly api = inject(Api);
  private readonly overviewNumbers = inject(OverviewNumbers);
  private readonly clock = inject(DataClock);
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
    // Counted back from the newest data, so old logs still compare with their own usual day.
    params: () => ({ v: this.data.version(), at: this.clock.at(this.now()) }),
    loader: ({ params }) => this.overviewNumbers.load(params.at),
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
  /** The rows a search leaves; all without one. */
  private readonly matching = computed(() => {
    const list = this.rows() ?? [];
    const q = this.query().trim().toLowerCase();
    return q ? list.filter((r) => r.id.toLowerCase().includes(q)) : list;
  });
  /** The workflows that need a look, the most unusual first: each a card with what changed. */
  protected readonly unusual = computed(() => this.matching().filter((r) => r.score > 0));
  /** The rest, as a table: the first SEARCH_FROM, then "Show N more". A search shows every match. */
  protected readonly usual = computed(() => this.matching().filter((r) => r.score === 0));
  protected readonly usualShown = computed(() =>
    this.showAll() || this.query().trim() ? this.usual() : this.usual().slice(0, this.SEARCH_FROM),
  );
  protected readonly hiddenCount = computed(() => this.usual().length - this.usualShown().length);
  /** The verdict's color: red with anything unusual, grey for old data only, green otherwise. */
  protected readonly verdictTone = computed(() =>
    this.older() ? 'idle' : (this.rows() ?? []).some((r) => r.score > 0) ? 'bad' : 'ok',
  );
  /** Every workflow's events in the last 24 hours, against the usual day. */
  protected readonly totals = computed(() => {
    const rows = this.rows();
    if (!rows) return null;
    const last24h = rows.reduce((a, r) => a + r.last24h, 0);
    const usual = rows.reduce((a, r) => a + r.usual, 0);
    return { last24h, usual, compare: compareToUsual(last24h, usual) };
  });
  /**
   * The 24 hours the numbers cover: "the last 24 hours", or, when the newest data is older, the 24 hours up to it
   * ("the 24 hours up to 31 Dec 2025").
   */
  protected readonly windowName = computed(() =>
    last24hName(this.clock.at(this.now()), this.now()),
  );
  protected readonly windowTitle = computed(() => {
    const w = this.windowName();
    return w.charAt(0).toUpperCase() + w.slice(1);
  });
  /** One sentence that answers "is anything wrong?" before any number. */
  protected readonly lead = computed(() => {
    const list = this.rows() ?? [];
    const n = list.filter((r) => r.score > 0).length;
    const w = this.windowName();
    if (n === 0)
      return list.length === 1
        ? `The workflow looks as usual in ${w}.`
        : `All ${list.length} workflows look as usual in ${w}.`;
    if (list.length === 1) return `The workflow looks unusual in ${w}.`;
    return `${n} of ${list.length} workflows look unusual in ${w}.`;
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
  /** "Offline: agent-2", or "3 offline" when the names would not fit. */
  protected readonly offlineShort = computed(() => {
    const a = this.agentCounts();
    if (!a) return '';
    const n = a.enabled - a.online;
    const text = this.offlineText();
    return text.length <= 32 ? text : `${n} offline`;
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
    const o = olderData(end, this.clock.at(this.now()) - (BASELINE_DAYS + 1) * DAY, 7);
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

  protected compactFmt(n: number): string {
    return compactFormat.format(Math.round(n));
  }

  /** A signal's kind, as the tag before it. */
  protected kindName(kind: AttentionKind): string {
    switch (kind) {
      case 'events':
        return 'Events';
      case 'terminal':
        return 'Source';
      case 'failures':
        return 'Failures';
      case 'slow':
        return 'Slow';
      case 'agent':
        return 'Agent';
      default:
        return 'Run';
    }
  }
}
