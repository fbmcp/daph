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
import { listAgents, listMeasureChanges, listWork } from '../api/generated/functions';
import { DataService } from '../core/data';
import { DataClock, last24hName } from '../core/data-clock';
import { LiveService } from '../core/live';
import { DAY, isoParam, newestDataEnd } from '../graphs/view';
import { workState } from '../runs/status';
import { FleetSpark } from '../fleet/fleet-spark';
import { OverviewNumbers, WorkflowCard } from './overview-numbers';
import { datasetHeadline, exportSignals, mainMeasure, peerSignals } from './datasets';
import type { MeasureTotalDto } from '../api/generated/models';
import { olderData } from '../dashboards/spec';
import {
  AttentionItem,
  AttentionKind,
  ago,
  BASELINE_DAYS,
  compareToUsual,
  isOnline,
  workflowRows,
  WorkflowRow,
} from './attention';

const numberFormat = new Intl.NumberFormat();
const compactFormat = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** One workflow on the Overview, whatever it holds: events, or a dataset read as it is. */
interface Entry {
  id: string;
  description: string | null;
  /** "Events", or the dataset's shape ("Snapshot · Records"). */
  kind: string;
  /** What needs a look about it, worst first. Empty when nothing does. */
  signals: AttentionItem[];
  /** Sort order: the worst signal's score. 0 when nothing needs a look. */
  score: number;
  /** Its size now: events in the last 24 hours, or how many rows. */
  now: string;
  /** A second number for a dataset, such as its average. */
  extra: string;
  /** Explore's query parameters for this workflow. */
  link: Record<string, string>;
  /** Present for events: the usual day and the days' bars. */
  row: WorkflowRow | null;
}

/**
 * The landing page, and the top of the drill-down: one panel that answers "is anything wrong?" and holds the system's
 * numbers, the workflows that need a look (each with what changed), and the rest. Every number compares the last 24
 * hours with the usual day (docs/features/overview.md).
 */
@Component({
  selector: 'app-overview-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FleetSpark],
  template: `
    <header class="head">
      <div>
        <h1>Overview</h1>
        <p class="muted sub">
          {{ windowTitle() }}, compared with the usual day: the average of the
          {{ BASELINE_DAYS }} days before.
        </p>
      </div>
      @if (entries()?.length && entries()!.length > SEARCH_FROM) {
        <input
          class="input small search"
          type="search"
          placeholder="Find a workflow…"
          aria-label="Find a workflow"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
      }
    </header>

    <section class="summary" aria-label="System status">
      @if (entries(); as list) {
        @if (list.length) {
          <div class="verdict" [attr.data-tone]="verdictTone()" aria-live="polite">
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
              }
            </div>
          </div>
        }
      } @else if (!error()) {
        <div class="skeleton verdict-skel"></div>
      }

      <div class="chips">
        @if (!onlyDatasets()) {
          <a
            class="chip"
            routerLink="/explore"
            [queryParams]="{ range: '24h' }"
            title="Every workflow's events in {{ windowName() }}"
          >
            <span class="chip-label">Events</span>
            @if (totals(); as t) {
              <b class="data">{{ compactFmt(t.last24h) }}</b>
              @if (t.compare; as c) {
                <span
                  class="change"
                  [class.up]="c.tone === 'up'"
                  [class.down]="c.tone === 'down'"
                  [title]="c.title"
                  >{{ c.label === 'new' ? 'new' : c.label + ' usual' }}</span
                >
              }
            } @else {
              <span class="skeleton chip-skel"></span>
            }
          </a>
        }
        <a class="chip" routerLink="/settings/agents" [title]="offlineText()">
          <span class="dot" [attr.data-tone]="agentTone()"></span>
          <span class="chip-label">Agents</span>
          @if (agentCounts(); as a) {
            <b class="data"
              >{{ a.online }}<span class="of">/{{ a.enabled }}</span></b
            >
            @if (a.online < a.enabled) {
              <span class="bad">{{ offlineShort() }}</span>
            }
          } @else {
            <span class="skeleton chip-skel"></span>
          }
        </a>
        <a class="chip" routerLink="/settings/runs">
          <span class="dot" [attr.data-tone]="runCounts()?.failed ? 'bad' : 'ok'"></span>
          <span class="chip-label">Failed runs</span>
          @if (runCounts(); as r) {
            <b class="data" [class.bad]="r.failed > 0">{{ r.failed }}</b>
            <span class="faint" title="Runs that finished in the last 24 hours"
              >of {{ r.finished }}</span
            >
          } @else {
            <span class="skeleton chip-skel"></span>
          }
        </a>
        @if (!onlyDatasets()) {
          <span class="chip" [title]="'The newest event the server has: ' + (newest() ?? 'none')">
            <span
              class="dot"
              [class.pulse]="!!cards() && !stale()"
              [attr.data-tone]="stale() ? 'warn' : 'ok'"
            ></span>
            <span class="chip-label">Newest data</span>
            <b [class.warn]="stale()">{{ newestAgo() }}</b>
          </span>
        }
      </div>
    </section>

    @if (entries(); as list) {
      @if (list.length) {
        @if (flagged().length) {
          <section class="block" aria-label="Workflows that need a look">
            <div class="block-head">
              <h2>Needs a look</h2>
              <span class="faint hint"
                >{{ flagged().length }} {{ flagged().length === 1 ? 'workflow' : 'workflows' }},
                most unusual first</span
              >
            </div>
            <div class="panel flagged">
              @for (e of flagged(); track e.id) {
                <article class="item">
                  <a
                    class="item-top"
                    routerLink="/explore"
                    [queryParams]="e.link"
                    [title]="'Explore ' + e.id"
                  >
                    <span class="wf-name">
                      <b class="mono name">{{ e.id }}</b>
                      @if (e.description) {
                        <span class="faint desc">{{ e.description }}</span>
                      }
                    </span>
                    <span class="kind">{{ e.kind }}</span>
                    @if (e.row; as r) {
                      <app-fleet-spark
                        class="item-spark"
                        [days]="r.spark.slice(0, -1)"
                        [now]="r.last24h"
                        [usual]="r.usual"
                        [state]="r.compare?.tone === 'up' ? 'alert' : 'normal'"
                      />
                    }
                  </a>
                  <ul class="signals">
                    @for (i of e.signals.slice(0, MAX_SIGNALS); track i.short) {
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
                    @if (e.signals.length > MAX_SIGNALS) {
                      <li class="more-signals faint">
                        {{ e.signals.length - MAX_SIGNALS }} more in Explore
                      </li>
                    }
                  </ul>
                </article>
              }
            </div>
          </section>
        }

        <section class="block" aria-label="Other workflows">
          <div class="block-head">
            <h2>{{ allFlagged().length ? 'Other workflows' : 'Workflows' }}</h2>
            <span class="faint hint">{{ calm().length }} with nothing to flag</span>
          </div>
          @if (calm().length) {
            <div class="panel table">
              <div class="tr th" aria-hidden="true">
                <span>Workflow</span>
                <span>Kind</span>
                <span class="r">Now</span>
                <span class="r">Against usual</span>
                <span class="trend">Trend</span>
                <span></span>
              </div>
              @for (e of calmShown(); track e.id) {
                <a
                  class="tr"
                  routerLink="/explore"
                  [queryParams]="e.link"
                  [title]="e.description || 'Explore ' + e.id"
                >
                  <span class="wf-name">
                    <span class="mono name">{{ e.id }}</span>
                    @if (e.description) {
                      <span class="faint desc">{{ e.description }}</span>
                    }
                  </span>
                  <span class="kind">{{ e.kind }}</span>
                  <span class="r data">{{ e.now }}</span>
                  <span class="r">
                    @if (e.row?.compare; as c) {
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
                  @if (e.row; as r) {
                    <app-fleet-spark
                      class="trend spark"
                      [days]="r.spark.slice(0, -1)"
                      [now]="r.last24h"
                      [usual]="r.usual"
                    />
                  } @else {
                    <span class="trend faint small-text">{{ e.extra }}</span>
                  }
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
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 18px;
    }
    .head h1 {
      margin: 0;
    }
    .sub {
      margin: 4px 0 0;
      font-size: 13px;
    }
    .search {
      width: 240px;
      max-width: 100%;
    }

    /* One slim panel: the verdict on top, the system's health as a row of chips under it. */
    .summary {
      margin-bottom: 28px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-card);
      overflow: hidden;
    }
    .verdict {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 14px 18px;
      border-bottom: 1px solid var(--line);
      --tone: var(--ok);
    }
    .verdict[data-tone='bad'] {
      --tone: var(--danger);
      background: color-mix(in srgb, var(--danger) 5%, var(--surface));
      border-bottom-color: color-mix(in srgb, var(--danger) 20%, var(--line));
    }
    .verdict[data-tone='idle'] {
      --tone: var(--fg-3);
    }
    .verdict-icon {
      display: grid;
      place-items: center;
      flex: none;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--tone) 14%, transparent);
      color: var(--tone);
    }
    .verdict-icon svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .verdict-text {
      flex: 1;
      min-width: 0;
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
      height: 58px;
      border-radius: 0;
    }
    .sw {
      display: inline-block;
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }

    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 22px;
      padding: 10px 18px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      font-size: 13px;
      color: var(--fg);
      text-decoration: none;
    }
    a.chip:hover .chip-label {
      color: var(--fg);
      text-decoration: underline;
    }
    .chip-label {
      color: var(--fg-2);
    }
    .chip .of {
      color: var(--fg-3);
    }
    .chip .bad,
    .chip b.bad {
      color: var(--danger);
    }
    .chip b.warn {
      color: var(--warn);
    }
    .chip-skel {
      width: 40px;
      height: 14px;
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
      background: var(--warn);
    }
    .dot.pulse {
      animation: pulse 2s var(--ease) infinite;
    }
    @keyframes pulse {
      0% {
        box-shadow: 0 0 0 0 color-mix(in srgb, var(--ok) 50%, transparent);
      }
      100% {
        box-shadow: 0 0 0 7px transparent;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .dot.pulse {
        animation: none;
      }
    }

    .block {
      margin-bottom: 28px;
    }
    .block-head {
      display: flex;
      align-items: baseline;
      gap: 10px;
      margin-bottom: 10px;
    }
    .block-head h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 500;
    }
    .hint {
      font-size: 12.5px;
    }

    /* Needs a look: one panel, one block per workflow, its signals as lines. */
    .flagged {
      overflow: hidden;
    }
    .item + .item {
      border-top: 1px solid var(--line);
    }
    .item-top {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 16px 6px;
      color: var(--fg);
      text-decoration: none;
    }
    .item-top:hover .name {
      text-decoration: underline;
    }
    .item-spark {
      flex: none;
      width: 110px;
      height: 24px;
    }
    .wf-name {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-width: 0;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 14px;
      font-weight: 500;
    }
    .desc {
      font-size: 12px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .kind {
      flex: none;
      font-size: 12px;
      color: var(--fg-3);
      white-space: nowrap;
    }
    .signals {
      list-style: none;
      margin: 0;
      padding: 0 0 6px;
    }
    .signals a {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 6px 16px;
      font-size: 13px;
      color: var(--fg);
      text-decoration: none;
    }
    .signals a:hover {
      background: var(--hover);
    }
    .more-signals {
      padding: 4px 16px 2px;
      font-size: 12px;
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
      background: color-mix(in srgb, var(--warn) 16%, transparent);
      color: var(--warn);
    }
    .tag[data-kind='terminal'] {
      background: color-mix(in srgb, var(--s2) 14%, transparent);
      color: var(--s2);
    }
    .tag[data-kind='export'],
    .tag[data-kind='peer'] {
      min-width: 0;
      background: color-mix(in srgb, var(--s1) 14%, transparent);
      color: var(--s1);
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

    /* Every other workflow: one row each, the same columns for events and datasets. */
    .table {
      overflow: hidden;
    }
    .tr {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 150px 120px 100px 150px 12px;
      align-items: center;
      gap: 16px;
      padding: 10px 16px;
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
      height: 24px;
    }
    .small-text {
      font-size: 12px;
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
      .tr {
        grid-template-columns: minmax(0, 1fr) 110px 100px 12px;
      }
      .tr > :nth-child(2),
      .tr > :nth-child(5) {
        display: none;
      }
    }
    @media (max-width: 640px) {
      .head {
        flex-direction: column;
        align-items: stretch;
      }
      .search {
        width: 100%;
      }
      .tr {
        grid-template-columns: minmax(0, 1fr) auto auto;
        gap: 10px;
      }
      .tr .open,
      .item-spark,
      .kind {
        display: none;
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

  /** True when every workflow is a dataset read as it is: events per day and "newest data" mean nothing then. */
  protected readonly onlyDatasets = computed(() => {
    const cards = this.cards();
    return !!cards?.length && cards.every((c) => c.timed === false);
  });

  /** One row per workflow, the most unusual first (overview/attention.ts, workflowRows). */
  protected readonly rows = computed(() => {
    const cards = this.cards();
    return cards ? workflowRows(cards.filter((c) => c.timed !== false)) : null;
  });

  /** Workflows read as they are (records, measurements, snapshots): their headline numbers, by workflow id. */
  private readonly headlines = resource({
    params: () => {
      const cards = (this.cards() ?? []).filter((c) => c.timed === false);
      return cards.length ? { cards, v: this.data.version() } : undefined;
    },
    loader: async ({ params }) => {
      const out = new Map<string, { total: MeasureTotalDto | null; signals: AttentionItem[] }>();
      await Promise.all(params.cards.map(async (c) => out.set(c.id, await this.headlineOf(c))));
      return out;
    },
  });

  /** One card per workflow read as it is: how many rows, and for measurements the main measure's average. */
  protected readonly datasetRows = computed(() =>
    (this.cards() ?? [])
      .filter((c) => c.timed === false)
      .map((c) => {
        const h = this.headlines.value()?.get(c.id);
        return datasetHeadline(c, h?.total ?? null, h?.signals ?? []);
      })
      .sort(
        (a, b) =>
          (b.signals[0]?.score ?? 0) - (a.signals[0]?.score ?? 0) || a.id.localeCompare(b.id),
      ),
  );

  /**
   * A dataset's headline numbers and signals: the main measure over every row, the changes since the last export
   * (snapshots), and, for measurements, the values of each dimension far from the rest. A part that fails is left out.
   */
  private async headlineOf(
    c: WorkflowCard,
  ): Promise<{ total: MeasureTotalDto | null; signals: AttentionItem[] }> {
    const measure = mainMeasure(c.dataset);
    const quiet = <T>(p: Promise<T>) => p.catch(() => null);
    const [all, changes] = await Promise.all([
      quiet(this.data.measures({ Workflow: c.id, Measure: measure, PageSize: 1 })),
      c.dataset.mode === 'snapshot'
        ? quiet(this.api.invoke(listMeasureChanges, { workflow: c.id, limit: 20 }))
        : Promise.resolve(null),
    ]);
    const total = all?.items[0] ?? null;
    const signals = exportSignals(c.id, c.dataset, changes);
    if (c.dataset.shape === 'measurements' && measure) {
      const dims = Object.entries(c.dataset.fields)
        .filter(([, role]) => role === 'dimension')
        .map(([name]) => name)
        .slice(0, 3);
      const pages = await Promise.all(
        dims.map((d) =>
          quiet(
            this.data.measures({ Workflow: c.id, Measure: measure, Dimension: d, PageSize: 50 }),
          ),
        ),
      );
      dims.forEach((d, i) =>
        signals.push(...peerSignals(c.id, measure, d, total, pages[i]?.items ?? [])),
      );
    }
    return { total, signals };
  }
  /** More workflows than this get a search box. */
  protected readonly SEARCH_FROM = 8;
  /** A workflow in Needs a look shows this many signals; the rest are in Explore. */
  protected readonly MAX_SIGNALS = 4;
  protected readonly query = signal('');
  protected readonly showAll = signal(false);
  /**
   * Every workflow on one list, whatever it holds: events that are compared with their usual day, and datasets read
   * as they are (their own signals). Flagged ones first, events by their worst ratio, then datasets, then by name.
   */
  protected readonly entries = computed<Entry[] | null>(() => {
    const rows = this.rows();
    if (!rows) return null;
    const timed = rows.map<Entry>((r) => ({
      id: r.id,
      description: r.description,
      kind: 'Events',
      signals: r.reasons,
      score: r.score,
      now: `${numberFormat.format(Math.round(r.last24h))} in 24 h`,
      extra: '',
      link: { wf: r.id, range: '24h' },
      row: r,
    }));
    const datasets = this.datasetRows().map<Entry>((d) => ({
      id: d.id,
      description: d.description,
      kind: d.badge,
      signals: d.signals,
      // Below any events score, so datasets follow the events workflows that need a look.
      score: d.signals.length ? d.signals[0].score / 1000 : 0,
      now: `${d.nums[0].value} ${d.nums[0].label.toLowerCase()}`,
      extra: d.nums[1] ? `${d.nums[1].label} ${d.nums[1].value}` : '',
      link: { wf: d.id },
      row: null,
    }));
    return [...timed, ...datasets].sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  });
  /** The workflows a search leaves; all without one. */
  private readonly matching = computed(() => {
    const list = this.entries() ?? [];
    const q = this.query().trim().toLowerCase();
    return q ? list.filter((e) => e.id.toLowerCase().includes(q)) : list;
  });
  /** Every workflow that needs a look, whatever the search: for the verdict. */
  protected readonly allFlagged = computed(() => (this.entries() ?? []).filter((e) => e.score > 0));
  /** The workflows that need a look, the most unusual first. */
  protected readonly flagged = computed(() => this.matching().filter((e) => e.score > 0));
  /** The rest, as a table: the first SEARCH_FROM, then "Show N more". A search shows every match. */
  protected readonly calm = computed(() => this.matching().filter((e) => e.score === 0));
  protected readonly calmShown = computed(() =>
    this.showAll() || this.query().trim() ? this.calm() : this.calm().slice(0, this.SEARCH_FROM),
  );
  protected readonly hiddenCount = computed(() => this.calm().length - this.calmShown().length);
  /** The verdict's color: red with anything unusual, grey for old data only, green otherwise. */
  protected readonly verdictTone = computed(() =>
    this.older() ? 'idle' : this.allFlagged().length ? 'bad' : 'ok',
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
    const list = this.entries() ?? [];
    const n = this.allFlagged().length;
    const w = this.windowName();
    if (n === 0)
      return list.length === 1
        ? `The workflow looks as usual in ${w}.`
        : `All ${list.length} workflows look as usual in ${w}.`;
    if (list.length === 1) return `The workflow needs a look in ${w}.`;
    return `${n} of ${list.length} workflows need a look in ${w}.`;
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
    return !a ? 'idle' : a.online === a.enabled ? 'ok' : 'bad';
  });

  protected readonly runCounts = computed(() => {
    if (!this.work.hasValue()) return null;
    const list = this.work.value();
    const now = this.now();
    const finished = list.filter(
      (w) => !!w.finishedAt && Date.parse(w.finishedAt) / 1000 >= now - DAY,
    );
    const byTone = new Map<string, number>();
    for (const w of finished) {
      const tone = workState(w).tone;
      byTone.set(tone, (byTone.get(tone) ?? 0) + 1);
    }
    return {
      running: list.filter((w) => w.status === 'claimed').length,
      finished: finished.length,
      failed: byTone.get('bad') ?? 0,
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

  /** How old a workflow's newest data is: "4 min ago". */
  protected lastAgo(id: string): string {
    const c = this.cards()?.find((x) => x.id === id);
    return ago(c?.lastTs, this.now());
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
      case 'export':
        return 'Since last export';
      case 'peer':
        return 'Against the others';
      default:
        return 'Run';
    }
  }
}
